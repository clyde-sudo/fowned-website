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
 *   node tools/release-gate.mjs --calendar <slots.json> --sha <sha> [--now ISO]
 *       Dry run. Prints each Fowned slot's verdict and, for an eligible one,
 *       the deploy sequence and the rollback. Deploys nothing, writes nothing.
 */
import { isEntry } from "./is-entry.mjs";
import { readFileSync } from "node:fs";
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
  for (const p of PROTECTED) if (p.path === page) reasons.push(`PROTECTED: ${page} (${p.reason})`);
  for (const h of HELD) if (h.path === page) reasons.push(`HELD: ${h.ref} ${h.reason}`);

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

  const served = ctx.served || { changed: [], protectedHashes: {} };
  for (const [p, [before, after]] of Object.entries(served.protectedHashes || {})) {
    if (!before || !after) reasons.push(`UNMEASURED: no served hash for protected ${p}`);
    else if (before !== after) reasons.push(`PROTECTED_CHANGED: ${p}`);
  }
  const allowed = new Set([page, ...(slot.alsoChanges || [])]);
  for (const p of served.changed || []) {
    if (!allowed.has(p) && !INCIDENTAL.has(p)) reasons.push(`UNPLANNED_CHANGE: ${p} changes in this deploy and no slot names it`);
  }

  for (const [p, hrefs] of Object.entries(ctx.ctas || {})) {
    for (const h of hrefs) {
      if (h !== "/audit/" && h !== bookingUrl(p)) reasons.push(`BAD_CTA: ${p} sends to ${h}`);
    }
  }

  const week = isoWeek(slot.date);
  const already = (ctx.published || []).filter((r) => r.week === week);
  if (already.some((r) => r.page === page)) reasons.push(`DUPLICATE: ${page} already published in week ${week}`);
  else if (already.length) reasons.push(`WEEK_FULL: week ${week} already published ${already[0].page}`);

  return { slot: slot.id, page, week, eligible: reasons.length === 0, reasons };
}

/** The receipt after a deploy: each URL the slot changed must answer 200 and
 *  contain its marker. pass, broken (a check failed) or unverified (a check
 *  could not run). Mirrors chudi-blog post-deploy-verify exit classes. */
export async function receipt(slot, { sha, deploymentId, previousDeploymentId, origin = "https://fowned.live", get }) {
  const checks = [];
  for (const { path, marker } of slot.checks || []) {
    try {
      const res = await get(origin + path);
      const body = res.status === 200 ? await res.text() : "";
      checks.push({ url: origin + path, status: res.status, ok: res.status === 200 && (!marker || body.includes(marker)) });
    } catch (err) {
      checks.push({ url: origin + path, status: null, ok: null, error: String(err).slice(0, 120) });
    }
  }
  const verdict = !checks.length || checks.some((c) => c.ok === null)
    ? "unverified"
    : checks.every((c) => c.ok) ? "pass" : "broken";
  return {
    v: 1, kind: "fowned-release", slot: slot.id, page: slot.page, week: isoWeek(slot.date),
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
  const c = arg("--context") ? JSON.parse(readFileSync(arg("--context"), "utf8")) : {};
  const registry = JSON.parse(readFileSync("seo/query-registry.json", "utf8"));
  const ctx = {
    sha,
    now: arg("--now") || new Date().toISOString(),
    registryOwners: new Set(registry.entries.map((e) => e.owner).filter((o) => o.startsWith("/"))),
    released: new Set(c.released || []),
    published: c.published || [],
    served: c.served || { changed: [], protectedHashes: {} },
    ctas: c.ctas || {},
  };
  console.log(`DRY RUN release gate  sha=${sha}  now=${ctx.now}  slots=${slots.length}`);
  for (const s of slots) {
    const v = admit(s, ctx);
    console.log(`${v.eligible ? "ELIGIBLE" : "NOT ELIGIBLE"}  ${s.date}  ${s.page}`);
    for (const r of v.reasons) console.log(`    - ${r}`);
    if (v.eligible) for (const l of deploySequence(sha, c.previousDeploymentId)) console.log("    " + l);
  }
  console.log("Nothing was deployed, merged, pushed or written.");
  return 0;
}

if (isEntry(import.meta.url)) process.exitCode = main();
