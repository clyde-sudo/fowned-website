#!/usr/bin/env node
/**
 * Record one step in a lead's life: the free audit went out, or the lead was
 * qualified or disqualified. Dry run by default: it reads the lead, checks the
 * step against src/lifecycle.mjs and prints the SQL. Only --apply writes, and
 * it writes to the production D1, so only the person who did the step runs it.
 * With FOWNED_D1_LOCAL_PERSIST=<dir> it uses that local copy instead (see
 * tools/d1.mjs); the database in use is named on stderr either way.
 *
 *   node tools/lead-status.mjs 42 AUDIT_DELIVERED --by CHUDI [--note "sent pdf"] [--at 2026-12-14T18:00:00Z] [--apply]
 *
 * If a run is cut off, run the same command again with the same --at: it
 * writes only what is missing.
 */
import { pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";
import { planTransition, STAMP, AUDIT_REQUEST_SQL } from "../src/lifecycle.mjs";

const USAGE = "usage: lead-status.mjs <lead id> <AUDIT_DELIVERED|QUALIFIED|DISQUALIFIED> --by <CHUDI|CLYDE|PHOENIX> [--note text] [--at ISO] [--apply]";
const VALUED = new Set(["--by", "--note", "--at"]);

/** Strict flags: a value may not be missing or look like another flag, so a
 * forgotten note can never swallow --apply. */
export function parse(argv) {
  const pos = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (VALUED.has(a)) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) return { error: `${a} needs a value` };
      flags[a.slice(2)] = v; i++;
    } else if (a === "--apply") flags.apply = true;
    else if (a.startsWith("--")) return { error: `unknown flag ${a}` };
    else pos.push(a);
  }
  return { pos, flags };
}

export async function main(argv, d1, out = console.log, now = new Date().toISOString()) {
  const p = parse(argv);
  if (p.error) { out(`${p.error}\n${USAGE}`); return 2; }
  const [idArg, to] = p.pos;
  const id = Number(idArg);
  if (p.pos.length !== 2 || !Number.isInteger(id) || id < 1) { out(USAGE); return 2; }
  const at = p.flags.at || now;
  const read = () => d1.query(`SELECT id, status, timestamp, audit_delivered_at, qualified_at, disqualified_at, ${AUDIT_REQUEST_SQL} FROM leads WHERE id = ${id}`);
  const [lead] = await read();
  const plan = planTransition(lead, to, { at, by: p.flags.by, note: p.flags.note ?? null, now });
  if (plan.error) { out(`REFUSED: ${plan.error}`); return 1; }
  if (!p.flags.apply) { out(`DRY RUN (nothing written). Would run:\n${plan.sql}`); return 0; }
  const logRow = () => d1.query(`SELECT by, at FROM lead_transitions WHERE lead_id = ${id} AND to_status = '${to}'`);
  const before = await logRow();
  await d1.exec(plan.sql);
  const [after] = await read();
  const log = await logRow();
  /* Landed means this run's time is the step's stamp and is in the log. The
   * lead's current status does not matter: it may already have moved on. */
  if (after?.[STAMP[to]] !== at || log[0]?.at !== at) {
    out(`NOT APPLIED: lead ${id} is ${after?.status} with ${STAMP[to]} ${after?.[STAMP[to]] ?? "unset"}; someone else recorded it, or it changed since it was read`);
    return 1;
  }
  if (plan.repair) {
    out(before.length ? `ALREADY RECORDED: lead ${id} ${to} at ${at}, logged by ${log[0].by}; nothing written` : `REPAIRED: lead ${id} ${to} at ${at} now has its log row`);
    return 0;
  }
  out(`APPLIED: lead ${id} ${lead.status} -> ${to} at ${at}`);
  return 0;
}

/* Resolved paths: a space (%20) or a symlink such as macOS /tmp must not
 * make the entry check false and exit 0 with nothing run. */
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const { chosen } = await import("./d1.mjs");
  process.exit(await main(process.argv.slice(2), chosen()));
}
