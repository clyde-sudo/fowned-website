#!/usr/bin/env node
/**
 * Fowned release gate: decides whether a dated editorial slot may publish,
 * and writes the receipt after it does. Fowned has no publisher; deploys are
 * by hand through deploy.sh. This is the part of chudi.dev's engine that a
 * hand deploy still needs:
 *
 *   - release calendar   one row per slot: {site, week, date, page, job, ...}
 *                        (chudi-blog content/calendar.json scheduledPosts[])
 *   - exact revision     a slot publishes only the SHA its review passed
 *                        (chudi-blog review.sha / finishReceipts artifactHash)
 *   - post-release       every changed URL answers 200 and carries the marker
 *     receipt            the slot promised (chudi-blog post-deploy-verify.mjs)
 *   - attribution        the slot's CTAs go only to /audit/ or the page's own
 *                        bookingUrl, so the funnel names the page that sold
 *
 * Everything fails closed. A slot with no evidence, a held or protected page,
 * an unreleased checkpoint, a revision nobody reviewed, a second publication
 * in one week or a missing approval is NOT eligible, and the reason is named.
 * There is no force flag.
 *
 *   node tools/release-gate.mjs --calendar <slots.json> --sha <sha> --context <ctx.json> [--now ISO]
 *       Dry run. Prints each Fowned slot's verdict and, for an eligible one,
 *       the deploy sequence and the rollback. Deploys nothing, writes nothing.
 *       Exit 0 when a slot is eligible, 3 when none is, 2 on bad usage.
 */
import { isEntry } from "./is-entry.mjs";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { bookingUrl } from "../src/layout.mjs";

/** Pages no slot may change, and why. Page 27 carries the #30 snippet test
 *  until its d28 read (cp-fowned-phase3-requeue-20270114). */
export const PROTECTED = [
  { path: "/guides/how-to-track-leads-from-chatgpt/", reason: "#30 snippet test, frozen until the 2027-01-13 read" },
];

/** Work that is held by its own decision, not by this gate. */
export const HELD = [
  { ref: "#35", path: "/guides/do-reviews-affect-chatgpt-recommendations/", reason: "round 3 audit FAIL, HOLD to the Phase 3 gate" },
  { ref: "#24", path: "/guides/how-to-choose-an-ai-seo-agency-for-a-local-business/", reason: "draft under its own 12-13 decision" },
  { ref: "#28 read", path: "/guides/why-chatgpt-gives-different-answers/", reason: "same-answer d28 read 2027-01-10" },
];

/** Files a build changes for every release, which are not a page. */
const INCIDENTAL = new Set(["/sitemap.xml"]);

const isoWeek = (date) => {
  const d = new Date(date + "T12:00:00Z");
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
};

/**
 * One slot's verdict.
 *
 * ctx: {
 *   sha            the revision that would deploy
 *   registryOwners Set of built routes that own a registry job
 *   served         { changed: [paths], protectedHashes: {path: [before, after]} }
 *   ctas           { [path]: [href, ...] } primary CTA hrefs on each changed page
 *   released       Set of checkpoint ids recorded as released
 *   published      [{week, page}] what already published, from receipts
 *   now            ISO time
 * }
 */
export function admit(slot, ctx) {
  const reasons = [];
  const page = slot.page;

  if (!page || !page.startsWith("/") || !ctx.registryOwners.has(page)) {
    reasons.push(`WRONG_TARGET: ${page || "no page"} is not a built route that owns a registry job`);
  }
  const touched = [page, ...(slot.alsoChanges || [])];
  for (const p of PROTECTED) if (touched.includes(p.path)) reasons.push(`PROTECTED: ${p.path} (${p.reason})`);
  for (const h of HELD) if (touched.includes(h.path)) reasons.push(`HELD: ${h.ref} ${h.reason}`);
  if (!slot.date || !/^\d{4}-\d{2}-\d{2}$/.test(slot.date)) reasons.push("NO_DATE: a slot needs a YYYY-MM-DD date");

  for (const cp of slot.holdUntil || []) {
    if (!ctx.released.has(cp)) reasons.push(`SCHEDULER_HOLD: ${cp} not released`);
  }
  if (slot.date && ctx.now.slice(0, 10) < slot.date) reasons.push(`NOT_DUE: slot date ${slot.date}`);

  const ev = slot.evidence || [];
  if (!ev.length || ev.some((e) => !e || !e.source || !(Number(e.value) > 0))) {
    reasons.push("EVIDENCE_MISSING: every slot needs at least one sourced demand row with a value above 0");
  }

  if (!slot.review || slot.review.verdict !== "pass" || !slot.review.by) {
    reasons.push("UNREVIEWED: no independent pass on record");
  } else if (slot.review.sha !== ctx.sha) {
    reasons.push(`REVISION_MISMATCH: review passed ${slot.review.sha}, deploy would ship ${ctx.sha}`);
  }

  if (!slot.approval || slot.approval.operator !== true || slot.approval.partner !== true) {
    reasons.push("AWAITING_APPROVAL: operator and partner yes both required");
  }

  /* The served diff is evidence too: without it nothing says what this deploy
   * changes, so its absence refuses rather than passes. */
  const served = ctx.served;
  if (!served || !Array.isArray(served.changed)) reasons.push("UNMEASURED: no served diff (served.changed) for this SHA");
  const hashes = (served && served.protectedHashes) || {};
  for (const p of PROTECTED) {
    const [before, after] = hashes[p.path] || [];
    if (!before || !after) reasons.push(`UNMEASURED: no before/after served hash for protected ${p.path}`);
    else if (before !== after) reasons.push(`PROTECTED_CHANGED: ${p.path}`);
  }
  const allowed = new Set([page, ...(slot.alsoChanges || [])]);
  for (const p of (served && served.changed) || []) {
    if (!allowed.has(p) && !INCIDENTAL.has(p)) reasons.push(`UNPLANNED_CHANGE: ${p} changes in this deploy and no slot names it`);
  }

  if (!ctx.ctas) reasons.push("UNMEASURED: no CTA read (ctas) for the changed pages");
  for (const p of ((served && served.changed) || []).filter((x) => x.endsWith("/"))) {
    if (ctx.ctas && !Array.isArray(ctx.ctas[p])) reasons.push(`UNMEASURED: no CTA read for changed page ${p}`);
  }
  for (const [p, hrefs] of Object.entries(ctx.ctas || {})) {
    for (const h of hrefs) {
      if (h !== "/audit/" && h !== bookingUrl(p)) reasons.push(`BAD_CTA: ${p} sends to ${h}`);
    }
  }

  /* The limit counts the week the release actually goes out, not the week it
   * was planned for, so a late slot cannot share a week with the next one. */
  const week = isoWeek(ctx.now.slice(0, 10));
  const already = (ctx.published || []).filter((r) => r.week === week);
  if (already.some((r) => r.page === page)) reasons.push(`DUPLICATE: ${page} already published in week ${week}`);
  else if (already.length) reasons.push(`WEEK_FULL: week ${week} already published ${already[0].page}`);

  return { slot: slot.id, page, week, eligible: reasons.length === 0, reasons };
}

/** Every slot in one run, in date order. A slot that comes out eligible takes
 *  its week, so a second slot in the same run and week is WEEK_FULL. */
export function admitAll(slots, ctx) {
  const published = [...(ctx.published || [])];
  return [...slots].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((s) => {
    const v = admit(s, { ...ctx, published });
    if (v.eligible) published.push({ week: v.week, page: s.page });
    return v;
  });
}

/** The receipt after a deploy: each URL the slot changed must answer 200 and
 *  contain its marker. pass, broken (a check failed) or unverified (a check
 *  could not run). Mirrors chudi-blog post-deploy-verify exit classes. */
export async function receipt(slot, { sha, deploymentId, previousDeploymentId, origin = "https://fowned.live", get, protectedExpected = {} }) {
  const checks = [];
  for (const { path, marker } of slot.checks || []) {
    if (!marker) { checks.push({ url: origin + path, status: null, ok: null, error: "NO_MARKER: a 200 alone proves nothing shipped" }); continue; }
    try {
      const res = await get(origin + path);
      const body = res.status === 200 ? await res.text() : "";
      checks.push({ url: origin + path, status: res.status, ok: res.status === 200 && body.includes(marker) });
    } catch (err) {
      checks.push({ url: origin + path, status: null, ok: null, error: String(err).slice(0, 120) });
    }
  }
  /* The protected pages must serve the exact bytes the build said they would. */
  for (const p of PROTECTED) {
    const want = protectedExpected[p.path];
    if (!want) { checks.push({ url: origin + p.path, status: null, ok: null, error: "NO_EXPECTED_HASH" }); continue; }
    try {
      const res = await get(origin + p.path);
      const body = res.status === 200 ? await res.text() : "";
      const got = createHash("sha256").update(body).digest("hex");
      checks.push({ url: origin + p.path, status: res.status, ok: res.status === 200 && got === want, protected: true });
    } catch (err) {
      checks.push({ url: origin + p.path, status: null, ok: null, error: String(err).slice(0, 120) });
    }
  }
  const verdict = !checks.length || checks.some((c) => c.ok === null)
    ? "unverified"
    : checks.every((c) => c.ok) ? "pass" : "broken";
  return {
    v: 1, kind: "fowned-release", slot: slot.id, page: slot.page, pages: [slot.page, ...(slot.alsoChanges || [])],
    week: isoWeek(new Date().toISOString().slice(0, 10)),
    sha, deployment_id: deploymentId, verdict, checks,
    rollback: verdict === "pass" ? null : rollbackPlan(previousDeploymentId),
    at: new Date().toISOString(),
  };
}

/** Rollback is re-pointing production at the deployment that was live before.
 *  Without that id there is no safe rollback, and the deploy must not start. */
export function rollbackPlan(previousDeploymentId) {
  if (!previousDeploymentId) return { ok: false, reason: "NO_PREVIOUS_DEPLOYMENT: record it before deploying" };
  return {
    ok: true,
    to: previousDeploymentId,
    how: `Cloudflare dashboard > Pages > fowned > Deployments > ${previousDeploymentId} > Rollback to this deployment` +
      ` (API: POST /accounts/{account}/pages/projects/fowned/deployments/${previousDeploymentId}/rollback)`,
  };
}

/** A published receipt counts toward its week only when it passed. A broken
 *  release that was rolled back frees the week for the repaired one. */
export const publishedFrom = (receipts) =>
  receipts.filter((r) => r.verdict === "pass" && !r.rolled_back).map((r) => ({ week: r.week, page: r.page }));

export function deploySequence(sha, previousDeploymentId) {
  return [
    `1. Record the live deployment id (expected ${previousDeploymentId || "UNKNOWN: stop"}).`,
    `2. Merge the reviewed branch to clyde-sudo/fowned-website main so main == ${sha} (partner yes).`,
    "3. From a clean checkout of main equal to upstream/main: ./deploy.sh (it refuses anything else).",
    "4. Run the receipt: every slot URL answers 200 with its marker, page 27 hash unchanged.",
    `5. Receipt broken or unverified: roll back to ${previousDeploymentId || "UNKNOWN"} and record rolled_back on the receipt.`,
  ];
}

export function main(argv = process.argv.slice(2)) {
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const file = arg("--calendar");
  const sha = arg("--sha");
  if (!file || !sha) {
    console.error("usage: release-gate.mjs --calendar <slots.json> --sha <sha> [--context ctx.json] [--now ISO]");
    return 2;
  }
  const slots = JSON.parse(readFileSync(file, "utf8")).filter((r) => r.site === "fowned.live" && r.gate === "release-gate/v1");
  if (!arg("--context")) {
    console.error("REFUSED: --context <ctx.json> is required (served diff, protected hashes, CTA read); without it nothing is measured");
    return 2;
  }
  const c = JSON.parse(readFileSync(arg("--context"), "utf8"));
  const registry = JSON.parse(readFileSync("seo/query-registry.json", "utf8"));
  const ctx = {
    sha,
    now: arg("--now") || new Date().toISOString(),
    registryOwners: new Set(registry.entries.map((e) => e.owner).filter((o) => o.startsWith("/"))),
    released: new Set(c.released || []),
    published: c.published || [],
    served: c.served,
    ctas: c.ctas,
  };
  console.log(`DRY RUN release gate  sha=${sha}  now=${ctx.now}  slots=${slots.length}`);
  const verdicts = admitAll(slots, ctx);
  for (const v of verdicts) {
    const s = slots.find((x) => x.id === v.slot);
    console.log(`${v.eligible ? "ELIGIBLE" : "NOT ELIGIBLE"}  ${s.date}  ${s.page}`);
    for (const r of v.reasons) console.log(`    - ${r}`);
    if (v.eligible) for (const l of deploySequence(sha, c.previousDeploymentId)) console.log("    " + l);
  }
  console.log("Nothing was deployed, merged, pushed or written.");
  return verdicts.some((v) => v.eligible) ? 0 : 3; // 3: nothing eligible, like chudi-blog's empty queue
}

if (isEntry(import.meta.url)) process.exitCode = main();
