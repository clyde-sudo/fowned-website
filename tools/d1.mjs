/**
 * The one door from tools/ to the production fowned-leads D1, through wrangler.
 * Reads and writes both use --command, the form tools/notify-test.sh already
 * uses against this database. Nothing here runs in tests: each tool takes a { query,
 * exec } pair, and tests pass one backed by tests/helpers/fake-d1.mjs.
 */
import { execFileSync } from "node:child_process";

const run = (args) =>
  execFileSync("npx", ["--yes", "wrangler", "d1", "execute", "fowned-leads", "--remote", "--json", ...args], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024,
  });

const results = (out) => {
  const t = out.slice(out.indexOf("["));
  return JSON.parse(t).flatMap((r) => r.results || []);
};

export const remote = {
  async query(sql) { return results(run(["--command", sql])); },
  async exec(sql) { return results(run(["--command", sql])); },
};
