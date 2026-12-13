/**
 * Lead lifecycle after /api/lead has stored a row: the audit is delivered, the
 * lead is qualified or not. These steps happen by hand (a person emails the
 * audit within 2 business days), so nothing here runs on its own. It gives the
 * person one safe way to record each step, and gives the funnel report the
 * timestamps it needs to measure the 2-business-day promise.
 *
 * Mandate 2026-12-11 s3: instrument audit start/complete/deliver and qualified
 * lead, with dedup, attribution and privacy, tested on isolated fixtures and
 * never on the production D1. Receipt, affiliate and maintenance have no offer
 * behind them yet, so they get no status until an offer exists.
 *
 * Pure functions only. tools/lead-status.mjs and tools/funnel-report.mjs do the
 * I/O; tests/lifecycle.test.mjs runs the SQL these functions write against the
 * real migrations in memory.
 */
import { AUDIT_REQUEST_MARKER, auditDueDate } from "../functions/api/lead.js";

/** Where a lead can go next. DISQUALIFIED and QUALIFIED end the free funnel. */
export const TRANSITIONS = {
  NEW: ["AUDIT_DELIVERED", "QUALIFIED", "DISQUALIFIED"],
  AUDIT_DELIVERED: ["QUALIFIED", "DISQUALIFIED"],
  QUALIFIED: [],
  DISQUALIFIED: [],
};

/** Who may record a step. Mirrors OWNERS in functions/api/lead.js, minus UNASSIGNED. */
export const ACTORS = new Set(["PHOENIX", "CLYDE", "CHUDI"]);

/** The column each status stamps. */
const STAMP = { AUDIT_DELIVERED: "audit_delivered_at", QUALIFIED: "qualified_at", DISQUALIFIED: "disqualified_at" };

export const isAuditRequest = (lead) =>
  typeof lead?.message === "string" && lead.message.startsWith(AUDIT_REQUEST_MARKER);

/** SQL string literal. The tools pass these through `wrangler d1 execute`,
 * which takes no bind parameters, so every value is quoted here and nowhere else. */
export const lit = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

/**
 * Check a step and write its SQL. Returns { sql } or { error }.
 *
 * Order matters, and neither statement relies on changes() or a transaction:
 * 1. The UPDATE moves the lead only if it still has the status the plan was
 *    made against, and stamps it with this plan's time.
 * 2. The INSERT logs the step only if the lead now carries this status and
 *    this stamp, which is proof that step 1 landed for this plan.
 * So two people recording different steps at once leave one applied step
 * and one log row that agree, a stale plan writes nothing, and a retried
 * plan adds no second log row (unique index on lead and status).
 */
export function planTransition(lead, to, { at, by, note = null }) {
  if (!lead) return { error: "no such lead" };
  const from = lead.status;
  if (!(from in TRANSITIONS)) return { error: `lead ${lead.id} has unknown status ${from}` };
  if (!(to in STAMP)) return { error: `unknown status ${to}` };
  if (!TRANSITIONS[from].includes(to)) return { error: `${from} cannot move to ${to}` };
  if (to === "AUDIT_DELIVERED" && !isAuditRequest(lead)) return { error: `lead ${lead.id} did not request an audit` };
  if (!ACTORS.has(by)) return { error: `unknown actor ${by}` };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(at)) return { error: `at must be ISO 8601 UTC, got ${at}` };
  const clean = note === null ? null : String(note).replace(/[\u0000-\u001f]/g, " ").slice(0, 200);
  const id = Number(lead.id);
  if (!Number.isInteger(id) || id < 1) return { error: `bad lead id ${lead.id}` };
  const sql = [
    `UPDATE leads SET status = ${lit(to)}, ${STAMP[to]} = ${lit(at)}
  WHERE id = ${id} AND status = ${lit(from)};`,
    `INSERT OR IGNORE INTO lead_transitions (lead_id, from_status, to_status, at, by, note)
  SELECT id, ${lit(from)}, status, ${lit(at)}, ${lit(by)}, ${lit(clean)} FROM leads
  WHERE id = ${id} AND status = ${lit(to)} AND ${STAMP[to]} = ${lit(at)};`,
  ].join("\n");
  return { sql };
}

/** YYYY-MM-DD on the Pacific calendar, the same calendar auditDueDate counts on. */
export function pacificDay(iso) {
  const [m, d, y] = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(iso)).split("/");
  return `${y}-${m}-${d}`;
}

/** The promised delivery day for a request, as YYYY-MM-DD. */
export function dueDay(requestIso) {
  const [m, d, y] = auditDueDate(new Date(requestIso)).split("/");
  return `${y}-${m}-${d}`;
}

/**
 * Funnel counts for one window, every stage kept separate (mandate: impressions,
 * clicks, sessions, leads and cash are never merged). `since` is inclusive and
 * `until` exclusive, both ISO. `now` decides which undelivered audits are overdue.
 *
 * Attribution: a lead or event whose source is DIRECT_OR_UNKNOWN is counted as
 * unknown, never as direct (see functions/api/event.js).
 *
 * SLA: a delivered audit met the promise when its Pacific delivery day is on or
 * before the due day. Requests stored before audit_delivered_at existed have no
 * delivery record; they are counted as unrecorded, not as late and not as met.
 */
export function funnelReport({ events, leads, since, until, now, lifecycleSince = null }) {
  const inWin = (t) => t >= since && t < until;
  const ev = events.filter((e) => inWin(e.at));
  const count = (name) => ev.filter((e) => e.ev === name).length;
  const pv = ev.filter((e) => e.ev === "page_view");
  const bySource = {};
  for (const e of pv) bySource[e.source] = (bySource[e.source] || 0) + 1;

  const ld = leads.filter((l) => inWin(l.timestamp));
  /* The report tool computes audit_request inside SQL so message text never
   * leaves D1; fixtures may pass the message instead. */
  const requests = ld.filter((l) => (l.audit_request === undefined ? isAuditRequest(l) : Boolean(l.audit_request)));
  const sla = { met: 0, late: 0, overdue_open: 0, open_not_due: 0, unrecorded: 0 };
  const today = pacificDay(now);
  for (const l of requests) {
    const due = dueDay(l.timestamp);
    if (l.audit_delivered_at) {
      pacificDay(l.audit_delivered_at) <= due ? sla.met++ : sla.late++;
    } else if (lifecycleSince && l.timestamp < lifecycleSince) {
      sla.unrecorded++;
    } else if (l.status !== "NEW") {
      sla.unrecorded++;
    } else {
      today > due ? sla.overdue_open++ : sla.open_not_due++;
    }
  }
  const unknown = (rows) => rows.filter((r) => !r.source || r.source === "DIRECT_OR_UNKNOWN").length;
  return {
    window: { since, until },
    events: {
      page_view: pv.length,
      page_view_by_source: bySource,
      page_view_unknown_source: unknown(pv),
      cta_click: count("cta_click"),
      audit_start: count("audit_start"),
      audit_complete: count("audit_complete"),
      audit_request: count("audit_request"),
      lead_submit: count("lead_submit"),
      lead_success: count("lead_success"),
      booking_click: count("booking_click"),
      booking_scheduled: count("booking_scheduled"),
    },
    leads: {
      stored: ld.length,
      unknown_source: unknown(ld),
      bookings: ld.filter((l) => l.kind === "BOOKING_SCHEDULED").length,
      audit_requests: requests.length,
      audit_delivered: requests.filter((l) => l.audit_delivered_at).length,
      qualified: ld.filter((l) => l.qualified_at).length,
      disqualified: ld.filter((l) => l.disqualified_at).length,
      unnotified: ld.filter((l) => !l.notified).length,
    },
    sla_2_business_days: sla,
    not_instrumented: ["receipt", "affiliate", "maintenance"],
  };
}
