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

/* Exact key: case, spacing, possessives and punctuation do not make a new query. */
export const exact = (q) =>
  q.toLowerCase().replace(/['’]s\b/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/* Semantic key: one name per discipline (generative engine optimization,
 * answer engine optimization, ai seo, llm seo, chatgpt seo, ai search
 * optimization and aeo all read as geo), filler words dropped, plurals and
 * -ing/-ed endings folded, word order ignored. Two queries with the same key
 * ask the same thing and must have the same owner. */
const STOP = new Set("a an the for to my your our do does i how is in of on from which me you what with by and or can it are be".split(" "));
const ABBR = [
  [/\boptimisation\b/g, "optimization"], [/\bchat gpt\b/g, "chatgpt"], [/\bversus\b/g, "vs"],
  [/\bsearch engine optimization\b/g, "seo"],
  [/\b(generative|answer) engine optimization\b/g, "geo"], [/\bai search optimization\b/g, "geo"],
  [/\b(ai|llm|chatgpt) seo\b/g, "geo"], [/\baeo\b/g, "geo"],
  [/\bai search visibility\b/g, "ai visibility"],
];
export const stem = (w) => {
  if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
  else if (w.length > 4 && /(s|x|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  if (w.length > 3 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
};
export const semantic = (q) => {
  let s = exact(q);
  for (const [re, to] of ABBR) s = s.replace(re, to);
  let ws = s.split(" ").filter((w) => w && !STOP.has(w)).map(stem).filter(Boolean);
  /* "local X" and "X for local businesses" ask the same thing. */
  if (ws.includes("local")) ws = ws.filter((w) => w !== "business");
  return [...new Set(ws)].sort().join(" ");
};

/* The "Primary query" sentence of a page's header comment: from the phrase
 * (any case) to the first full stop outside quotes. Later sentences may name
 * queries a page hands to another page, so they are not claims. */
export const declared = (src) => {
  const c = (src.match(/\/\*([\s\S]*?)\*\//) || [])[1] || "";
  const s = c.search(/primary quer/i);
  if (s < 0) return null;
  const rest = c.slice(s);
  let inq = false, end = rest.length;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '"') inq = !inq;
    else if (rest[i] === "." && !inq && /\s/.test(rest[i + 1] || " ") && !/\b(e\.g|i\.e|etc|vs|cf|approx)$/i.test(rest.slice(0, i))) { end = i; break; }
  }
  const span = rest.slice(0, end);
  /* Claims are double-quoted; a single-quoted one would be invisible here. */
  if (/(^|[\s(:,])'[^'\n]+'/.test(span)) return ["<single-quoted claim: use double quotes>"];
  return [...span.matchAll(/"([^"]+)"/g)].map((m) => m[1].replace(/\s*\n\s*\*\s*/g, " "));
};

test("semantic key folds the cases it exists for", () => {
  assert.equal(semantic("geo for local business"), semantic("GEO for local businesses"));
  assert.equal(semantic("generative engine optimization for local business"), semantic("geo for local businesses"));
  assert.equal(semantic("tracking chatgpt"), semantic("chatgpt tracking"));
  assert.equal(semantic("does chatgpt give the same answers to everyone"), semantic("does chatgpt give the same answer to everyone"));
  assert.notEqual(semantic("geo agency"), semantic("how to choose a geo agency"));
  assert.equal(semantic("geo agencies"), semantic("geo agency"));
  assert.equal(semantic("tracking my business in chatgpt"), semantic("track my business in chatgpt"));
  assert.equal(semantic("local ai seo"), semantic("local aeo"));
  assert.equal(semantic("local seo versus geo"), semantic("local seo vs geo"));
  assert.equal(semantic("does chat gpt give everyone the same answer"), semantic("does chatgpt give the same answer to everyone"));
  assert.equal(semantic("chatgpt's sources"), semantic("chatgpt sources"));
  assert.notEqual(semantic("local seo"), semantic("local ai seo"));
  assert.equal(semantic("local geo audit"), semantic("geo audit for local business"));
  assert.equal(semantic("local aeo"), semantic("aeo for local businesses"));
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
      assert.ok(e.reason && e.reason.length > 20, `${e.q}: distinct_from needs a reason`);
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

test("each page's declared primary queries are registered to that page", () => {
  const byKey = new Map(reg.entries.map((e) => [exact(e.q), e]));
  /* A plural or reordered form of a registered query resolves through its
   * semantic group, which the test above holds to a single owner. */
  const bySem = new Map(reg.entries.filter((e) => !e.distinct_from).map((e) => [semantic(e.q), e]));
  const claims = new Map();
  const declaring = [];
  for (const t of pageSrc) {
    const qs = declared(t);
    if (!qs) continue;
    const path = t.match(/path: "([^"]+)"/)[1];
    declaring.push(path);
    assert.ok(qs.length > 0, `${path}: "Primary query" comment names no quoted query`);
    for (const q of qs) {
      const key = exact(q);
      assert.ok(!claims.has(key), `"${q}" is declared by both ${claims.get(key)} and ${path}`);
      claims.set(key, path);
      const e = byKey.get(key) || bySem.get(semantic(q));
      assert.ok(e, `${path} declares "${q}", which is not in the registry`);
      const house = e.status === "quarantine" ? e.interim_house : e.owner;
      if (house !== path) {
        assert.ok((e.stale_claims || []).includes(path), `${path} declares "${q}", registered to ${house}`);
      }
    }
  }
  /* A renamed, removed or newly added comment changes this list and fails here. */
  assert.deepEqual(declaring.sort(), [...reg.declaring_pages].sort());
});

test("a stale claim is still present, so the exception is removed once fixed", () => {
  for (const e of reg.entries.filter((x) => x.stale_claims)) {
    assert.ok(e.reason && e.reason.length > 20, `${e.q}: stale_claims needs a reason`);
    for (const path of e.stale_claims) {
      const src = pageSrc.find((t) => (t.match(/path: "([^"]+)"/) || [])[1] === path);
      const qs = (src && declared(src)) || [];
      assert.ok(qs.some((q) => exact(q) === exact(e.q)), `${path} no longer declares "${e.q}": drop stale_claims`);
    }
  }
});

test("every query in the committed Search Console pull is registered or ignored with a reason", () => {
  const raw = JSON.parse(readFileSync("seo/gsc-query-page-2026-11-13_2026-12-10.json", "utf8"));
  assert.equal(raw.rows.length, raw.row_count);
  const keys = new Set(reg.entries.flatMap((e) => [exact(e.q), semantic(e.q)]));
  const ignored = new Map(reg.ignored_queries.map((x) => [exact(x.q), x]));
  for (const x of reg.ignored_queries) assert.ok(x.reason && x.reason.length > 10, `${x.q}: reason`);
  for (const row of raw.rows) {
    const q = row.query;
    assert.ok(keys.has(exact(q)) || keys.has(semantic(q)) || ignored.has(exact(q)), `Search Console query "${q}" (${row.impressions} impressions) has no registry row`);
  }
});

test("every cluster carries the mandate's registry fields", () => {
  const F = ["audience", "funnel_stage", "serp_intent", "commercial_destination", "competitors", "evidence"];
  for (const e of reg.entries) assert.ok(reg.clusters[e.cluster], `${e.q}: cluster ${e.cluster} is not defined`);
  for (const [name, c] of Object.entries(reg.clusters)) {
    for (const f of F) assert.ok(typeof c[f] === "string" && c[f].length > 0, `${name}: ${f} missing`);
  }
});
