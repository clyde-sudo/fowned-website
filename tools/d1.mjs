/**
 * The one door from tools/ to the fowned-leads D1, through wrangler. By default
 * that is PRODUCTION (--remote). Setting FOWNED_D1_LOCAL_PERSIST=<dir> points
 * every tool at a throwaway local copy instead (wrangler --local --persist-to),
 * the one tools/preview-e2e.mjs builds, so a rehearsal never touches production.
 * Reads and writes both use --command, the form tools/notify-test.sh already
 * uses against this database. Nothing here runs in tests: each tool takes a { query,
 * exec } pair, and tests pass one backed by tests/helpers/fake-d1.mjs.
 */
import { execFileSync } from "node:child_process";

/** Local mode is pinned to the wrangler version its output was measured on. */
export const WRANGLER = "wrangler@4.40.2";

const exec = (where, args, pkg = "wrangler") =>
  execFileSync("npx", ["--yes", pkg, "d1", "execute", "fowned-leads", ...where, "--json", ...args], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024,
  });
const run = (args) => exec(["--remote"], args);

const results = (out) => {
  const t = out.slice(out.indexOf("["));
  return JSON.parse(t).flatMap((r) => r.results || []);
};

export const remote = {
  async query(sql) { return results(run(["--command", sql])); },
  async exec(sql) { return results(run(["--command", sql])); },
};

/** Local mode prints SQL NULL as the string "null" (measured 2026-12-13 with
 * wrangler 4.40.2: typeof() of the same column is 'null'; --remote prints a real
 * null). Left alone, every empty stamp reads as set. No column these tools read
 * holds the text "null", so it is turned back into null here, for local only. */
export const unquoteNulls = (rows) =>
  rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === "null" ? null : v])));

/** A local copy kept in `dir`, the same state `wrangler pages dev --persist-to dir` uses. */
export const local = (dir) => {
  if (!dir) throw new Error("local D1 needs a persist directory");
  const go = (args) => unquoteNulls(results(exec(["--local", "--persist-to", dir], args, WRANGLER)));
  return {
    async query(sql) { return go(["--command", sql]); },
    async exec(sql) { return go(["--command", sql]); },
    file(path) { return go(["--file", path]); },
  };
};

/** The database a tool run from the command line uses, named on stderr so a
 * run against production can never be mistaken for a rehearsal. */
export const chosen = (env = process.env, err = (s) => process.stderr.write(s + "\n")) => {
  /* A near-miss name would silently mean production. Refuse anything that looks
   * like an attempt at it: any FOWNED_* name, or any name with D1 and PERSIST or
   * LOCAL in it. Nothing else in this repo reads a FOWNED_* variable. */
  const stray = Object.keys(env).filter((k) => k !== "FOWNED_D1_LOCAL_PERSIST"
    && (/^FOWNED_/i.test(k) || (/D1/i.test(k) && /PERSIST|LOCAL/i.test(k))));
  if (stray.length) throw new Error(`unknown variable ${stray.join(", ")}; the only one is FOWNED_D1_LOCAL_PERSIST. Refusing, because an ignored name would mean PRODUCTION`);
  const dir = env.FOWNED_D1_LOCAL_PERSIST;
  /* Set but empty (an unset shell variable expanded) must never fall through to production. */
  if (dir !== undefined && !dir.trim()) throw new Error("FOWNED_D1_LOCAL_PERSIST is set but empty; refusing, because empty would mean PRODUCTION");
  err(dir ? `database: LOCAL copy in ${dir}` : "database: PRODUCTION fowned-leads (remote)");
  return dir ? local(dir) : remote;
};
