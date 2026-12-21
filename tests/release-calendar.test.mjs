/**
 * FASE fixtures for the release gate: scheduler hold, rollback, duplicate,
 * wrong target, missing evidence, exact revision, one publication a week.
 * Every fixture is a slot that must NOT publish, except the one control that
 * proves an eligible slot is possible at all.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { admit, admitAll, receipt, rollbackPlan, publishedFrom, PROTECTED } from "../tools/release-gate.mjs";
import { createHash } from "node:crypto";
import { bookingUrl } from "../src/layout.mjs";

const registry = JSON.parse(readFileSync("seo/query-registry.json", "utf8"));
const owners = new Set(registry.entries.map((e) => e.owner).filter((o) => o.startsWith("/")));
const P27 = PROTECTED[0].path;

const SHA = "94c0631";
const good = () => ({
  id: "fowned-2026-w52-services",
  site: "fowned.live",
  gate: "release-gate/v1",
  date: "2026-12-22",
  page: "/services/",
  alsoChanges: ["/audit/", "/"],
  evidence: [{ source: "openseo get_keyword_metrics 2026-12-20: ai seo agency", value: 1600 }],
  review: { by: "reviewer", sha: SHA, verdict: "pass" },
  approval: { operator: true, partner: true },
  checks: [{ path: "/services/", marker: "Why a competitor gets named" }],
});
const ctx = (over = {}) => ({
  sha: SHA,
  now: "2026-12-22T17:00:00Z",
  registryOwners: owners,
  released: new Set(),
  published: [],
  served: { changed: ["/services/", "/audit/", "/", "/sitemap.xml"], protectedHashes: { [P27]: ["a", "a"] } },
  ctas: { "/services/": ["/audit/", bookingUrl("/services/")], "/audit/": ["/audit/", bookingUrl("/audit/")], "/": ["/audit/", bookingUrl("/")] },
  ...over,
});

test("control: a reviewed, approved, evidenced slot on its date is eligible", () => {
  const v = admit(good(), ctx());
  assert.deepEqual(v.reasons, []);
  assert.equal(v.eligible, true);
});

test("scheduler hold: an unreleased checkpoint holds the slot, a released one frees it", () => {
  const s = { ...good(), holdUntil: ["cp-fowned-phase3-requeue-20270114"] };
  assert.match(admit(s, ctx()).reasons.join(), /SCHEDULER_HOLD: cp-fowned-phase3-requeue-20270114/);
  assert.equal(admit(s, ctx({ released: new Set(["cp-fowned-phase3-requeue-20270114"]) })).eligible, true);
});

test("scheduler hold: a held page and the protected page 27 never publish, approval or not", () => {
  const held = admit({ ...good(), page: "/guides/why-chatgpt-gives-different-answers/" }, ctx());
  assert.match(held.reasons.join(), /HELD: #28 read/);
  const p27 = admit({ ...good(), page: P27 }, ctx());
  assert.match(p27.reasons.join(), /PROTECTED/);
});

test("scheduler hold: a slot before its date is not due", () => {
  assert.match(admit(good(), ctx({ now: "2026-12-21T23:00:00Z" })).reasons.join(), /NOT_DUE/);
});

test("protected output: a deploy that changes page 27 by one byte is refused", () => {
  const v = admit(good(), ctx({ served: { changed: ["/services/"], protectedHashes: { [P27]: ["a", "b"] } } }));
  assert.match(v.reasons.join(), /PROTECTED_CHANGED/);
  const u = admit(good(), ctx({ served: { changed: ["/services/"], protectedHashes: { [P27]: ["a", null] } } }));
  assert.match(u.reasons.join(), /UNMEASURED/);
});

test("protected output: a page that changes without a slot naming it is refused", () => {
  const v = admit(good(), ctx({ served: { changed: ["/services/", "/geo/"], protectedHashes: { [P27]: ["a", "a"] } } }));
  assert.match(v.reasons.join(), /UNPLANNED_CHANGE: \/geo\//);
});

test("missing or broken evidence fails closed", () => {
  for (const evidence of [undefined, [], [{ source: "", value: 9 }], [{ source: "gsc", value: 0 }], [null]]) {
    assert.match(admit({ ...good(), evidence }, ctx()).reasons.join(), /EVIDENCE_MISSING/);
  }
});

test("exact revision: a review of another SHA does not cover this deploy", () => {
  assert.match(admit(good(), ctx({ sha: "deadbee" })).reasons.join(), /REVISION_MISMATCH/);
  assert.match(admit({ ...good(), review: undefined }, ctx()).reasons.join(), /UNREVIEWED/);
});

test("approval: no partner yes, no publication", () => {
  const v = admit({ ...good(), approval: { operator: true } }, ctx());
  assert.match(v.reasons.join(), /AWAITING_APPROVAL/);
});

test("wrong target: a page outside the registry and a CTA to anywhere but /audit/ or its own booking link", () => {
  assert.match(admit({ ...good(), page: "/pricing/" }, ctx()).reasons.join(), /WRONG_TARGET/);
  const bad = ctx({ ctas: { "/services/": ["https://calendly.com/someone-else/15min"] } });
  assert.match(admit(good(), bad).reasons.join(), /BAD_CTA/);
  const otherPage = ctx({ ctas: { "/services/": [bookingUrl("/audit/")] } });
  assert.match(admit(good(), otherPage).reasons.join(), /BAD_CTA/, "a booking link that names another page breaks attribution");
});

test("one publication a week, and the same slot twice is a duplicate", () => {
  const full = ctx({ published: [{ week: "2026-12-21", page: "/geo/" }] });
  assert.match(admit(good(), full).reasons.join(), /WEEK_FULL/);
  const dup = ctx({ published: [{ week: "2026-12-21", page: "/services/" }] });
  assert.match(admit(good(), dup).reasons.join(), /DUPLICATE/);
});

const P27_BODY = "<html>page 27 exactly</html>";
const P27_SHA = createHash("sha256").update(P27_BODY).digest("hex");
const fakeGet = (map) => async (url) => {
  if (!(url in map)) throw new Error("ECONNRESET");
  const [status, body] = map[url];
  return { status, text: async () => body };
};

test("receipt: pass only when every URL answers 200 with its marker", async () => {
  const r = await receipt(good(), {
    sha: SHA, deploymentId: "new1", previousDeploymentId: "defa2324",
    protectedExpected: { [P27]: P27_SHA },
    get: fakeGet({ "https://fowned.live/services/": [200, "<h2>Why a competitor gets named and your phone stays quiet.</h2>"], ["https://fowned.live" + P27]: [200, P27_BODY] }),
  });
  assert.equal(r.verdict, "pass");
  assert.equal(r.rollback, null);
});

test("rollback: a broken or unverified receipt names the deployment to return to", async () => {
  const broken = await receipt(good(), {
    sha: SHA, deploymentId: "new1", previousDeploymentId: "defa2324",
    protectedExpected: { [P27]: P27_SHA },
    get: fakeGet({ "https://fowned.live/services/": [200, "old page without the section"], ["https://fowned.live" + P27]: [200, P27_BODY] }),
  });
  assert.equal(broken.verdict, "broken");
  assert.equal(broken.rollback.to, "defa2324");
  const unverified = await receipt(good(), { sha: SHA, deploymentId: "new1", previousDeploymentId: "defa2324", get: fakeGet({}) });
  assert.equal(unverified.verdict, "unverified");
  assert.equal(unverified.rollback.ok, true);
});

test("rollback: no recorded previous deployment means no safe rollback", () => {
  assert.equal(rollbackPlan(null).ok, false);
});

test("rollback: a rolled-back release frees its week for the repaired one", () => {
  const receipts = [{ verdict: "pass", week: "2026-12-21", page: "/services/", rolled_back: true }];
  assert.equal(admit(good(), ctx({ published: publishedFrom(receipts) })).eligible, true);
  assert.equal(admit(good(), ctx({ published: publishedFrom([{ ...receipts[0], rolled_back: false }]) })).eligible, false);
});

test("missing evidence fails closed: no served diff, no CTA read, or a protected hash for another page only", () => {
  assert.match(admit(good(), ctx({ served: undefined })).reasons.join(), /UNMEASURED: no served diff/);
  assert.match(admit(good(), ctx({ ctas: undefined })).reasons.join(), /UNMEASURED: no CTA read/);
  assert.match(admit(good(), ctx({ ctas: { "/services/": ["/audit/"] } })).reasons.join(), /UNMEASURED: no CTA read for changed page \/audit\//);
  const other = ctx({ served: { changed: ["/services/"], protectedHashes: { "/geo/": ["a", "a"] } } });
  assert.match(admit(good(), other).reasons.join(), /UNMEASURED: no before\/after served hash for protected/);
});

test("scheduler hold: a protected or held page listed as an extra change is refused", () => {
  assert.match(admit({ ...good(), alsoChanges: ["/audit/", P27] }, ctx()).reasons.join(), /PROTECTED/);
  assert.match(admit({ ...good(), alsoChanges: ["/guides/do-reviews-affect-chatgpt-recommendations/"] }, ctx()).reasons.join(), /HELD: #35/);
});

test("one publication a week counts the real publish week: a late slot cannot share a week with the next", () => {
  const late = ctx({ now: "2026-12-30T17:00:00Z", published: [{ week: "2026-12-28", page: "/services/" }] });
  const next = { ...good(), id: "next", page: "/geo/", alsoChanges: [], date: "2026-12-29" };
  const v = admit(next, { ...late, served: { changed: ["/geo/"], protectedHashes: { [P27]: ["a", "a"] } }, ctas: { "/geo/": ["/audit/"] } });
  assert.match(v.reasons.join(), /WEEK_FULL: week 2026-12-28/);
});

test("one publication a week across one run: the second eligible slot in the same week is WEEK_FULL", () => {
  const a = good();
  const b = { ...good(), id: "b", date: "2026-12-22" };
  const [va, vb] = admitAll([a, b], ctx());
  assert.equal(va.eligible, true);
  assert.match(vb.reasons.join(), /WEEK_FULL|DUPLICATE/);
});

test("a slot with no date names the reason instead of crashing", () => {
  const v = admit({ ...good(), date: undefined }, ctx());
  assert.match(v.reasons.join(), /NO_DATE/);
});

test("receipt: an empty marker or a changed page 27 never reads as pass", async () => {
  const noMarker = await receipt({ ...good(), checks: [{ path: "/services/", marker: "" }] }, {
    sha: SHA, deploymentId: "n", previousDeploymentId: "defa2324", protectedExpected: { [P27]: P27_SHA },
    get: fakeGet({ "https://fowned.live/services/": [200, "anything"], ["https://fowned.live" + P27]: [200, P27_BODY] }),
  });
  assert.equal(noMarker.verdict, "unverified");
  const p27changed = await receipt(good(), {
    sha: SHA, deploymentId: "n", previousDeploymentId: "defa2324", protectedExpected: { [P27]: P27_SHA },
    get: fakeGet({ "https://fowned.live/services/": [200, "Why a competitor gets named"], ["https://fowned.live" + P27]: [200, P27_BODY + " "] }),
  });
  assert.equal(p27changed.verdict, "broken");
  assert.equal(p27changed.rollback.to, "defa2324");
});
