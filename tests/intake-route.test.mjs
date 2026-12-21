/**
 * The /audit route, end to end at the unit level: what the form sends, what
 * the server stores, who hears about it, and what the visitor is told.
 *
 * Fixtures (FASE): duplicate, transport failure and retry, tracking
 * attribution, accepted versus booked, wrong target. The scheduler hold and
 * rollback fixtures live with the release calendar (tests/release-calendar.test.mjs).
 *
 * Nothing here reaches a network: Resend and Slack are a stubbed global fetch,
 * D1 is in-memory SQLite with every migration applied.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { onRequestPost, RETRY_WINDOW_MS } from "../functions/api/lead.js";
import { bookingUrl } from "../src/layout.mjs";
import { funnelReport } from "../src/lifecycle.mjs";
import { fakeD1 } from "./helpers/fake-d1.mjs";
import { runScript, fakeElement } from "./helpers/browser-sandbox.mjs";
import { buildSite } from "./helpers/build.mjs";

/* ---- server side ----------------------------------------------------- */

const realFetch = globalThis.fetch;
let outbound = [];
let outboundStatus = 200;
before(() => {
  globalThis.fetch = async (url, init = {}) => {
    outbound.push({ url: String(url), body: init.body });
    return new Response(outboundStatus === 200 ? "ok" : "down", { status: outboundStatus });
  };
});
after(() => { globalThis.fetch = realFetch; });

const ENV = (db) => ({
  fowned_leads: db,
  RESEND_API_KEY: "re_test_not_a_key",
  LEAD_NOTIFY_TO: "team@example.com",
  SLACK_WEBHOOK_URL: "https://hooks.slack.test/one",
});

const AUDIT = {
  contact: "Owner@Example.com",
  domain: "example.com",
  message: "Free audit request. Send the checked audit within 2 business days.",
  auditCompleted: false,
  attribution: { source: "GOOGLE_ORGANIC", landingPath: "/guides/how-to-track-leads-from-chatgpt/" },
};

function post(env, body, { origin = "https://fowned.live", ip = null } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (origin) headers.Origin = origin;
  if (ip) headers["CF-Connecting-IP"] = ip;
  return onRequestPost({
    request: new Request("https://fowned.live/api/lead", { method: "POST", headers, body: JSON.stringify(body) }),
    env,
  });
}

const rows = (db) => db.raw.prepare("SELECT * FROM leads ORDER BY id").all();

test("duplicate: the same audit request twice is one stored lead and one notification", async () => {
  const db = fakeD1();
  outbound = []; outboundStatus = 200;
  const first = await post(ENV(db), AUDIT);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, owner: "CHUDI" });
  const sentAfterFirst = outbound.length;
  assert.equal(sentAfterFirst, 2, "one email and one Slack card for the stored lead");

  const again = await post(ENV(db), { ...AUDIT, contact: "owner@example.com" });
  assert.equal(again.status, 200);
  assert.deepEqual(await again.json(), { ok: true, owner: "CHUDI", duplicate: true });
  assert.equal(rows(db).length, 1, "a retry wrote a second row");
  assert.equal(outbound.length, sentAfterFirst, "a retry notified the team again");
});

test("duplicate window: a different site, or the same request after the window, is a new lead", async () => {
  const db = fakeD1();
  outbound = []; outboundStatus = 200;
  await post(ENV(db), AUDIT);
  const other = await post(ENV(db), { ...AUDIT, domain: "other-example.com" });
  assert.deepEqual(await other.json(), { ok: true, owner: "CHUDI" });
  assert.equal(rows(db).length, 2);

  const old = new Date(Date.now() - RETRY_WINDOW_MS - 60_000).toISOString();
  db.raw.prepare("UPDATE leads SET timestamp = ?").run(old);
  const later = await post(ENV(db), AUDIT);
  assert.deepEqual(await later.json(), { ok: true, owner: "CHUDI" });
  assert.equal(rows(db).length, 3);
});

test("duplicate: a contact message is not swallowed by an audit request from the same address", async () => {
  const db = fakeD1();
  outbound = [];
  await post(ENV(db), AUDIT);
  const contact = await post(ENV(db), { contact: AUDIT.contact, domain: AUDIT.domain, message: "Can we talk about pricing?" });
  assert.deepEqual(await contact.json(), { ok: true, owner: "UNASSIGNED" });
  assert.equal(rows(db).length, 2);
});

test("duplicate: two contact messages from the same address and site are two leads, both heard", async () => {
  const db = fakeD1();
  outbound = []; outboundStatus = 200;
  const base = { contact: "owner@example.com", domain: "example.com" };
  await post(ENV(db), { ...base, message: "Please call me back at 555-0100 about pricing" });
  const second = await post(ENV(db), { ...base, message: "Please call me back on Monday instead, my number changed" });
  assert.deepEqual(await second.json(), { ok: true, owner: "UNASSIGNED" });
  await post(ENV(db), { ...base });
  assert.equal(rows(db).length, 3, "a contact message was swallowed as a duplicate");
  assert.equal(outbound.length, 6, "every contact message notifies");
});

test("transport failure then retry: a stored but unheard audit request is notified on the retry, not stored twice", async () => {
  const db = fakeD1();
  outbound = []; outboundStatus = 503;
  await post(ENV(db), AUDIT);
  assert.equal(rows(db)[0].notified, 0);
  outboundStatus = 200; outbound = [];
  const retry = await post(ENV(db), AUDIT);
  assert.deepEqual(await retry.json(), { ok: true, owner: "CHUDI", duplicate: true });
  assert.equal(rows(db).length, 1);
  assert.equal(rows(db)[0].notified, 1, "the retry left the lead unheard");
  assert.equal(outbound.length, 2);
  outbound = [];
  await post(ENV(db), AUDIT);
  assert.equal(outbound.length, 0, "a heard lead was notified again");
});

test("transport failure: a notification outage still stores the lead, answers success and records who was not told", async () => {
  const db = fakeD1();
  outbound = []; outboundStatus = 503;
  const res = await post(ENV(db), AUDIT);
  outboundStatus = 200;
  assert.equal(res.status, 200, "a mail or Slack outage cost the visitor their request");
  const [row] = rows(db);
  assert.equal(row.notified, 0);
  assert.match(row.notify_error, /^EMAIL RESEND_503/);
  assert.match(row.notify_error, /SLACK webhook 1\/1 503/);
  assert.doesNotMatch(row.notify_error, /hooks\.slack\.test/, "a webhook URL leaked into D1");
});

test("transport failure: a store failure answers 503, never a success", async () => {
  const broken = {
    prepare: (sql) => {
      const stmt = {
        bind: () => stmt,
        first: async () => { if (/INSERT/.test(sql)) throw new Error("D1_ERROR: disk"); return null; },
        run: async () => ({}),
      };
      return stmt;
    },
  };
  outbound = [];
  const res = await post({ ...ENV(fakeD1()), fowned_leads: broken }, AUDIT);
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { ok: false, error: "STORE_FAILED" });
  assert.equal(outbound.length, 0, "the team was told about a lead that was not stored");
});

test("tracking attribution: the stored lead keeps the source and landing page the form sent", async () => {
  const db = fakeD1();
  await post(ENV(db), AUDIT);
  const [row] = rows(db);
  assert.equal(row.source, "GOOGLE_ORGANIC");
  assert.equal(row.landing_page, "/guides/how-to-track-leads-from-chatgpt/");
  assert.equal(row.kind, "FOWNED_LEAD");
});

test("accepted versus booked: an audit request is never counted as a booking", async () => {
  const db = fakeD1();
  await post(ENV(db), AUDIT);
  const leads = rows(db);
  assert.equal(leads[0].booking_click, 0);
  assert.equal(leads[0].event_uri, null);
  const now = new Date().toISOString();
  const report = funnelReport({
    eventCounts: [], leads, since: "2000-01-01T00:00:00Z", until: "2100-01-01T00:00:00Z", now, lifecycleSince: now,
  });
  assert.equal(report.leads.audit_requests, 1);
  assert.equal(report.leads.bookings, 0);
});

test("wrong target: a foreign page posting into the intake is refused and stores nothing", async () => {
  const db = fakeD1();
  outbound = [];
  const res = await post(ENV(db), AUDIT, { origin: "https://not-fowned.example" });
  assert.equal(res.status, 403);
  assert.equal(rows(db).length, 0);
  assert.equal(outbound.length, 0);
});

test("wrong target: a booking whose invitee belongs to another event is refused", async () => {
  const db = fakeD1();
  const res = await post(ENV(db), {
    kind: "BOOKING_SCHEDULED",
    eventUri: "https://api.calendly.com/scheduled_events/AAAAAAAAAAAA",
    inviteeUri: "https://api.calendly.com/scheduled_events/BBBBBBBBBBBB/invitees/CCCCCCCCCCCC",
    pagePath: "/audit/",
  });
  assert.equal(res.status, 400);
  assert.equal(rows(db).length, 0);
});

/* ---- browser side: js/audit.js --------------------------------------- */

function auditPage({ fetchImpl, timers } = {}) {
  const button = fakeElement();
  const form = fakeElement({ querySelector: (sel) => (sel === "button" ? button : null) });
  const elements = {
    auditForm: form,
    auditMsg: fakeElement(),
    auditNext: fakeElement({ hidden: true }),
    auditUrl: fakeElement({ value: "https://www.example.com/services" }),
    auditEmail: fakeElement({ value: "owner@example.com" }),
  };
  const tracked = [];
  const globals = {
    FOWNED: { phoneHref: "tel:+10000000000", phoneText: "+1 000" },
    FownedInstrument: {
      track: (n, d) => tracked.push([n, d]),
      attribution: () => ({ source: "GOOGLE_ORGANIC", landingPath: "/audit/" }),
    },
  };
  if (fetchImpl) globals.fetch = fetchImpl;
  if (timers) Object.assign(globals, timers);
  const page = runScript("js/audit.js", { elements, globals, pathname: "/audit/" });
  return { page, elements, button, form, tracked };
}

const answer = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body });

test("transport failure then retry: failure is stated, retry succeeds, the call offer appears only after success", async () => {
  let calls = 0;
  const sent = [];
  const fetchImpl = (url, init) => {
    calls++;
    sent.push(JSON.parse(init.body));
    return calls === 1 ? Promise.reject(new TypeError("Failed to fetch")) : answer(200, { ok: true, owner: "CHUDI", duplicate: true });
  };
  const { page, elements, button, form, tracked } = auditPage({ fetchImpl });

  form.fire("submit");
  await page.flush(); await page.flush();
  assert.match(elements.auditMsg.innerHTML, /did not go through/);
  assert.equal(button.disabled, false, "the visitor cannot retry");
  assert.equal(elements.auditNext.hidden, true, "a call was offered after a failure");
  assert.equal(tracked.filter(([n]) => n === "audit_request").length, 0, "a failure counted as a conversion");

  form.fire("submit");
  await page.flush(); await page.flush();
  assert.match(elements.auditMsg.innerHTML, /already have this request/);
  assert.equal(form.hidden, true);
  assert.equal(elements.auditNext.hidden, false);
  assert.equal(tracked.filter(([n]) => n === "audit_request").length, 1);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], sent[1], "the retry sent a different request, so the server cannot dedupe it");
});

test("transport failure: a request that never answers times out into the failure message", async () => {
  let aborted = false;
  const fetchImpl = (url, init) => new Promise((_, reject) => {
    init.signal.addEventListener("abort", () => { aborted = true; reject(new Error("AbortError")); });
  });
  const fire = [];
  const timers = { AbortController, setTimeout: (fn) => { fire.push(fn); return fire.length; }, clearTimeout() {} };
  const { page, elements } = auditPage({ fetchImpl, timers });
  elements.auditForm.fire("submit");
  assert.match(elements.auditMsg.textContent, /Sending/);
  fire.forEach((fn) => fn());
  await page.flush(); await page.flush();
  assert.ok(aborted, "the request was never aborted");
  assert.match(elements.auditMsg.innerHTML, /did not go through/);
});

test("accepted versus booked: the success message says received, never booked or scheduled", async () => {
  const { page, elements } = auditPage({ fetchImpl: () => answer(200, { ok: true, owner: "CHUDI" }) });
  elements.auditForm.fire("submit");
  await page.flush(); await page.flush();
  assert.match(elements.auditMsg.innerHTML, /Request received\./);
  assert.doesNotMatch(elements.auditMsg.innerHTML, /book|schedul|confirmed/i);
});

test("tracking attribution: events carry no email, domain or other personal detail", async () => {
  const { page, elements, tracked } = auditPage({ fetchImpl: () => answer(200, { ok: true }) });
  elements.auditUrl.fire("focus");
  elements.auditForm.fire("submit");
  await page.flush(); await page.flush();
  assert.ok(tracked.length >= 2);
  const flat = JSON.stringify(tracked);
  assert.doesNotMatch(flat, /owner@example\.com|example\.com|@/);
});

test("a 200 that is not the lead function's JSON is a failure, not a success", async () => {
  const fetchImpl = () => Promise.resolve({ ok: true, status: 200, json: async () => { throw new SyntaxError("not json"); } });
  const { page, elements } = auditPage({ fetchImpl });
  elements.auditForm.fire("submit");
  await page.flush(); await page.flush();
  assert.match(elements.auditMsg.innerHTML, /did not go through/);
  assert.equal(elements.auditNext.hidden, true);
});

test("no dead end: after success, filled audit buttons below the form go, the header link stays", async () => {
  const { page, elements } = auditPage({ fetchImpl: () => answer(200, { ok: true, owner: "CHUDI" }) });
  const footer = fakeElement({ className: "btn btn-primary", style: {} });
  const header = fakeElement({ className: "btn btn-primary nav-cta", style: {} });
  page.document.querySelectorAll = (sel) => (sel === 'a.btn-primary[href="/audit/"]' ? [footer, header] : []);
  elements.auditForm.fire("submit");
  await page.flush(); await page.flush();
  assert.equal(footer.hidden, true, "a second-request button stayed after success");
  assert.equal(footer.style.display, "none", ".btn display:inline-flex beats [hidden]; the button must be hidden inline");
  assert.equal(header.hidden, false);
  assert.equal(header.style.display, undefined);
  assert.equal(elements.auditNext.hidden, false);
});

test("a rate limit or server error is reported as a failure, not a success", async () => {
  for (const status of [429, 500, 503]) {
    const { page, elements } = auditPage({ fetchImpl: () => answer(status, { ok: false }) });
    elements.auditForm.fire("submit");
    await page.flush(); await page.flush();
    assert.match(elements.auditMsg.innerHTML, /did not go through/, `status ${status}`);
    assert.equal(elements.auditNext.hidden, true);
  }
});

/* ---- built pages ----------------------------------------------------- */

let built = {};
before(() => {
  const out = buildSite();
  const walk = (d) => readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith("index.html") ? [p] : [];
  });
  for (const p of walk(out)) built[p.slice(out.length).replace(/index\.html$/, "")] = readFileSync(p, "utf8");
});

test("wrong target: the post-request call offer on /audit/ is the verified Clyde Calendly link for that page, with no personal detail", () => {
  const html = built["/audit/"];
  const m = html.match(/<div class="audit-next" id="auditNext"[^>]*hidden>[\s\S]*?<\/div>/);
  assert.ok(m, "no hidden call offer on /audit/");
  const href = m[0].match(/href="([^"]+)"/)[1].replace(/&amp;/g, "&");
  assert.equal(href, bookingUrl("/audit/"));
  assert.equal(new URL(href).pathname, "/clyde-thrulead/30min");
  assert.doesNotMatch(href, /email|name=|a1=/i, "the booking link carries prefilled personal detail");
  assert.match(m[0], /data-ev="booking_click"/);
});

test("one obvious CTA: /audit/ has one form and the call offer stays hidden until a request succeeds", () => {
  const html = built["/audit/"];
  assert.equal((html.match(/<form /g) || []).length, 1);
  assert.equal((html.match(/id="auditNext"[^>]*hidden/g) || []).length, 1);
});

test("one obvious CTA: on /audit/ and /services/ every filled button leads to the free audit; on / only to it or the home booking link", () => {
  const primaries = (p) => [...built[p].matchAll(/<a href="([^"]+)"[^>]*class="btn btn-primary/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  for (const p of ["/audit/", "/services/"]) {
    assert.ok(primaries(p).length >= 1, `${p} has no primary CTA`);
    for (const h of primaries(p)) assert.equal(h, "/audit/", `${p} has a primary CTA to ${h}`);
  }
  for (const h of primaries("/")) assert.ok(h === "/audit/" || h === bookingUrl("/"), `/ has a primary CTA to ${h}`);
  assert.doesNotMatch(built["/audit/"], /href="\/contact\/" class="btn/, "/audit/ still sends a button to /contact/");
});

test("email fails, Slack lands: the request is kept, notified stays 1, and the report shows the email exception and its recovery owner", async () => {
  const db = fakeD1();
  const seen = [];
  const stub = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    seen.push(String(url));
    return /resend/.test(String(url))
      ? new Response('{"message":"The to address team@example.com is not verified"}', { status: 403 })
      : new Response("ok", { status: 200 });
  };
  let res;
  try { res = await post(ENV(db), AUDIT); } finally { globalThis.fetch = stub; }
  assert.equal(res.status, 200, "an email outage cost the visitor their request");
  assert.deepEqual(await res.json(), { ok: true, owner: "CHUDI" });
  assert.equal(seen.length, 2, "both channels were tried");
  const [row] = rows(db);
  assert.equal(rows(db).length, 1, "the request was not preserved");
  assert.equal(row.notified, 1, "Slack landed, so a human heard about it");
  assert.match(row.notify_error, /^EMAIL RESEND_403/);
  assert.doesNotMatch(row.notify_error, /SLACK/);

  const r = funnelReport({
    eventCounts: [], leads: rows(db).map((l) => ({ ...l, audit_request: 1 })),
    since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z",
    now: new Date().toISOString(), lifecycleSince: "2000-01-01T00:00:00.000Z",
  });
  assert.equal(r.leads.unnotified, 0, "notified semantics changed");
  assert.equal(r.leads.heard_with_channel_failure, 1, "the email failure is invisible in the report");
  assert.equal(r.notify_exceptions.length, 1);
  const [x] = r.notify_exceptions;
  assert.equal(x.id, row.id);
  assert.deepEqual(x.failed, ["EMAIL"]);
  assert.equal(x.error, "EMAIL RESEND_403");
  assert.equal(x.recovery_owner, "CHUDI");
  assert.match(x.recover, /tools\/lead-status\.mjs/);
  const shown = JSON.stringify(r);
  assert.doesNotMatch(shown, /example\.com/i, "a contact or recipient address leaked into the report");
  assert.doesNotMatch(shown, /CLYDE/, "Clyde was assumed as a backup");
});
