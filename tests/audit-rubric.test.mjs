/**
 * The rubric a person grades the free audit with. Every business here is
 * fictional. The case that matters most: a contractor who works from home and
 * leaves the home address off the website has nothing to fix.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AUDIT_CHECKS, LOCATION_RULES, PASS, FAIL, UNMEASURED, locationCheck, resultLines } from "../src/audit-rubric.mjs";

/* Travels to every job from home. No public location, address withheld. */
const HOME_BASED = {
  business: "Example HVAC Co. (fictional), example-hvac.example",
  type: "service-area",
  typeEvidence: "Home page: we come to you, no walk-ins",
  seen: { name: "readable", address: "missing", serviceArea: "readable", contact: "works" },
};
/* Customers visit a staffed showroom and the crew also travels. */
const HYBRID = {
  business: "Example Flooring Co. (fictional), example-flooring.example",
  type: "hybrid",
  typeEvidence: "Contact page: visit our showroom, open Monday to Friday; we also measure at your home",
  seen: { name: "readable", address: "missing", serviceArea: "readable", contact: "works" },
};
const STAFFED = { ...HYBRID, type: "staffed", typeEvidence: "Contact page: visit our showroom, open Monday to Friday" };

const part = (r, name) => r.parts.find((p) => p.part === name);
const repairs = (r) => r.parts.map((p) => p.repair).filter(Boolean);
const withSeen = (o, seen) => ({ ...o, seen: { ...o.seen, ...seen } });

test("home-based contractor: a withheld home address is a pass with nothing to repair", () => {
  const r = locationCheck(HOME_BASED);
  assert.equal(r.verdict, PASS);
  assert.deepEqual(repairs(r), []);
  assert.deepEqual(r.parts.map((p) => p.part), ["name", "serviceArea", "contact"]);
});

test("home-based contractor: no state of the address changes the verdict or adds a repair", () => {
  for (const address of ["missing", "unreadable", "conflicting", "readable", "not-measured"]) {
    const r = locationCheck(withSeen(HOME_BASED, { address }));
    assert.equal(r.verdict, PASS, address);
    assert.doesNotMatch(repairs(r).join(" ") + resultLines(r).join(" "), /(add|put|publish|show)[^.]*\baddress\b/i, address);
  }
});

test("home-based contractor: name, service area and contact path are still checked, each with its own repair", () => {
  for (const [key, bad] of [["name", "missing"], ["serviceArea", "missing"], ["serviceArea", "conflicting"], ["contact", "broken"], ["contact", "missing"]]) {
    const r = locationCheck(withSeen(HOME_BASED, { [key]: bad }));
    assert.equal(r.verdict, FAIL, `${key} ${bad}`);
    assert.equal(part(r, key)?.verdict, FAIL, `${key} ${bad}`);
    assert.equal(repairs(r).length, 1, `${key} ${bad}`);
    assert.doesNotMatch(repairs(r)[0], /address/i, `${key} ${bad}`);
  }
});

test("staffed and hybrid businesses: the public address customers visit is checked", () => {
  for (const o of [STAFFED, HYBRID]) {
    const missing = locationCheck(o);
    assert.equal(missing.verdict, FAIL, o.type);
    assert.equal(part(missing, "address").verdict, FAIL, o.type);
    assert.match(part(missing, "address").repair, /customers visit/, o.type);
    assert.equal(locationCheck(withSeen(o, { address: "readable" })).verdict, PASS, o.type);
    assert.equal(part(locationCheck(withSeen(o, { address: "unreadable" })), "address").verdict, FAIL, o.type);
  }
  assert.equal(part(locationCheck(withSeen(HYBRID, { serviceArea: "missing" })), "serviceArea").verdict, FAIL);
  assert.equal(part(locationCheck(withSeen(STAFFED, { serviceArea: "missing" })), "serviceArea"), undefined);
});

test("business type not verified: the address check could not be measured, never a fail", () => {
  const cases = [
    { ...HOME_BASED, type: "unknown", typeEvidence: "" },
    { ...HOME_BASED, type: undefined, typeEvidence: undefined },
    { ...STAFFED, typeEvidence: "" },
    { ...HYBRID, typeEvidence: "   " },
  ];
  for (const o of cases) {
    for (const address of ["missing", "unreadable", "readable"]) {
      const r = locationCheck(withSeen(o, { address }));
      assert.equal(r.type, "unknown");
      assert.equal(part(r, "address").verdict, UNMEASURED);
      assert.equal(part(r, "address").repair, null);
      assert.equal(r.verdict, UNMEASURED);
    }
    assert.equal(part(locationCheck(withSeen(o, { contact: "broken" })), "contact").verdict, FAIL);
  }
});

test("a page nobody could read is could not measure, and a typo is an error", () => {
  for (const o of [HOME_BASED, STAFFED, HYBRID]) {
    const r = locationCheck({ ...o, seen: {} });
    assert.equal(r.verdict, UNMEASURED);
    assert.deepEqual(repairs(r), []);
  }
  assert.throws(() => locationCheck({ ...HOME_BASED, type: "home-based" }), /type/);
  assert.throws(() => locationCheck(withSeen(HOME_BASED, { contact: "wroks" })), /contact/);
  assert.throws(() => locationCheck(withSeen(STAFFED, { adress: "missing" })), /adress/);
});

test("the grader's sheet carries every check and both worked samples exactly as the rubric grades them", () => {
  const doc = readFileSync("docs/audit-rubric.md", "utf8");
  for (const [name] of AUDIT_CHECKS) assert.ok(doc.includes(name), name);
  for (const { who, checks } of Object.values(LOCATION_RULES)) assert.ok(doc.includes(who) && doc.includes(checks), who);
  const unknown = { ...HOME_BASED, type: "unknown", typeEvidence: "" };
  for (const o of [HOME_BASED, HYBRID, unknown]) {
    assert.ok(doc.includes(o.business), o.business);
    assert.ok(doc.includes(resultLines(locationCheck(o)).join("\n")), `${o.type} sample drifted`);
  }
});
