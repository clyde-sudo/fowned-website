/**
 * Lead lifecycle (src/lifecycle.mjs, migrations/0004, tools/lead-status.mjs,
 * tools/funnel-report.mjs). Every write here goes to the in-memory D1 from
 * tests/helpers/fake-d1.mjs with all migrations applied. Nothing touches the
 * production database: the tools take a { query, exec } pair and get this one.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fakeD1 } from "./helpers/fake-d1.mjs";
import { onRequestPost, AUDIT_REQUEST_MARKER } from "../functions/api/lead.js";
import { planTransition, funnelReport, pacificDay, dueDay, lit } from "../src/lifecycle.mjs";
import { main as leadStatus } from "../tools/lead-status.mjs";
import { main as funnel } from "../tools/funnel-report.mjs";

const AT = "2026-12-14T18:00:00.000Z";
const NOW = "2026-12-18T20:00:00.000Z";
const audit = `${AUDIT_REQUEST_MARKER} Please check example.com.`;

function db() {
  const d = fakeD1();
  const add = (o = {}) => {
    const r = { message: null, status: "NEW", timestamp: "2026-12-11T17:00:00.000Z", source: "GOOGLE_ORGANIC", kind: "FOWNED_LEAD", notified: 1, ...o };
    d.raw.prepare(`INSERT INTO leads (contact, message, status, timestamp, source, kind, notified) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run("owner@example.com", r.message, r.status, r.timestamp, r.source, r.kind, r.notified);
    return d.raw.prepare("SELECT last_insert_rowid() AS id").get().id;
  };
  /* The same { query, exec } shape tools/d1.mjs gives the real database. */
  const io = {
    async query(sql) { return d.raw.prepare(sql).all(); },
    async exec(sql) { d.raw.exec(sql); return []; },
  };
  const lead = (id) => d.raw.prepare("SELECT * FROM leads WHERE id = ?").get(id);
  const steps = (id) => d.raw.prepare("SELECT * FROM lead_transitions WHERE lead_id = ? ORDER BY id").all(id);
  return { d, add, io, lead, steps };
}
const quiet = () => { const lines = []; return { lines, out: (s) => lines.push(s), text: () => lines.join("\n") }; };
const split = (plan) => plan.sql.split(";\n").map((s) => s.replace(/;?$/, ";"));
const run = (io, args, now = NOW) => { const o = quiet(); return leadStatus(args, io, o.out, now).then((code) => ({ code, text: o.text() })); };

/* ---- schema ------------------------------------------------------------ */

test("migration 0004 adds the stamps, the one-row-per-step log and its own apply record", () => {
  const { d } = db();
  const cols = d.raw.prepare("PRAGMA table_info(leads)").all().map((c) => c.name);
  for (const c of ["audit_delivered_at", "qualified_at", "disqualified_at"]) assert.ok(cols.includes(c), c);
  const idx = d.raw.prepare("PRAGMA index_list(lead_transitions)").all();
  assert.ok(idx.some((i) => i.name === "idx_lead_transitions_once" && i.unique === 1));
  assert.match(d.raw.prepare("SELECT applied_at FROM schema_events WHERE name = '0004_lead_lifecycle'").get().applied_at, /^\d{4}-\d{2}-\d{2}T/);
});

test("everything in 0004 except the three ALTERs can run twice, so a half-applied migration can be finished", () => {
  const { d } = db();
  const rest = readFileSync("migrations/0004_lead_lifecycle.sql", "utf8").split("\n").filter((l) => !/^ALTER TABLE/.test(l)).join("\n");
  d.raw.exec(rest);
  assert.equal(d.raw.prepare("SELECT count(*) AS n FROM schema_events").get().n, 1);
});

test("deleting a lead (a privacy request) deletes its log rows with it", async () => {
  const { d, add, io, steps } = db();
  d.raw.exec("PRAGMA foreign_keys = ON");
  const id = add({ message: audit });
  assert.equal((await run(io, [String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT, "--apply"])).code, 0);
  d.raw.prepare("DELETE FROM leads WHERE id = ?").run(id);
  assert.equal(steps(id).length, 0);
});

test("the live /api/lead handler still stores a lead after the migration", async () => {
  const d = fakeD1();
  globalThis.fetch = async () => new Response("ok", { status: 200 });
  const env = { fowned_leads: d, RESEND_API_KEY: "test", LEAD_NOTIFY_FROM: "leads@test.invalid", LEAD_NOTIFY_TO: "team@test.invalid" };
  const request = new Request("https://fowned.live/api/lead", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://fowned.live", "CF-Connecting-IP": "203.0.113.9" },
    body: JSON.stringify({ contact: "owner@example.com", domain: "example.com", message: audit, auditCompleted: true, attribution: { source: "GOOGLE_ORGANIC" } }),
  });
  const res = await onRequestPost({ request, env });
  assert.equal(res.status, 200, await res.clone().text());
  const row = d.raw.prepare("SELECT status, audit_delivered_at FROM leads").get();
  assert.deepEqual({ ...row }, { status: "NEW", audit_delivered_at: null });
});

/* ---- recording a step ---------------------------------------------------- */

test("an audit request goes NEW -> AUDIT_DELIVERED -> QUALIFIED, stamped and logged", async () => {
  const { add, io, lead, steps } = db();
  const id = add({ message: audit });
  const r1 = await run(io, [String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT, "--apply"]);
  assert.equal(r1.code, 0, r1.text);
  assert.match(r1.text, /^APPLIED/);
  assert.equal(lead(id).audit_delivered_at, AT);
  const later = "2026-12-15T18:00:00.000Z";
  assert.equal((await run(io, [String(id), "QUALIFIED", "--by", "CLYDE", "--at", later, "--apply"])).code, 0);
  assert.equal(lead(id).qualified_at, later);
  const s = steps(id);
  assert.deepEqual(s.map((x) => [x.from_status, x.to_status, x.by]), [["NEW", "AUDIT_DELIVERED", "CHUDI"], ["AUDIT_DELIVERED", "QUALIFIED", "CLYDE"]]);
  assert.match(s[0].recorded_at, /^\d{4}-\d{2}-\d{2}T/);
});

test("dry run is the default and writes nothing", async () => {
  const { add, io, lead, steps } = db();
  const id = add({ message: audit });
  const r = await run(io, [String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT]);
  assert.equal(r.code, 0);
  assert.match(r.text, /DRY RUN/);
  assert.equal(lead(id).status, "NEW");
  assert.equal(steps(id).length, 0);
});

test("a flag with no value is refused, so a forgotten note cannot swallow --apply", async () => {
  const { add, io, lead } = db();
  const id = add({ message: audit });
  for (const args of [["--note", "--apply"], ["--note"], ["--at", "--apply"], ["--force", "--apply"]]) {
    const r = await run(io, [String(id), "AUDIT_DELIVERED", "--by", "CHUDI", ...args]);
    assert.equal(r.code, 2, args.join(" "));
  }
  assert.equal(lead(id).status, "NEW");
});

test("refused steps write nothing", async () => {
  const { d, add, io, lead, steps } = db();
  const plain = add({ message: "Call me about pricing." });
  const done = add({ message: audit, status: "DISQUALIFIED" });
  const odd = add({ message: audit });
  d.raw.prepare("UPDATE leads SET status = 'toString' WHERE id = ?").run(odd);
  const cases = [
    [[String(plain), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT], /did not request an audit/],
    [[String(done), "QUALIFIED", "--by", "CHUDI", "--at", AT], /DISQUALIFIED cannot move to QUALIFIED/],
    [[String(plain), "WON", "--by", "CHUDI", "--at", AT], /unknown status WON/],
    [[String(plain), "QUALIFIED", "--by", "SOMEONE", "--at", AT], /unknown actor/],
    [[String(plain), "QUALIFIED", "--by", "CHUDI", "--at", "yesterday"], /ISO 8601/],
    [[String(plain), "QUALIFIED", "--by", "CHUDI", "--at", "2020-01-01T00:00:00Z"], /before the request/],
    [[String(plain), "QUALIFIED", "--by", "CHUDI", "--at", "2099-01-01T00:00:00Z"], /in the future/],
    [[String(plain), "QUALIFIED", "--by", "CHUDI", "--at", "2026-12-14T25:00:00Z"], /real ISO 8601/],
    [[String(plain), "QUALIFIED", "--by", "CHUDI", "--at", "2026-13-01T00:00:00Z"], /real ISO 8601/],
    [[String(plain), "QUALIFIED", "--by", "CHUDI", "--at", "2026-12-14T17:99:00Z"], /real ISO 8601/],
    [[String(plain), "QUALIFIED", "--by", "CHUDI", "--at", "2026-02-30T00:00:00Z"], /real ISO 8601/],
    [[String(odd), "QUALIFIED", "--by", "CHUDI", "--at", AT], /unknown status toString/],
    [["999", "QUALIFIED", "--by", "CHUDI", "--at", AT], /no such lead/],
  ];
  for (const [args, re] of cases) {
    const r = await run(io, [...args, "--apply"]);
    assert.equal(r.code, 1, args.join(" "));
    assert.match(r.text, re);
  }
  assert.equal(lead(plain).status, "NEW");
  assert.equal(steps(plain).length + steps(done).length + steps(odd).length, 0);
});

/* ---- races, retries, interrupted runs ----------------------------------- */

test("a stale plan writes nothing, and the same plan run twice logs once", () => {
  const { d, add, lead, steps } = db();
  const id = add({ message: audit });
  const plan = planTransition(lead(id), "AUDIT_DELIVERED", { at: AT, by: "CHUDI", now: NOW });
  d.raw.exec(plan.sql);
  d.raw.exec(plan.sql);
  assert.equal(steps(id).length, 1);
  const id2 = add({ message: audit });
  const stale = planTransition(lead(id2), "AUDIT_DELIVERED", { at: AT, by: "CHUDI", now: NOW });
  d.raw.prepare("UPDATE leads SET status = 'DISQUALIFIED' WHERE id = ?").run(id2);
  d.raw.exec(stale.sql);
  assert.equal(lead(id2).audit_delivered_at, null);
  assert.equal(steps(id2).length, 0);
});

test("two people recording different steps at once leave one step and a log that agrees", () => {
  const { d, add, lead, steps } = db();
  const id = add({ message: audit });
  const [u1, i1] = split(planTransition(lead(id), "AUDIT_DELIVERED", { at: AT, by: "CHUDI", now: NOW }));
  const [u2, i2] = split(planTransition(lead(id), "DISQUALIFIED", { at: "2026-12-14T18:00:01.000Z", by: "CLYDE", now: NOW }));
  for (const s of [u1, u2, i1, i2]) d.raw.exec(s);
  assert.equal(lead(id).status, "AUDIT_DELIVERED");
  assert.equal(lead(id).disqualified_at, null);
  assert.deepEqual(steps(id).map((s) => s.to_status), ["AUDIT_DELIVERED"]);
});

test("two people recording the same step at once: the log credits the one whose update landed", () => {
  const { d, add, lead, steps } = db();
  const id = add({ message: audit });
  const [u1, i1] = split(planTransition(lead(id), "AUDIT_DELIVERED", { at: AT, by: "CHUDI", now: NOW }));
  const [u2, i2] = split(planTransition(lead(id), "AUDIT_DELIVERED", { at: "2026-12-14T18:05:00.000Z", by: "CLYDE", now: NOW }));
  for (const s of [u1, u2, i2, i1]) d.raw.exec(s);
  assert.equal(lead(id).audit_delivered_at, AT);
  assert.deepEqual(steps(id).map((s) => [s.by, s.at]), [["CHUDI", AT]]);
});

test("the person whose write lost is told NOT APPLIED, not APPLIED", async () => {
  const { add, io, lead } = db();
  const id = add({ message: audit });
  const snapshot = await io.query(`SELECT id, status, timestamp, audit_delivered_at, qualified_at, disqualified_at, 1 AS audit_request FROM leads WHERE id = ${id}`);
  assert.equal((await run(io, [String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT, "--apply"])).code, 0);
  /* Clyde read the lead while it was still NEW. */
  let first = true;
  const stale = { async query(sql) { if (first) { first = false; return snapshot; } return io.query(sql); }, exec: io.exec };
  const r = await run(stale, [String(id), "AUDIT_DELIVERED", "--by", "CLYDE", "--at", "2026-12-14T18:05:00.000Z", "--apply"]);
  assert.equal(r.code, 1);
  assert.match(r.text, /^NOT APPLIED/);
  assert.equal(lead(id).audit_delivered_at, AT);
});

test("a run cut off before its log row is repaired by running the same command again", async () => {
  const { d, add, io, lead, steps } = db();
  const id = add({ message: audit });
  const [update] = split(planTransition(lead(id), "AUDIT_DELIVERED", { at: AT, by: "CHUDI", now: NOW }));
  d.raw.exec(update);
  assert.equal(steps(id).length, 0);
  const r = await run(io, [String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT, "--apply"]);
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /^REPAIRED/);
  assert.deepEqual(steps(id).map((s) => [s.from_status, s.to_status, s.by, s.at]), [["NEW", "AUDIT_DELIVERED", "CHUDI", AT]]);
  /* A full retry of a run that did land writes nothing and says so. */
  const again = await run(io, [String(id), "AUDIT_DELIVERED", "--by", "CLYDE", "--at", AT, "--apply"]);
  assert.equal(again.code, 0);
  assert.match(again.text, /^ALREADY RECORDED.*logged by CHUDI/);
  assert.equal(steps(id).length, 1);
  /* The same step with a different time is refused. */
  const other = await run(io, [String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", "2026-12-15T18:00:00.000Z", "--apply"]);
  assert.equal(other.code, 1);
  assert.match(other.text, /already AUDIT_DELIVERED/);
});

test("a cut-off step is still repairable after the lead has moved on", async () => {
  const { d, add, io, lead, steps } = db();
  const id = add({ message: audit });
  const [update] = split(planTransition(lead(id), "AUDIT_DELIVERED", { at: AT, by: "CHUDI", now: NOW }));
  d.raw.exec(update);
  const later = "2026-12-15T18:00:00.000Z";
  assert.equal((await run(io, [String(id), "QUALIFIED", "--by", "CLYDE", "--at", later, "--apply"])).code, 0);
  const r = await run(io, [String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT, "--apply"]);
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /^REPAIRED/);
  assert.deepEqual(steps(id).map((s) => [s.from_status, s.to_status]), [["AUDIT_DELIVERED", "QUALIFIED"], ["NEW", "AUDIT_DELIVERED"]]);
});

test("a write that landed says APPLIED even if the lead moved on before the check", async () => {
  const { d, add, io, lead } = db();
  const id = add({ message: audit });
  const racing = {
    query: io.query,
    async exec(sql) {
      d.raw.exec(sql);
      /* Clyde qualifies the lead between this run's write and its check. */
      d.raw.exec(planTransition(lead(id), "QUALIFIED", { at: "2026-12-14T18:01:00.000Z", by: "CLYDE", now: NOW }).sql);
    },
  };
  const r = await run(racing, [String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT, "--apply"]);
  assert.equal(r.code, 0, r.text);
  assert.match(r.text, /^APPLIED/);
  assert.equal(lead(id).status, "QUALIFIED");
});

test("a note is stored as text, never run as SQL", async () => {
  const { d, add, io, steps } = db();
  const id = add({ message: audit });
  const note = "sent'); DROP TABLE leads; --\nline two";
  assert.equal((await run(io, [String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT, "--note", note, "--apply"])).code, 0);
  assert.equal(steps(id)[0].note, note.replace("\n", " "));
  assert.ok(d.raw.prepare("SELECT count(*) AS n FROM leads").get().n >= 1);
  assert.equal(lit("it's"), "'it''s'");
});

/* ---- the report ---------------------------------------------------------- */

test("due day counts 2 business days on the Pacific calendar", () => {
  assert.equal(dueDay("2026-12-11T17:00:00.000Z"), "2026-12-15"); // Fri morning -> Tue
  assert.equal(dueDay("2026-12-12T07:00:00.000Z"), "2026-12-15"); // Fri 23:00 Pacific -> Tue
  assert.equal(dueDay("2026-12-14T17:00:00.000Z"), "2026-12-16"); // Mon -> Wed
  assert.equal(pacificDay("2026-12-16T07:59:00.000Z"), "2026-12-15");
});

test("report keeps stages apart, counts unknown attribution, drops test rows and scores the promise", () => {
  const since = "2026-12-07T00:00:00.000Z", until = "2026-12-21T00:00:00.000Z";
  const eventCounts = [
    { ev: "page_view", source: "GOOGLE_ORGANIC", n: 3 },
    { ev: "page_view", source: "DIRECT_OR_UNKNOWN", n: 2 },
    { ev: "lead_start", source: "GOOGLE_ORGANIC", n: 2 },
    { ev: "audit_request", source: "GOOGLE_ORGANIC", n: 1 },
  ];
  const leads = [
    { message: audit, status: "AUDIT_DELIVERED", timestamp: "2026-12-11T17:00:00.000Z", audit_delivered_at: "2026-12-15T22:00:00.000Z", source: "GOOGLE_ORGANIC", notified: 1 }, // due 12-15: met
    { message: audit, status: "AUDIT_DELIVERED", timestamp: "2026-12-11T17:00:00.000Z", audit_delivered_at: "2026-12-16T17:00:00.000Z", source: "DIRECT_OR_UNKNOWN", notified: 1 }, // late
    { message: audit, status: "NEW", timestamp: "2026-12-14T17:00:00.000Z", source: "OBSERVED_AI_REFERRER", notified: 0 }, // due 12-16, open on 12-18: overdue
    { message: audit, status: "NEW", timestamp: "2026-12-18T17:00:00.000Z", source: "GOOGLE_ORGANIC", notified: 1 }, // due 12-22: not yet due
    { message: audit, status: "NEW", timestamp: "2026-12-08T17:00:00.000Z", source: "GOOGLE_ORGANIC", notified: 1 }, // before lifecycle: unrecorded
    { message: null, status: "QUALIFIED", timestamp: "2026-12-09T17:00:00.000Z", qualified_at: "2026-12-10T17:00:00.000Z", kind: "BOOKING_SCHEDULED", source: "OTHER_REFERRER", notified: 1 },
    { message: audit, status: "TEST", timestamp: "2026-12-12T17:00:00.000Z", source: "NOTIFY_TEST", notified: 0 }, // deploy proof
    { message: audit, status: "NEW", timestamp: "2026-12-12T18:00:00.000Z", source: "NOTIFY_TEST", notified: 0 }, // deploy proof, status not yet set
    { message: audit, status: "NEW", timestamp: "2026-12-21T00:00:00.000Z", source: "GOOGLE_ORGANIC", notified: 1 }, // until is exclusive
  ];
  const r = funnelReport({ eventCounts, leads, since, until, now: NOW, lifecycleSince: "2026-12-10T00:00:00.000Z" });
  assert.equal(r.events.page_view, 5);
  assert.equal(r.events.page_view_unknown_source, 2);
  assert.deepEqual(r.events.page_view_by_source, { GOOGLE_ORGANIC: 3, DIRECT_OR_UNKNOWN: 2 });
  assert.equal(r.events.lead_start, 2);
  assert.equal(r.events.audit_request, 1);
  assert.equal(r.events.contact_submit, 0);
  /* Never sent is not zero. */
  assert.deepEqual(r.events_never_sent, { audit_start: "UNMEASURED", audit_complete: "UNMEASURED", lead_success: "UNMEASURED" });
  assert.deepEqual(r.leads, { stored: 6, test_rows_excluded: 2, unknown_source: 1, bookings: 1, audit_requests: 5, audit_delivered: 2, qualified: 1, disqualified: 0, unnotified: 1, heard_with_channel_failure: 0 });
  assert.deepEqual(r.sla_2_business_days, { met: 1, late: 1, overdue_open: 1, open_not_due: 1, unrecorded: 1 });
  /* No lifecycle start: nothing undelivered is called overdue. */
  const r2 = funnelReport({ eventCounts, leads, since, until, now: NOW, lifecycleSince: null });
  assert.deepEqual(r2.sla_2_business_days, { met: 1, late: 1, overdue_open: 0, open_not_due: 0, unrecorded: 3 });
  assert.deepEqual(r.not_instrumented, ["receipt", "affiliate", "maintenance"]);
});

test("report tool: SELECT only, counts in SQL, no message or contact text, window until-exclusive", async () => {
  const { d, add, io } = db();
  add({ message: audit, timestamp: "2026-12-11T17:00:00.000Z" });
  const ev = d.raw.prepare("INSERT INTO events (ev, at, source, evidence) VALUES (?, ?, ?, ?)");
  ev.run("page_view", "2026-12-08T01:00:00.000Z", "GOOGLE_ORGANIC", "OBSERVED");
  ev.run("page_view", "2026-12-08T02:00:00.000Z", "GOOGLE_ORGANIC", "OBSERVED");
  ev.run("page_view", "2026-12-21T00:00:00.000Z", "GOOGLE_ORGANIC", "OBSERVED");
  const seen = [];
  const spy = { async query(sql) { seen.push(sql); return io.query(sql); }, exec: io.exec };
  const o = quiet();
  assert.equal(await funnel(["--since", "2026-12-07", "--until", "2026-12-21", "--lifecycle-since", "2026-12-10T00:00:00.000Z", "--json"], spy, o.out, NOW), 0);
  const r = JSON.parse(o.text());
  assert.equal(r.events.page_view, 2);
  assert.equal(r.leads.audit_requests, 1);
  assert.equal(r.lifecycle_columns, "present");
  for (const sql of seen) {
    assert.match(sql.trim(), /^SELECT\b/i);
    assert.doesNotMatch(sql.replace(/substr\(coalesce\(message, ''\)[^)]*\)/, ""), /\bmessage\b|\bcontact\b/, sql);
  }
});

test("report tool takes the delivery start from 0004's own record, and refuses without one", async () => {
  const { d, add, io } = db();
  add({ message: audit, timestamp: "2026-12-11T17:00:00.000Z" });
  d.raw.prepare("UPDATE schema_events SET applied_at = '2026-12-12T00:00:00.000Z'").run();
  const o = quiet();
  assert.equal(await funnel(["--since", "2026-12-07", "--until", "2026-12-21", "--json"], io, o.out, NOW), 0);
  const r = JSON.parse(o.text());
  assert.equal(r.lifecycle_since, "2026-12-12T00:00:00.000Z");
  assert.equal(r.sla_2_business_days.unrecorded, 1); // stored before 0004 landed
  assert.equal(r.sla_2_business_days.overdue_open, 0);
  for (const bad of [["--lifecycle-since", "yesterday"], ["--lifecycle-since", "--json"], ["--lifecycle-since", "2026-12-12T25:00:00Z"], ["--since"], ["--extra"]]) {
    assert.equal(await funnel(["--since", "2026-12-07", "--until", "2026-12-21", ...bad], io, () => {}, NOW), 2, bad.join(" "));
  }
  d.raw.exec("DELETE FROM schema_events");
  const o2 = quiet();
  assert.equal(await funnel(["--since", "2026-12-07", "--until", "2026-12-21"], io, o2.out, NOW), 1);
  assert.match(o2.text(), /REFUSED/);
});

test("before 0004 the report says UNMEASURED, using the error shape wrangler really prints", async () => {
  const { add, io } = db();
  add({ message: audit, timestamp: "2026-12-11T17:00:00.000Z" });
  /* Measured 2026-12-12: wrangler --json prints the failure as JSON on stdout and exits 1. */
  const old = {
    async query(sql) {
      if (/audit_delivered_at|schema_events/.test(sql)) {
        const e = new Error("Command failed: npx --yes wrangler d1 execute fowned-leads --remote --json --command ...");
        e.stdout = JSON.stringify({ error: { text: "A request to the Cloudflare API failed.", notes: [{ text: "no such column: audit_delivered_at at offset 7: SQLITE_ERROR [code: 7500]" }] } });
        e.stderr = "";
        throw e;
      }
      return io.query(sql);
    },
  };
  const o = quiet();
  assert.equal(await funnel(["--since", "2026-12-07", "--until", "2026-12-21", "--json"], old, o.out, NOW), 0);
  const r = JSON.parse(o.text());
  assert.match(r.lifecycle_columns, /UNMEASURED/);
  assert.equal(r.sla_2_business_days.unrecorded, 1);
  assert.equal(r.sla_2_business_days.overdue_open, 0);
  /* Any other failure is not swallowed. */
  const broken = { async query() { const e = new Error("network down"); e.stdout = ""; throw e; } };
  await assert.rejects(funnel(["--since", "2026-12-07", "--until", "2026-12-21"], broken, () => {}, NOW), /network down/);
});

/* ---- holiday coverage (one calendar for the alert and the report) ------ */
import { auditDueDate, AUDIT_HOLIDAYS, AUDIT_COVERAGE } from "../functions/api/lead.js";
import { redactNotifyError, notifyExceptions } from "../src/lifecycle.mjs";

test("holidays: a Dec 23 request is due Dec 28 and a Dec 30 request Jan 4, in the alert and in the report", () => {
  assert.ok(AUDIT_HOLIDAYS.has("2026-12-25") && AUDIT_HOLIDAYS.has("2027-01-01"));
  /* Wed Dec 23 noon Pacific: Thu Dec 24 is day 1, Fri Dec 25 is a holiday, Mon Dec 28 is day 2. */
  assert.equal(auditDueDate(new Date("2026-12-23T20:00:00Z")), "12/28/2026");
  assert.equal(dueDay("2026-12-23T20:00:00Z"), "2026-12-28");
  /* Wed Dec 30: Thu Dec 31 is day 1, Fri Jan 1 is a holiday, Mon Jan 4 is day 2. */
  assert.equal(auditDueDate(new Date("2026-12-30T20:00:00Z")), "01/04/2027");
  assert.equal(dueDay("2026-12-30T20:00:00Z"), "2027-01-04");
  /* 23:30 Pacific on Dec 23 is still Dec 23 (UTC already says Dec 24). */
  assert.equal(dueDay("2026-12-24T07:30:00Z"), "2026-12-28");
  /* A day the list does not name is left alone. */
  assert.equal(dueDay("2026-12-22T20:00:00Z"), "2026-12-24");
  assert.equal(dueDay("2026-12-14T17:00:00.000Z"), "2026-12-16");
});

test("holidays: a Dec 23 request still open on Dec 26 is not yet overdue, and is overdue on Dec 29", () => {
  const lead = { message: audit, status: "NEW", timestamp: "2026-12-23T20:00:00.000Z", source: "GOOGLE_ORGANIC", notified: 1 };
  const at = (now) => funnelReport({ eventCounts: [], leads: [lead], since: "2026-12-20T00:00:00.000Z", until: "2027-01-10T00:00:00.000Z", now, lifecycleSince: "2026-12-10T00:00:00.000Z" }).sla_2_business_days;
  assert.equal(at("2026-12-26T20:00:00.000Z").open_not_due, 1);
  assert.equal(at("2026-12-28T20:00:00.000Z").open_not_due, 1);
  assert.equal(at("2026-12-29T20:00:00.000Z").overdue_open, 1);
});

test("holidays: coverage is a HOLD with CHUDI producing and no backup; Clyde is not assumed", () => {
  assert.equal(AUDIT_COVERAGE.owner, "CHUDI");
  assert.equal(AUDIT_COVERAGE.backup, null);
  assert.match(AUDIT_COVERAGE.holidays, /^HOLD/);
});

/* ---- one channel failed, the other landed ------------------------------ */

test("notify exception: redaction keeps the channel and status code, drops addresses, URLs and bodies", () => {
  assert.equal(redactNotifyError('EMAIL RESEND_422: {"message":"Invalid `to` field: owner@example.com"}'), "EMAIL RESEND_422");
  assert.equal(redactNotifyError("EMAIL RESEND_503: down | SLACK webhook 1/1 503: no_service"), "EMAIL RESEND_503 | SLACK webhook 1/1 503");
  assert.equal(redactNotifyError("EMAIL TypeError: fetch failed https://api.resend.com/emails"), "EMAIL TypeError");
  assert.equal(redactNotifyError("EMAIL NOTIFY_NOT_CONFIGURED"), "EMAIL NOTIFY_NOT_CONFIGURED");
  assert.equal(redactNotifyError(null), null);
});

test("notify exception: an unowned lead names no borrowed recovery owner", () => {
  const [x] = notifyExceptions([{ id: 9, owner: "UNASSIGNED", notified: 1, notify_error: "EMAIL RESEND_500: x" }]);
  assert.match(x.recovery_owner, /^NONE/);
  assert.doesNotMatch(JSON.stringify(x), /CLYDE/);
});

test("notify exception: a Slack-only failure says the email arrived and asks for the webhook fix, not a lead recovery", () => {
  const [x] = notifyExceptions([{ id: 4, owner: "CHUDI", notified: 1, notify_error: "SLACK webhook 1/1 403: no_service" }]);
  assert.deepEqual(x.failed, ["SLACK"]);
  assert.match(x.recover, /email for lead 4 arrived/);
  assert.doesNotMatch(x.recover, /never arrived/);
});

test("notify exception: an unset Slack webhook alone is configuration and raises nothing; a missing email config does", () => {
  assert.deepEqual(notifyExceptions([{ id: 5, owner: "CHUDI", notified: 1, notify_error: "SLACK SLACK_NOT_CONFIGURED" }]), []);
  const [x] = notifyExceptions([{ id: 6, owner: "CHUDI", notified: 1, notify_error: "EMAIL NOTIFY_NOT_CONFIGURED | SLACK SLACK_NOT_CONFIGURED" }]);
  assert.deepEqual(x.failed, ["EMAIL"]);
  assert.equal(x.error, "EMAIL NOTIFY_NOT_CONFIGURED");
});

test("notify exception: a provider body containing ' | ' is not split into a fake channel, and leaks no address", () => {
  const [x] = notifyExceptions([{ id: 7, owner: "CHUDI", notified: 1, notify_error: "EMAIL RESEND_403: bad a | b@example.com here" }]);
  assert.deepEqual(x.failed, ["EMAIL"]);
  assert.equal(x.error, "EMAIL RESEND_403");
  assert.doesNotMatch(JSON.stringify(x), /example\.com/);
});

test("the report carries the holiday coverage HOLD where the promise is read", () => {
  const r = funnelReport({ eventCounts: [], leads: [], since: "2026-12-20T00:00:00.000Z", until: "2026-12-21T00:00:00.000Z", now: "2026-12-21T00:00:00.000Z", lifecycleSince: null });
  assert.equal(r.audit_coverage.owner, "CHUDI");
  assert.equal(r.audit_coverage.backup, null);
  assert.deepEqual(r.audit_coverage.holidays_skipped, ["2026-12-25", "2027-01-01"]);
});
