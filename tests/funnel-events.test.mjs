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
import { SENT, NEVER_SENT } from "../src/lifecycle.mjs";

const root = new URL("..", import.meta.url).pathname;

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

test("every counted event is named in page code", () => {
  for (const ev of SENT) {
    const hit = pageCode().find(({ text }) => new RegExp(`["']${ev}["']`).test(text));
    assert.ok(hit, `${ev} is counted but no page names it`);
  }
});

test("local D1 results turn wrangler's printed \"null\" back into null, and nothing else", async () => {
  const { unquoteNulls } = await import("../tools/d1.mjs");
  assert.deepEqual(unquoteNulls([{ a: "null", b: null, c: "NULL", d: 0, e: "2026-12-13T00:00:00Z" }]),
    [{ a: null, b: null, c: "NULL", d: 0, e: "2026-12-13T00:00:00Z" }]);
});
