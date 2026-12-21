/**
 * The public checklist and the rubric the audit is graded with must say the
 * same thing. The guide used to carry its own copy of the list, and that copy
 * asked every business for an address.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "./helpers/build.mjs";
import { AUDIT_CHECKS, LOCATION_RULES } from "../src/audit-rubric.mjs";

const GUIDE = "guides/ai-visibility-audit-for-local-businesses/index.html";
const GEO_GUIDE = "guides/geo-for-local-businesses/index.html";
const SOURCES_GUIDE = "guides/what-sources-chatgpt-uses-to-recommend-local-businesses/index.html";
const visible = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
let html = "";
let geo = "";
let sources = "";
before(() => {
  const out = buildSite({ SITE_ORIGIN: "https://fowned.live" });
  html = readFileSync(join(out, GUIDE), "utf8");
  geo = readFileSync(join(out, GEO_GUIDE), "utf8");
  sources = readFileSync(join(out, SOURCES_GUIDE), "utf8");
});

test("the public checklist is the rubric: twelve checks, same words, same order", () => {
  assert.equal(AUDIT_CHECKS.length, 12);
  const text = visible(html);
  let at = 0;
  for (const [name, why] of AUDIT_CHECKS) {
    const i = text.indexOf(`${name} ${why}`, at);
    assert.ok(i >= at, `not on the page in order: ${name}`);
    at = i;
  }
  for (const { who, checks } of Object.values(LOCATION_RULES)) assert.ok(text.includes(`${who} ${checks}`), who);
});

test("the public checklist never makes an address a universal requirement", () => {
  assert.doesNotMatch(visible(html), /name, address and phone/i);
  assert.match(visible(html), /home address/i);
});

test("the GEO guide asks for the right location, in the copy and in its FAQ schema", () => {
  assert.doesNotMatch(geo, /name, address(,| and) phone/i);
  assert.match(visible(geo), /public address customers visit, or the area you/i);
  assert.match(visible(geo), /home address can stay private/i);
  const faq = [...geo.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((d) => d["@type"] === "FAQPage");
  assert.match(JSON.stringify(faq), /public address customers visit or the area the business travels to/);
});

test("the sources guide asks for the right location on your own website and on review platforms", () => {
  assert.doesNotMatch(sources, /name, address(,| and) phone|name and address match/i);
  assert.match(visible(sources), /public address customers visit, or the area you serve/i);
  assert.doesNotMatch(sources, /complete every field;/i, "a home-based contractor leaves the Google address field hidden");
  assert.match(visible(sources), /complete every field that applies to you/i);
});
