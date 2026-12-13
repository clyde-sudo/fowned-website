/**
 * The funnel report names two kinds of event: ones a page sends (counted) and
 * ones the server accepts that no page sends (reported UNMEASURED, never 0).
 * This keeps both lists true to the code: a page that starts sending one of
 * the never-sent events, or stops sending a counted one, fails here first.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SENT, NEVER_SENT } from "../src/lifecycle.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

const serverList = () => {
  const src = readFileSync(join(root, "functions/api/event.js"), "utf8");
  const block = src.slice(src.indexOf("const EVENTS = new Set(["), src.indexOf("]);", src.indexOf("const EVENTS")));
  return [...block.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
};

const files = (dir, ext) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p, ext) : p.endsWith(ext) ? [p] : [];
  });

/* Page code: the client scripts and the page sources. The report's own module
 * names every event and is not page code. */
const pageCode = () =>
  [...files(join(root, "js"), ".js"), ...files(join(root, "src"), ".mjs").filter((p) => !p.endsWith("lifecycle.mjs"))]
    .map((p) => ({ p, text: readFileSync(p, "utf8") }));

test("every event on the server list is either counted or reported as never sent", () => {
  const server = serverList();
  assert.ok(server.length >= 10, `parsed ${server.length} server events`);
  assert.deepEqual([...SENT, ...NEVER_SENT].sort(), [...server].sort());
  assert.equal(SENT.filter((e) => NEVER_SENT.includes(e)).length, 0);
});

test("no page sends an event the report calls never sent", () => {
  for (const ev of NEVER_SENT) {
    const hit = pageCode().find(({ text }) => text.includes(ev));
    assert.equal(hit, undefined, `${ev} appears in ${hit?.p}`);
  }
});

/* A send site, not a mention: track("ev" (also inst.track), data-ev="ev", or
 * data-ev="${cond ? "ev" : ...}". The GA4 name map in js/instrument.js quotes
 * event names too, so a bare quoted name would hide a page that stopped sending. */
const sendSite = (ev) =>
  new RegExp(`track\\(\\s*["']${ev}["']|data-ev=\\\\?["']${ev}["']|data-ev="\\$\\{[^}]*["']${ev}["']`);

test("every counted event has a send site in page code", () => {
  for (const ev of SENT) {
    const hit = pageCode().find(({ text }) => sendSite(ev).test(text));
    assert.ok(hit, `${ev} is counted but no page sends it`);
  }
});

test("the send-site match ignores the GA4 name map", () => {
  const map = readFileSync(join(root, "js/instrument.js"), "utf8");
  const start = map.indexOf("booking_click: \"booking_click\"");
  assert.ok(start > 0, "GA4 map not found in js/instrument.js");
  const line = map.slice(map.lastIndexOf("\n", start), map.indexOf("\n", start));
  assert.equal(sendSite("booking_click").test(line), false, line);
});

test("local D1 results turn wrangler's printed \"null\" back into null, and nothing else", async () => {
  const { unquoteNulls } = await import("../tools/d1.mjs");
  assert.deepEqual(unquoteNulls([{ a: "null", b: null, c: "NULL", d: 0, e: "2026-12-13T00:00:00Z" }]),
    [{ a: null, b: null, c: "NULL", d: 0, e: "2026-12-13T00:00:00Z" }]);
});

test("an empty FOWNED_D1_LOCAL_PERSIST is refused, never read as production", async () => {
  const { chosen, remote } = await import("../tools/d1.mjs");
  const quiet = () => {};
  assert.throws(() => chosen({ FOWNED_D1_LOCAL_PERSIST: "" }, quiet), /set but empty/);
  assert.throws(() => chosen({ FOWNED_D1_LOCAL_PERSIST: "  " }, quiet), /set but empty/);
  assert.equal(chosen({}, quiet), remote);
  assert.notEqual(chosen({ FOWNED_D1_LOCAL_PERSIST: "/tmp/x" }, quiet), remote);
});

test("the rehearsal refuses every file wrangler could load vars from", async () => {
  const { secretFiles } = await import("../tools/preview-e2e.mjs");
  assert.deepEqual(secretFiles([".env", ".env.local", ".env.production", ".dev.vars", ".dev.vars.staging", ".envrc", ".gitignore", "env.md", "dev.vars"]),
    [".env", ".env.local", ".env.production", ".dev.vars", ".dev.vars.staging"]);
});

test("a misspelled FOWNED_D1 variable is refused, never read as production", async () => {
  const { chosen } = await import("../tools/d1.mjs");
  assert.throws(() => chosen({ FOWNED_D1_LOCAL_PRESIST: "/tmp/x" }, () => {}), /unknown variable FOWNED_D1_LOCAL_PRESIST/);
  assert.throws(() => chosen({ fowned_d1_local_persist: "/tmp/x" }, () => {}), /unknown variable/);
});

test("command-line entry works from a path with a space", async () => {
  const { mkdtempSync, cpSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { spawnSync } = await import("node:child_process");
  const dir = mkdtempSync(join(tmpdir(), "fowned main check "));
  try {
    cpSync(join(root, "tools"), join(dir, "tools"), { recursive: true });
    cpSync(join(root, "src"), join(dir, "src"), { recursive: true });
    cpSync(join(root, "functions"), join(dir, "functions"), { recursive: true });
    /* Bad flags exit 2 with usage, before any database is touched. */
    const r = spawnSync(process.execPath, [join(dir, "tools", "funnel-report.mjs"), "--bogus"], { encoding: "utf8", env: { PATH: process.env.PATH, FOWNED_D1_LOCAL_PERSIST: join(dir, "d1") } });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stdout, /usage/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("isEntry: true for the started script through a space or a symlink, false (never a throw) otherwise", async () => {
  const { isEntry } = await import("../tools/is-entry.mjs");
  const { mkdtempSync, writeFileSync, symlinkSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { pathToFileURL } = await import("node:url");
  const dir = mkdtempSync(join(tmpdir(), "entry check "));
  try {
    const file = join(dir, "tool.mjs");
    writeFileSync(file, "");
    symlinkSync(dir, join(dir, "link"));
    const { realpathSync } = await import("node:fs");
    const url = pathToFileURL(realpathSync(file)).href;
    assert.equal(isEntry(url, file), true);
    assert.equal(isEntry(url, join(dir, "link", "tool.mjs")), true);
    assert.equal(isEntry(url, join(dir, "missing.mjs")), false);
    assert.equal(isEntry(url, undefined), false);
    assert.equal(isEntry(url, join(dir, "other.mjs")), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("near-miss database variable names are refused", async () => {
  const { chosen } = await import("../tools/d1.mjs");
  for (const k of ["FOWNED_LOCAL_PERSIST", "FOWNED_DB_LOCAL_PERSIST", "D1_LOCAL_PERSIST", "FOWNED_D1_PERSIST"]) {
    assert.throws(() => chosen({ [k]: "/tmp/x" }, () => {}), /unknown variable/, k);
  }
  assert.doesNotThrow(() => chosen({ PATH: "/bin", HOME: "/x", CLOUDFLARE_ACCOUNT_ID: "y" }, () => {}));
});
