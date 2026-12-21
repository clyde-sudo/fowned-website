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
import { AUDIT_REQUEST_MARKER, auditDueDate, AUDIT_COVERAGE, AUDIT_HOLIDAYS } from "../functions/api/lead.js";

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
export const STAMP = { AUDIT_DELIVERED: "audit_delivered_at", QUALIFIED: "qualified_at", DISQUALIFIED: "disqualified_at" };

/* The tools compute audit_request inside SQL, so message text never leaves
 * D1; fixtures may pass the message instead. */
export const isAuditRequest = (lead) =>
  lead?.audit_request !== undefined && lead?.audit_request !== null
    ? Boolean(lead.audit_request)
    : typeof lead?.message === "string" && lead.message.startsWith(AUDIT_REQUEST_MARKER);

/** The SELECT expression that answers isAuditRequest without reading the text out. */
export const AUDIT_REQUEST_SQL = `substr(coalesce(message, ''), 1, ${AUDIT_REQUEST_MARKER.length}) = '${AUDIT_REQUEST_MARKER.replace(/'/g, "''")}' AS audit_request`;

/** A recorded time may be a little ahead of this clock (another machine). */
const SKEW_MS = 5 * 60 * 1000;

/** SQL string literal. The tools pass these through `wrangler d1 execute`,
 * which takes no bind parameters, so every value is quoted here and nowhere else. */
export const lit = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

/** A real instant in ISO 8601 UTC: the pattern alone lets hour 25 or 30 February through. */
export const validIso = (s) => {
  if (!ISO.test(s || "")) return false;
  const d = new Date(s);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 19) === s.slice(0, 19);
};

/** Log a step, only if the lead carries this step's stamp at this time. A
 * stamp is written only by the move into its status, and a lead never moves
 * back, so the stamp alone proves this plan's move landed, whatever status the
 * lead has moved on to since. */
const logSql = (id, from, to, at, by, note) =>
  `INSERT OR IGNORE INTO lead_transitions (lead_id, from_status, to_status, at, by, note)
  SELECT id, ${lit(from)}, ${lit(to)}, ${lit(at)}, ${lit(by)}, ${lit(note)} FROM leads
  WHERE id = ${id} AND ${STAMP[to]} = ${lit(at)};`;

/**
 * Check a step and write its SQL. Returns { sql, repair? } or { error }.
 *
 * Order matters, and neither statement relies on changes() or a transaction:
 * 1. The UPDATE moves the lead only if it still has the status the plan was
 *    made against, and stamps it with this plan's time.
 * 2. The INSERT logs the step only if the lead carries this step's stamp at
 *    this plan's time, which is proof that step 1 landed for this plan.
 * So two people recording different steps at once leave one applied step
 * and one log row that agree, a stale plan writes nothing, and a retried
 * plan adds no second log row (unique index on lead and status).
 *
 * A run cut off between the two statements leaves the lead stamped with no log
 * row. Re-running the same command (same --at) is then a repair, even if the
 * lead has moved on since: it writes only the missing log row. A different
 * --at for a step already stamped is refused, so a step is never recorded
 * twice with two times.
 *
 * `at` must fall between the request and now (plus a small clock skew): a
 * backdated delivery would score as on time, a future one as anything.
 */
export function planTransition(lead, to, { at, by, note = null, now = new Date().toISOString() }) {
  if (!lead) return { error: "no such lead" };
  const from = lead.status;
  if (!Object.hasOwn(TRANSITIONS, from)) return { error: `lead ${lead.id} has unknown status ${from}` };
  if (!Object.hasOwn(STAMP, to)) return { error: `unknown status ${to}` };
  if (!ACTORS.has(by)) return { error: `unknown actor ${by}` };
  if (!validIso(at)) return { error: `at must be a real ISO 8601 UTC time, got ${at}` };
  if (lead.timestamp && Date.parse(at) < Date.parse(lead.timestamp)) return { error: `at ${at} is before the request (${lead.timestamp})` };
  if (Date.parse(at) > Date.parse(now) + SKEW_MS) return { error: `at ${at} is in the future` };
  const id = Number(lead.id);
  if (!Number.isInteger(id) || id < 1) return { error: `bad lead id ${lead.id}` };
  const clean = note === null ? null : String(note).replace(/[\u0000-\u001f]/g, " ").slice(0, 200);
  if (lead[STAMP[to]]) {
    if (lead[STAMP[to]] !== at) return { error: `already ${to} at ${lead[STAMP[to]]}` };
    const prior = to === "AUDIT_DELIVERED" || !lead.audit_delivered_at ? "NEW" : "AUDIT_DELIVERED";
    return { sql: logSql(id, prior, to, at, by, clean), repair: true };
  }
  if (!TRANSITIONS[from].includes(to)) return { error: `${from} cannot move to ${to}` };
  if (to === "AUDIT_DELIVERED" && !isAuditRequest(lead)) return { error: `lead ${lead.id} did not request an audit` };
  const sql = [
    `UPDATE leads SET status = ${lit(to)}, ${STAMP[to]} = ${lit(at)}
  WHERE id = ${id} AND status = ${lit(from)};`,
    logSql(id, from, to, at, by, clean),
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
 * `until` exclusive, both ISO. `eventCounts` arrive already counted and windowed
 * in SQL ({ ev, source, n }); leads are windowed here. `now` decides which
 * undelivered audits are overdue. Deploy-proof rows (isTestRow) are excluded and
 * counted on their own line.
 *
 * Attribution: a lead or event whose source is DIRECT_OR_UNKNOWN is counted as
 * unknown, never as direct (see functions/api/event.js).
 *
 * SLA: a delivered audit met the promise when its Pacific delivery day is on or
 * before the due day. `lifecycleSince` is when migration 0004 landed: requests
 * stored before it have no delivery record and count as unrecorded, never as
 * late or met. Without it, every undelivered request counts as unrecorded.
 */
/** Rows that prove a deploy, not demand (tools/notify-test.sh marks them). */
export const isTestRow = (l) => l.status === "TEST" || l.source === "NOTIFY_TEST";

/** Events the server accepts that no page sends. The free audit is a request
 * form, so its stages are lead_start, lead_submit and audit_request. */
export const NEVER_SENT = ["audit_start", "audit_complete", "lead_success"];

/** Events a page sends, each counted by the report. */
export const SENT = ["page_view", "cta_click", "outbound_click", "lead_start", "lead_submit", "audit_request", "contact_submit", "booking_click", "booking_scheduled"];

/**
 * A notify_error safe to print in a report: the channel and the provider's
 * status code only. Resend's error body can quote a recipient address, so the
 * text after each code is dropped, and anything shaped like an email or a URL
 * is masked in case a code ever carries one.
 */
/* lead.js joins the two channels as "EMAIL ... | SLACK ...". A provider body
 * can itself contain " | ", so the split happens only where SLACK starts. */
const channelParts = (s) => String(s).split(/ \| (?=SLACK )/);

export function redactNotifyError(s) {
  if (!s) return null;
  return channelParts(s).map((part) => {
    const m = part.match(/^(EMAIL|SLACK)\s+(RESEND_\d{3}|webhook \d+\/\d+ (?:\d{3}|\w+)|[A-Za-z_]+)?/);
    const kept = m ? [m[1], m[2]].filter(Boolean).join(" ") : "UNKNOWN";
    return kept.replace(/[^\s@]+@[^\s@]+/g, "[email]").replace(/https?:\/\/\S+/g, "[url]");
  }).join(" | ");
}

/**
 * Leads a human heard about through one channel while the other failed.
 * `notified` stays 1 for them (somebody was told), so the unnotified count
 * cannot show them; this list is where they surface. The recovery owner is the
 * lead's own owner (an audit request starts as CHUDI); an unowned lead says so
 * instead of borrowing a name, and nobody is assumed to back anybody up.
 */
export function notifyExceptions(leads) {
  return leads
    .filter((l) => l.notified && l.notify_error)
    .map((l) => {
      /* Slack is optional (DEPLOYMENT.md): an unset webhook is configuration,
       * not a failure, so it never raises an exception on its own. A missing
       * email configuration does, because email is the record the owner keeps. */
      const parts = channelParts(l.notify_error).filter((p) => !/^SLACK SLACK_NOT_CONFIGURED\b/.test(p));
      if (!parts.length) return null;
      const error = redactNotifyError(parts.join(" | "));
      const failed = error.split(" | ").map((p) => p.split(" ")[0]);
      const owner = l.owner && l.owner !== "UNASSIGNED" ? l.owner : null;
      const emailLost = failed.includes("EMAIL");
      let recover;
      if (!owner) recover = `assign lead ${l.id} an owner before it can be recovered`;
      else if (emailLost) recover = `${owner}: the alert email for lead ${l.id} never arrived (Slack did); open it in D1, act on it, then node tools/lead-status.mjs ${l.id} <step> --by ${owner}`;
      else recover = `${owner}: the email for lead ${l.id} arrived, so nothing to recover on the lead; fix the Slack webhook`;
      return {
        id: l.id,
        failed,
        error,
        recovery_owner: owner || "NONE: unassigned, needs a named owner",
        recover,
      };
    })
    .filter(Boolean);
}

export function funnelReport({ eventCounts, leads, since, until, now, lifecycleSince }) {
  const count = (name) => eventCounts.filter((e) => e.ev === name).reduce((s, e) => s + Number(e.n), 0);
  const pv = eventCounts.filter((e) => e.ev === "page_view");
  const bySource = {};
  for (const e of pv) bySource[e.source] = (bySource[e.source] || 0) + Number(e.n);
  const unknownN = (rows) => rows.filter((r) => !r.source || r.source === "DIRECT_OR_UNKNOWN").reduce((s, r) => s + Number(r.n ?? 1), 0);

  const inWin = (t) => t >= since && t < until;
  const all = leads.filter((l) => inWin(l.timestamp));
  const ld = all.filter((l) => !isTestRow(l));
  const requests = ld.filter(isAuditRequest);
  const sla = { met: 0, late: 0, overdue_open: 0, open_not_due: 0, unrecorded: 0 };
  const today = pacificDay(now);
  for (const l of requests) {
    const due = dueDay(l.timestamp);
    if (l.audit_delivered_at) {
      pacificDay(l.audit_delivered_at) <= due ? sla.met++ : sla.late++;
    } else if (!lifecycleSince || l.timestamp < lifecycleSince || l.status !== "NEW") {
      sla.unrecorded++;
    } else {
      today > due ? sla.overdue_open++ : sla.open_not_due++;
    }
  }
  return {
    window: { since, until },
    events: {
      page_view: count("page_view"),
      page_view_by_source: bySource,
      page_view_unknown_source: unknownN(pv),
      cta_click: count("cta_click"),
      outbound_click: count("outbound_click"),
      lead_start: count("lead_start"),
      lead_submit: count("lead_submit"),
      audit_request: count("audit_request"),
      contact_submit: count("contact_submit"),
      booking_click: count("booking_click"),
      booking_scheduled: count("booking_scheduled"),
    },
    /* On the server's list but sent by no page (tests/funnel-events.test.mjs
     * checks js/ and src/ for this). Zero rows would read as "measured, none
     * happened", so each is UNMEASURED unless a row somehow exists. */
    events_never_sent: Object.fromEntries(NEVER_SENT.map((e) => [e, count(e) || "UNMEASURED"])),
    leads: {
      stored: ld.length,
      test_rows_excluded: all.length - ld.length,
      unknown_source: ld.filter((r) => !r.source || r.source === "DIRECT_OR_UNKNOWN").length,
      bookings: ld.filter((l) => l.kind === "BOOKING_SCHEDULED").length,
      audit_requests: requests.length,
      audit_delivered: requests.filter((l) => l.audit_delivered_at).length,
      qualified: ld.filter((l) => l.qualified_at).length,
      disqualified: ld.filter((l) => l.disqualified_at).length,
      unnotified: ld.filter((l) => !l.notified).length,
      heard_with_channel_failure: ld.filter((l) => l.notified && l.notify_error).length,
    },
    /* One channel failed while the other landed. Not in `unnotified`, because
     * somebody was told; listed here so a green combined counter cannot hide
     * a dead email channel. Redacted: channel and status code only. */
    notify_exceptions: notifyExceptions(ld),
    sla_2_business_days: sla,
    /* The holiday HOLD from functions/api/lead.js, shown where the promise is read. */
    audit_coverage: { ...AUDIT_COVERAGE, holidays_skipped: [...AUDIT_HOLIDAYS] },
    not_instrumented: ["receipt", "affiliate", "maintenance"],
  };
}
