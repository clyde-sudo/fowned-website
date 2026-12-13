#!/usr/bin/env node
/**
 * Read-only funnel and delivery-promise report from the production D1. It
 * only runs SELECTs, and it reads the audit-request marker inside SQL, so no
 * message text or contact detail leaves the database.
 *
 *   node tools/funnel-report.mjs --since 2026-11-13 --until 2026-12-11 [--lifecycle-since <ISO>] [--json]
 *
 * --lifecycle-since: when migration 0004 reached production. Audit requests
 * stored before it have no delivery record and are counted as unrecorded.
 */
import { funnelReport } from "../src/lifecycle.mjs";
import { AUDIT_REQUEST_MARKER } from "../functions/api/lead.js";
import { lit } from "../src/lifecycle.mjs";

const day = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || "") ? `${s}T00:00:00.000Z` : null);

export async function main(argv, d1, out = console.log, now = new Date().toISOString()) {
  const flag = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
  const since = day(flag("since")), until = day(flag("until"));
  if (!since || !until || since >= until) { out("usage: funnel-report.mjs --since YYYY-MM-DD --until YYYY-MM-DD [--lifecycle-since ISO] [--json]"); return 2; }
  const win = `>= ${lit(since)} AND %s < ${lit(until)}`;
  const events = await d1.query(`SELECT ev, at, source FROM events WHERE at ${win.replace("%s", "at")}`);
  const base = `id, status, timestamp, source, kind, notified,
    substr(coalesce(message, ''), 1, ${AUDIT_REQUEST_MARKER.length}) = ${lit(AUDIT_REQUEST_MARKER)} AS audit_request`;
  let leads, lifecycle = true;
  try {
    leads = await d1.query(`SELECT ${base}, audit_delivered_at, qualified_at, disqualified_at FROM leads WHERE timestamp ${win.replace("%s", "timestamp")}`);
  } catch (e) {
    if (!/no such column/i.test(String(e?.message || e) + String(e?.stderr || ""))) throw e;
    lifecycle = false;
    leads = await d1.query(`SELECT ${base} FROM leads WHERE timestamp ${win.replace("%s", "timestamp")}`);
  }
  const r = funnelReport({ events, leads, since, until, now, lifecycleSince: lifecycle ? flag("lifecycle-since") || null : until });
  r.lifecycle_columns = lifecycle ? "present" : "absent: migration 0004 not applied, delivery is UNMEASURED";
  if (argv.includes("--json")) { out(JSON.stringify(r, null, 1)); return 0; }
  out(`Funnel ${flag("since")} to ${flag("until")} (until exclusive)`);
  for (const [k, v] of Object.entries(r.events)) out(`  event ${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`);
  for (const [k, v] of Object.entries(r.leads)) out(`  leads ${k}: ${v}`);
  out(`  2-business-day promise: ${JSON.stringify(r.sla_2_business_days)}`);
  out(`  lifecycle columns: ${r.lifecycle_columns}`);
  out(`  not instrumented (no offer yet): ${r.not_instrumented.join(", ")}`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { remote } = await import("./d1.mjs");
  process.exit(await main(process.argv.slice(2), remote));
}
