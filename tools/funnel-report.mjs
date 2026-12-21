#!/usr/bin/env node
/**
 * Read-only funnel and delivery-promise report from the production D1, or from
 * the local copy named by FOWNED_D1_LOCAL_PERSIST (see tools/d1.mjs). It
 * only runs SELECTs, counts events inside SQL, and reads the audit-request
 * marker inside SQL, so no message text or contact detail leaves the database.
 *
 *   node tools/funnel-report.mjs --since 2026-11-13 --until 2026-12-11 [--lifecycle-since <ISO>] [--json]
 *
 * Delivery is measured from when migration 0004 landed (its schema_events
 * row), or from --lifecycle-since if given. Before 0004 the report still runs
 * and says delivery is UNMEASURED.
 */
import { isEntry } from "./is-entry.mjs";
import { funnelReport, lit, AUDIT_REQUEST_SQL, validIso } from "../src/lifecycle.mjs";

const day = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || "") ? `${s}T00:00:00.000Z` : null);
/* wrangler --json prints a failed query as JSON on stdout and exits 1
 * (measured 2026-12-12 against fowned-leads), so every stream is checked. */
const missing = (e) => /no such (column|table)/i.test([e?.message, e?.stdout, e?.stderr].map(String).join(" "));

export async function main(argv, d1, out = console.log, now = new Date().toISOString()) {
  const USAGE = "usage: funnel-report.mjs --since YYYY-MM-DD --until YYYY-MM-DD [--lifecycle-since ISO] [--json]";
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (["--since", "--until", "--lifecycle-since"].includes(a)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) { out(`${a} needs a value\n${USAGE}`); return 2; }
      flags[a.slice(2)] = v; i++;
    } else if (a !== "--json") { out(`unknown argument ${a}\n${USAGE}`); return 2; }
  }
  const flag = (n) => flags[n];
  const since = day(flag("since")), until = day(flag("until"));
  if (!since || !until || since >= until || !validIso(since) || !validIso(until)) { out(USAGE); return 2; }
  if (flag("lifecycle-since") !== undefined && !validIso(flag("lifecycle-since"))) { out(`--lifecycle-since must be a real ISO 8601 UTC time\n${USAGE}`); return 2; }
  const eventCounts = await d1.query(`SELECT ev, source, count(*) AS n FROM events WHERE at >= ${lit(since)} AND at < ${lit(until)} GROUP BY ev, source`);
  const base = `id, status, timestamp, source, kind, notified, notify_error, owner, ${AUDIT_REQUEST_SQL}`;
  const where = `WHERE timestamp >= ${lit(since)} AND timestamp < ${lit(until)}`;
  let leads, lifecycleSince = flag("lifecycle-since") || null, state = "present";
  try {
    leads = await d1.query(`SELECT ${base}, audit_delivered_at, qualified_at, disqualified_at FROM leads ${where}`);
  } catch (e) {
    if (!missing(e)) throw e;
    state = "absent: migration 0004 not applied, delivery is UNMEASURED";
    lifecycleSince = null;
    leads = await d1.query(`SELECT ${base} FROM leads ${where}`);
  }
  if (state === "present" && !lifecycleSince) {
    try {
      lifecycleSince = (await d1.query(`SELECT applied_at FROM schema_events WHERE name = '0004_lead_lifecycle'`))[0]?.applied_at || null;
    } catch (e) { if (!missing(e)) throw e; }
    if (!lifecycleSince) { out("REFUSED: the lifecycle columns exist but 0004 has no schema_events row; pass --lifecycle-since with the time 0004 was applied"); return 1; }
  }
  const r = funnelReport({ eventCounts, leads, since, until, now, lifecycleSince });
  r.lifecycle_columns = state;
  r.lifecycle_since = lifecycleSince;
  if (argv.includes("--json")) { out(JSON.stringify(r, null, 1)); return 0; }
  out(`Funnel ${flag("since")} to ${flag("until")} (until exclusive)`);
  for (const [k, v] of Object.entries(r.events)) out(`  event ${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`);
  out(`  event on the server list but sent by no page: ${JSON.stringify(r.events_never_sent)}`);
  for (const [k, v] of Object.entries(r.leads)) out(`  leads ${k}: ${v}`);
  for (const x of r.notify_exceptions) out(`  NOTIFY EXCEPTION lead ${x.id}: ${x.error}; recovery owner ${x.recovery_owner}; ${x.recover}`);
  out(`  2-business-day promise: ${JSON.stringify(r.sla_2_business_days)} (delivery recorded since ${lifecycleSince ?? "never"})`);
  out(`  lifecycle columns: ${r.lifecycle_columns}`);
  out(`  audit coverage: owner ${r.audit_coverage.owner}, backup ${r.audit_coverage.backup ?? "NONE"}, ${r.audit_coverage.holidays} (${r.audit_coverage.holidays_skipped.join(", ")})`);
  out(`  not instrumented (no offer yet): ${r.not_instrumented.join(", ")}`);
  return 0;
}

if (isEntry(import.meta.url)) {
  const { chosen } = await import("./d1.mjs");
  process.exit(await main(process.argv.slice(2), chosen()));
}
