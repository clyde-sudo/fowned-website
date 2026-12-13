/**
 * Query ownership registry (seo/query-registry.json), mandate 2026-12-11 s2:
 * one primary owner per searcher job, exact and semantic comparison, ambiguity
 * quarantine, documented exceptions. The registry is the source of truth; the
 * page source comments ("Primary query: ...") must agree with it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const reg = JSON.parse(readFileSync("seo/query-registry.json", "utf8"));
const OTHER = new Set(["citability.dev", "chudi.dev"]);
const STATUS = new Set(["owned", "gap", "quarantine", "other-property"]);

const pageFiles = readdirSync("src/pages").filter((f) => f.endsWith(".mjs"));
const pageSrc = pageFiles.map((f) => readFileSync(`src/pages/${f}`, "utf8"));
const paths = new Set(pageSrc.map((t) => (t.match(/path: "([^"]+)"/) || [])[1]).filter(Boolean));

/* Exact key: case, spacing and punctuation do not make a new query. */
export const exact = (q) =>
  q.toLowerCase().replace(/\s*\*\s*/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/* Semantic key: abbreviations expanded the same way, filler words dropped,
 * plurals folded, word order ignored. Two queries with the same key ask the
 * same thing and must have the same owner. */
const STOP = new Set("a an the for to my your our do does i how is in of on from which me you what with by and or can it are be".split(" "));
const ABBR = [[/\bgenerative engine optimization\b/g, "geo"], [/\banswer engine optimization\b/g, "aeo"], [/\bchat gpt\b/g, "chatgpt"]];
const stem = (w) => (w.endsWith("ss") ? w : /(s|x|ch|sh)es$/.test(w) && w.length > 4 ? w.slice(0, -2) : w.endsWith("s") ? w.slice(0, -1) : w);
export const semantic = (q) => {
  let s = exact(q);
  for (const [re, to] of ABBR) s = s.replace(re, to);
  return [...new Set(s.split(" ").filter((w) => w && !STOP.has(w)).map(stem))].sort().join(" ");
};

test("semantic key folds the cases it exists for", () => {
  assert.equal(semantic("geo for local business"), semantic("GEO for local businesses"));
  assert.equal(semantic("generative engine optimization for local business"), semantic("geo for local businesses"));
  assert.equal(semantic("tracking chatgpt"), semantic("chatgpt tracking"));
  assert.equal(semantic("does chatgpt give the same answers to everyone"), semantic("does chatgpt give the same answer to everyone"));
  assert.notEqual(semantic("geo agency"), semantic("how to choose a geo agency"));
});

test("every entry is well formed", () => {
  assert.ok(reg.entries.length >= 50, `only ${reg.entries.length} entries`);
  for (const e of reg.entries) {
    assert.ok(e.q && e.owner && e.cluster && e.source, `incomplete: ${JSON.stringify(e)}`);
    assert.ok(STATUS.has(e.status), `${e.q}: status ${e.status}`);
  }
});

test("no query appears twice (exact)", () => {
  const seen = new Map();
  for (const e of reg.entries) {
    const k = exact(e.q);
    assert.ok(!seen.has(k), `"${e.q}" duplicates "${seen.get(k)}"`);
    seen.set(k, e.q);
  }
});

test("semantic duplicates share one owner (or carry a documented distinct_from)", () => {
  const groups = new Map();
  for (const e of reg.entries) {
    const k = semantic(e.q);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  for (const [k, es] of groups) {
    const owners = new Set(es.filter((e) => !e.distinct_from).map((e) => e.owner));
    assert.ok(owners.size <= 1, `semantic group [${k}] has owners ${[...owners].join(", ")}: ${es.map((e) => e.q).join(" | ")}`);
    for (const e of es.filter((x) => x.distinct_from)) {
      assert.ok(e.reason, `${e.q}: distinct_from needs a reason`);
      assert.ok(es.some((x) => exact(x.q) === exact(e.distinct_from)), `${e.q}: distinct_from "${e.distinct_from}" is not in its group`);
    }
  }
});

test("owned rows point at a page this site builds", () => {
  for (const e of reg.entries.filter((x) => x.status === "owned")) {
    assert.ok(paths.has(e.owner), `${e.q}: owner ${e.owner} is not a built route`);
  }
});

test("GAP and quarantine rows say why and when to look again", () => {
  for (const e of reg.entries.filter((x) => x.status === "gap" || x.status === "quarantine")) {
    assert.equal(e.owner, e.status === "gap" ? "GAP" : "quarantine", `${e.q}: owner must match status`);
    assert.ok(e.reason && e.reason.length > 20, `${e.q}: reason missing`);
    assert.match(e.review_by || "", /^\d{4}-\d{2}-\d{2}$/, `${e.q}: review_by missing`);
  }
  for (const e of reg.entries.filter((x) => x.status === "quarantine")) {
    assert.ok(paths.has(e.interim_house), `${e.q}: interim_house ${e.interim_house} is not a built route`);
  }
});

test("other-property rows route to a sister property, never to a Fowned path", () => {
  for (const e of reg.entries.filter((x) => x.status === "other-property")) {
    assert.ok(OTHER.has(e.owner), `${e.q}: owner ${e.owner}`);
    assert.ok(e.reason, `${e.q}: reason missing`);
  }
});

test("each page's declared primary query is registered to that page", () => {
  const byKey = new Map(reg.entries.map((e) => [exact(e.q), e]));
  const claims = new Map();
  for (const t of pageSrc) {
    const m = t.match(/Primary quer(?:y|ies)[^"]*"([^"]+)"/);
    if (!m) continue;
    const path = t.match(/path: "([^"]+)"/)[1];
    const key = exact(m[1]);
    assert.ok(!claims.has(key), `"${m[1]}" is declared by both ${claims.get(key)} and ${path}`);
    claims.set(key, path);
    const e = byKey.get(key);
    assert.ok(e, `${path} declares "${m[1]}", which is not in the registry`);
    const house = e.status === "quarantine" ? e.interim_house : e.owner;
    assert.equal(house, path, `${path} declares "${m[1]}", registered to ${house}`);
  }
  assert.ok(claims.size >= 8, `only ${claims.size} pages declare a primary query`);
});
