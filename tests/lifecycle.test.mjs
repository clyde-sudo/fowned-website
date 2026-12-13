/**
 * Lead lifecycle (src/lifecycle.mjs, migrations/0004, tools/lead-status.mjs,
 * tools/funnel-report.mjs). Every write here goes to the in-memory D1 from
 * tests/helpers/fake-d1.mjs with all migrations applied. Nothing touches the
 * production database: the tools take a { query, exec } pair and get this one.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeD1 } from "./helpers/fake-d1.mjs";
import { onRequestPost, AUDIT_REQUEST_MARKER } from "../functions/api/lead.js";
import { planTransition, funnelReport, pacificDay, dueDay, lit } from "../src/lifecycle.mjs";
import { main as leadStatus } from "../tools/lead-status.mjs";
import { main as funnel } from "../tools/funnel-report.mjs";

const AT = "2026-12-14T18:00:00.000Z";

function db() {
  const d = fakeD1();
  const add = (o) => {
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
  const steps = (id) => d.raw.prepare("SELECT * FROM lead_transitions WHERE lead_id = ?").all(id);
  return { d, add, io, lead, steps };
}
const audit = `${AUDIT_REQUEST_MARKER} Please check example.com.`;
const quiet = () => { const lines = []; return { lines, out: (s) => lines.push(s) }; };

test("migration 0004 adds the stamps and the one-row-per-step table", () => {
  const { d } = db();
  const cols = d.raw.prepare("PRAGMA table_info(leads)").all().map((c) => c.name);
  for (const c of ["audit_delivered_at", "qualified_at", "disqualified_at"]) assert.ok(cols.includes(c), c);
  const idx = d.raw.prepare("PRAGMA index_list(lead_transitions)").all();
  assert.ok(idx.some((i) => i.name === "idx_lead_transitions_once" && i.unique === 1));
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

test("an audit request goes NEW -> AUDIT_DELIVERED -> QUALIFIED, stamped and logged", async () => {
  const { add, io, lead, steps } = db();
  const id = add({ message: audit });
  const o = quiet();
  assert.equal(await leadStatus([String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT, "--apply"], io, o.out), 0, o.lines.join("\n"));
  assert.equal(lead(id).status, "AUDIT_DELIVERED");
  assert.equal(lead(id).audit_delivered_at, AT);
  const later = "2026-12-15T18:00:00.000Z";
  assert.equal(await leadStatus([String(id), "QUALIFIED", "--by", "CLYDE", "--at", later, "--apply"], io, o.out), 0);
  assert.equal(lead(id).qualified_at, later);
  assert.deepEqual(steps(id).map((s) => [s.from_status, s.to_status, s.by]), [["NEW", "AUDIT_DELIVERED", "CHUDI"], ["AUDIT_DELIVERED", "QUALIFIED", "CLYDE"]]);
});

test("dry run is the default and writes nothing", async () => {
  const { add, io, lead, steps } = db();
  const id = add({ message: audit });
  const o = quiet();
  assert.equal(await leadStatus([String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT], io, o.out), 0);
  assert.match(o.lines.join("\n"), /DRY RUN/);
  assert.equal(lead(id).status, "NEW");
  assert.equal(steps(id).length, 0);
});

test("refused steps write nothing", async () => {
  const { add, io, lead, steps } = db();
  const plain = add({ message: "Call me about pricing." });
  const done = add({ message: audit, status: "DISQUALIFIED" });
  const cases = [
    [[String(plain), "AUDIT_DELIVERED", "--by", "CHUDI"], /did not request an audit/],
    [[String(done), "QUALIFIED", "--by", "CHUDI"], /DISQUALIFIED cannot move to QUALIFIED/],
    [[String(plain), "WON", "--by", "CHUDI"], /unknown status WON/],
    [[String(plain), "QUALIFIED", "--by", "SOMEONE"], /unknown actor/],
    [[String(plain), "QUALIFIED", "--by", "CHUDI", "--at", "yesterday"], /ISO 8601/],
    [["999", "QUALIFIED", "--by", "CHUDI"], /no such lead/],
  ];
  for (const [args, re] of cases) {
    const o = quiet();
    assert.equal(await leadStatus([...args, "--apply"], io, o.out), 1, args.join(" "));
    assert.match(o.lines.join("\n"), re);
  }
  assert.equal(lead(plain).status, "NEW");
  assert.equal(steps(plain).length + steps(done).length, 0);
});

test("the same step recorded twice is one row, and a stale plan writes nothing", async () => {
  const { d, add, lead, steps } = db();
  const id = add({ message: audit });
  const plan = planTransition(lead(id), "AUDIT_DELIVERED", { at: AT, by: "CHUDI" });
  d.raw.exec(plan.sql);
  d.raw.exec(plan.sql);
  assert.equal(steps(id).length, 1);
  /* Someone else disqualified the lead after this plan was made. */
  const id2 = add({ message: audit });
  const stale = planTransition(lead(id2), "AUDIT_DELIVERED", { at: AT, by: "CHUDI" });
  d.raw.prepare("UPDATE leads SET status = 'DISQUALIFIED' WHERE id = ?").run(id2);
  d.raw.exec(stale.sql);
  assert.equal(lead(id2).status, "DISQUALIFIED");
  assert.equal(lead(id2).audit_delivered_at, null);
  assert.equal(steps(id2).length, 0);
});

test("two people recording different steps at once leave one step and a log that agrees", () => {
  const { d, add, lead, steps } = db();
  const id = add({ message: audit });
  const [u1, i1] = planTransition(lead(id), "AUDIT_DELIVERED", { at: AT, by: "CHUDI" }).sql.split(";\n").map((s) => s.replace(/;?$/, ";"));
  const [u2, i2] = planTransition(lead(id), "DISQUALIFIED", { at: "2026-12-14T18:00:01.000Z", by: "CLYDE" }).sql.split(";\n").map((s) => s.replace(/;?$/, ";"));
  for (const s of [u1, u2, i1, i2]) d.raw.exec(s);
  assert.equal(lead(id).status, "AUDIT_DELIVERED");
  assert.equal(lead(id).disqualified_at, null);
  assert.deepEqual(steps(id).map((s) => s.to_status), ["AUDIT_DELIVERED"]);
});

test("two people recording the same step at once: the log credits the one whose update landed", () => {
  const { d, add, lead, steps } = db();
  const id = add({ message: audit });
  const split = (p) => p.sql.split(";\n").map((s) => s.replace(/;?$/, ";"));
  const [u1, i1] = split(planTransition(lead(id), "AUDIT_DELIVERED", { at: AT, by: "CHUDI" }));
  const [u2, i2] = split(planTransition(lead(id), "AUDIT_DELIVERED", { at: "2026-12-14T18:05:00.000Z", by: "CLYDE" }));
  for (const s of [u1, u2, i2, i1]) d.raw.exec(s);
  assert.equal(lead(id).audit_delivered_at, AT);
  assert.deepEqual(steps(id).map((s) => [s.by, s.at]), [["CHUDI", AT]]);
});

test("a retried log statement adds no second row", () => {
  const { d, add, lead, steps } = db();
  const id = add({ message: audit });
  const [u, i] = planTransition(lead(id), "AUDIT_DELIVERED", { at: AT, by: "CHUDI" }).sql.split(";\n").map((s) => s.replace(/;?$/, ";"));
  d.raw.exec(u); d.raw.exec(i); d.raw.exec(i);
  assert.equal(steps(id).length, 1);
});

test("a note is stored as text, never run as SQL", async () => {
  const { d, add, io, steps } = db();
  const id = add({ message: audit });
  const note = "sent'); DROP TABLE leads; --\nline two";
  assert.equal(await leadStatus([String(id), "AUDIT_DELIVERED", "--by", "CHUDI", "--at", AT, "--note", note, "--apply"], io, () => {}), 0);
  assert.equal(steps(id)[0].note, note.replace("\n", " "));
  assert.ok(d.raw.prepare("SELECT count(*) AS n FROM leads").get().n >= 1);
  assert.equal(lit("it's"), "'it''s'");
});

test("due day counts 2 business days on the Pacific calendar", () => {
  assert.equal(dueDay("2026-12-11T17:00:00.000Z"), "2026-12-15"); // Fri morning -> Tue
  assert.equal(dueDay("2026-12-12T07:00:00.000Z"), "2026-12-15"); // Fri 23:00 Pacific -> Tue
  assert.equal(dueDay("2026-12-14T17:00:00.000Z"), "2026-12-16"); // Mon -> Wed
  assert.equal(pacificDay("2026-12-16T07:59:00.000Z"), "2026-12-15");
});

test("report keeps stages apart, counts unknown attribution, and scores the promise", () => {
  const since = "2026-12-07T00:00:00.000Z", until = "2026-12-21T00:00:00.000Z", now = "2026-12-18T20:00:00.000Z";
  const events = [
    { ev: "page_view", at: "2026-12-08T01:00:00.000Z", source: "GOOGLE_ORGANIC" },
    { ev: "page_view", at: "2026-12-08T02:00:00.000Z", source: "DIRECT_OR_UNKNOWN" },
    { ev: "page_view", at: "2026-12-21T00:00:00.000Z", source: "GOOGLE_ORGANIC" }, // until is exclusive
    { ev: "audit_start", at: "2026-12-08T03:00:00.000Z", source: "GOOGLE_ORGANIC" },
    { ev: "audit_complete", at: "2026-12-08T03:05:00.000Z", source: "GOOGLE_ORGANIC" },
  ];
  const leads = [
    { message: audit, status: "AUDIT_DELIVERED", timestamp: "2026-12-11T17:00:00.000Z", audit_delivered_at: "2026-12-15T22:00:00.000Z", source: "GOOGLE_ORGANIC", notified: 1 }, // due 12-15: met
    { message: audit, status: "AUDIT_DELIVERED", timestamp: "2026-12-11T17:00:00.000Z", audit_delivered_at: "2026-12-16T17:00:00.000Z", source: "DIRECT_OR_UNKNOWN", notified: 1 }, // late
    { message: audit, status: "NEW", timestamp: "2026-12-14T17:00:00.000Z", source: "OBSERVED_AI_REFERRER", notified: 0 }, // due 12-16, open on 12-18: overdue
    { message: audit, status: "NEW", timestamp: "2026-12-18T17:00:00.000Z", source: "GOOGLE_ORGANIC", notified: 1 }, // due 12-22: not yet due
    { message: audit, status: "NEW", timestamp: "2026-12-08T17:00:00.000Z", source: "GOOGLE_ORGANIC", notified: 1 }, // before lifecycle: unrecorded
    { message: null, status: "QUALIFIED", timestamp: "2026-12-09T17:00:00.000Z", qualified_at: "2026-12-10T17:00:00.000Z", kind: "BOOKING_SCHEDULED", source: "OTHER_REFERRER", notified: 1 },
  ];
  const r = funnelReport({ events, leads, since, until, now, lifecycleSince: "2026-12-10T00:00:00.000Z" });
  assert.equal(r.events.page_view, 2);
  assert.equal(r.events.page_view_unknown_source, 1);
  assert.deepEqual(r.events.page_view_by_source, { GOOGLE_ORGANIC: 1, DIRECT_OR_UNKNOWN: 1 });
  assert.equal(r.events.audit_start, 1);
  assert.deepEqual(r.leads, { stored: 6, unknown_source: 1, bookings: 1, audit_requests: 5, audit_delivered: 2, qualified: 1, disqualified: 0, unnotified: 1 });
  assert.deepEqual(r.sla_2_business_days, { met: 1, late: 1, overdue_open: 1, open_not_due: 1, unrecorded: 1 });
  assert.deepEqual(r.not_instrumented, ["receipt", "affiliate", "maintenance"]);
});

test("report tool reads no message text and says UNMEASURED before the migration", async () => {
  const { add, io } = db();
  add({ message: audit, timestamp: "2026-12-11T17:00:00.000Z" });
  const seen = [];
  const spy = { async query(sql) { seen.push(sql); return io.query(sql); }, exec: io.exec };
  const o = quiet();
  assert.equal(await funnel(["--since", "2026-12-07", "--until", "2026-12-21", "--json"], spy, o.out, "2026-12-18T20:00:00.000Z"), 0);
  const r = JSON.parse(o.lines.join("\n"));
  assert.equal(r.leads.audit_requests, 1);
  assert.equal(r.lifecycle_columns, "present");
  for (const sql of seen) {
    assert.doesNotMatch(sql.replace(/substr\(coalesce\(message[^)]*\)[^)]*\)/, ""), /\bmessage\b|\bcontact\b/, sql);
    assert.match(sql.trim(), /^SELECT\b/i);
  }
  /* A production database without 0004: the lifecycle columns do not exist. */
  const old = { async query(sql) { if (/audit_delivered_at/.test(sql)) throw new Error("D1_ERROR: no such column: audit_delivered_at"); return io.query(sql); } };
  const o2 = quiet();
  assert.equal(await funnel(["--since", "2026-12-07", "--until", "2026-12-21", "--json"], old, o2.out, "2026-12-18T20:00:00.000Z"), 0);
  const r2 = JSON.parse(o2.lines.join("\n"));
  assert.match(r2.lifecycle_columns, /UNMEASURED/);
  assert.equal(r2.sla_2_business_days.unrecorded, 1);
  assert.equal(r2.sla_2_business_days.overdue_open, 0);
});
