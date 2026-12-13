#!/usr/bin/env node
/**
 * Record one step in a lead's life: the free audit went out, or the lead was
 * qualified or disqualified. Dry run by default: it reads the lead, checks the
 * step against src/lifecycle.mjs and prints the SQL. Only --apply writes, and
 * it writes to the production D1, so only the person who did the step runs it.
 *
 *   node tools/lead-status.mjs 42 AUDIT_DELIVERED --by CHUDI [--note "sent pdf"] [--at 2026-12-14T18:00:00Z] [--apply]
 */
import { planTransition } from "../src/lifecycle.mjs";

export async function main(argv, d1, out = console.log) {
  const pos = argv.filter((a, i) => !a.startsWith("--") && !(argv[i - 1] || "").match(/^--(by|note|at)$/));
  const flag = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
  const [idArg, to] = pos;
  const id = Number(idArg);
  if (!Number.isInteger(id) || id < 1 || !to) { out("usage: lead-status.mjs <lead id> <AUDIT_DELIVERED|QUALIFIED|DISQUALIFIED> --by <CHUDI|CLYDE|PHOENIX> [--note text] [--at ISO] [--apply]"); return 2; }
  const at = flag("at") || new Date().toISOString();
  const rows = await d1.query(`SELECT id, status, message FROM leads WHERE id = ${id}`);
  const plan = planTransition(rows[0], to, { at, by: flag("by"), note: flag("note") ?? null });
  if (plan.error) { out(`REFUSED: ${plan.error}`); return 1; }
  if (!argv.includes("--apply")) { out(`DRY RUN (nothing written). Would run:\n${plan.sql}`); return 0; }
  await d1.exec(plan.sql);
  const after = await d1.query(`SELECT status FROM leads WHERE id = ${id}`);
  if (after[0]?.status !== to) { out(`NOT APPLIED: lead ${id} is ${after[0]?.status}; it changed since it was read, or the step was already recorded`); return 1; }
  out(`APPLIED: lead ${id} ${rows[0].status} -> ${to} at ${at}`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { remote } = await import("./d1.mjs");
  process.exit(await main(process.argv.slice(2), remote));
}
