/**
 * The rubric a person grades the free audit with, and the one source the
 * public checklist on /guides/ai-visibility-audit-for-local-businesses/ is
 * rendered from. The printable sheet is docs/audit-rubric.md; the tests fail
 * if either copy drifts.
 *
 * Scope: what the public website shows, and the path a customer takes to reach
 * the business. Nobody edits a map listing or submits a form during an audit,
 * so nothing here shows that an estimate request reaches an inbox.
 *
 * Google tells service-area businesses to hide their address on their Business
 * Profile (support.google.com/business/answer/3038177, read 2026-12-21). That
 * is a rule about the profile. It is the reason a missing home address cannot
 * be a fail here; it is not used to grade the website.
 */
export const PASS = "pass";
export const FAIL = "fail";
export const UNMEASURED = "could not measure";

/* [check, why it exists], in the order the guide lists them. */
export const AUDIT_CHECKS = [
  ["Page states who you are and what you sell in plain text", "An assistant reads text. If the answer to what do you do lives in a hero image or a tagline graphic, it reads nothing."],
  ["Business name, contact details and the right location are machine-readable", "The right location depends on how you work: the public address customers visit, or the area you travel to. A phone number in an image or a map embed is invisible."],
  ["Organization schema present and valid", "Structured data removes doubt about which entity the page describes when several businesses share a name."],
  ["Service or Product schema describes what you sell", "Same reason, applied to the thing a customer is actually asking for."],
  ["Headings describe the content beneath them", "Retrieval systems use headings to find the passage that answers the question. A heading that says Welcome answers nothing."],
  ["Answers appear as text, not only inside images", "Menus, price lists and service areas published as images are common and unreadable."],
  ["Canonical URL declared", "Without it, the same page at four addresses splits whatever trust it has earned four ways."],
  ["robots.txt permits AI retrieval crawlers", "The most common single cause of absence. A rule written to stop scrapers often stops the answer engine too."],
  ["Sitemap reachable and current", "A positive list of what you want fetched. Stale entries send crawlers to pages that no longer exist."],
  ["Page reachable without running JavaScript", "The retrieval client does not run your app. If the served HTML is an empty shell, the page is empty to it."],
  ["Titles and descriptions unique per page", "Duplicate titles make every page look like the same page, so none of them is the best answer for anything."],
  ["Contact route reachable in one step", "When an assistant does name you, the customer still has to reach you. A contact path buried three clicks deep leaks the lead."],
];

/* How check 2 is graded for each kind of business. `who` and `checks` are the
 * public wording; `parts` is what locationCheck() grades. */
export const LOCATION_RULES = {
  "service-area": {
    who: "You travel to every customer and have no public location",
    checks: "Your business name, the area you serve and a working way to reach you. A home address you leave off your site is never a fail, and we never suggest adding it.",
    parts: ["name", "serviceArea", "contact"],
  },
  staffed: {
    who: "Customers visit your staffed location",
    checks: "Your business name, the public address customers visit and a working way to reach you.",
    parts: ["name", "address", "contact"],
  },
  hybrid: {
    who: "Customers visit you, and you also travel to them",
    checks: "Your business name, the public address customers visit, the area you serve and a working way to reach you.",
    parts: ["name", "address", "serviceArea", "contact"],
  },
  unknown: {
    who: "Your public pages do not show which of these you are",
    checks: "Your business name and a working way to reach you. The address check is marked could not measure, and it is never a fail.",
    parts: ["name", "address", "contact"],
  },
};

const PARTS = {
  name: { label: "Business name", repair: "Put the business name in readable text." },
  address: { label: "Public address", repair: "Put the public address customers visit in readable text." },
  serviceArea: { label: "Area served", repair: "Name the area you serve in readable text, and use the same list on every page." },
  contact: { label: "Way to reach you", repair: "Give customers one working way to reach you: a phone number in readable text, or an estimate page that opens." },
};

/* What the person grading writes down for each part. "works" means the number
 * is in readable text or the estimate page opens. It never means a request
 * arrived. */
const SEEN = {
  readable: PASS,
  works: PASS,
  missing: FAIL,
  unreadable: FAIL,
  conflicting: FAIL,
  broken: FAIL,
  "not-measured": UNMEASURED,
};

/**
 * Grade check 2 for one business.
 * type: a LOCATION_RULES key. typeEvidence: where that was seen, or who
 * confirmed it. A type with no evidence is graded as unknown.
 * seen: { name, address, serviceArea, contact }, each a SEEN key. A part
 * nobody recorded is could not measure.
 */
export const locationCheck = ({ type = "unknown", typeEvidence = "", seen = {} }) => {
  if (!Object.hasOwn(LOCATION_RULES, type)) throw new Error(`unknown business type: ${type}`);
  for (const part of Object.keys(seen)) if (!Object.hasOwn(PARTS, part)) throw new Error(`unknown part: ${part}`);
  const graded = String(typeEvidence ?? "").trim() ? type : "unknown";
  const parts = LOCATION_RULES[graded].parts.map((part) => {
    const value = seen[part] ?? "not-measured";
    if (!Object.hasOwn(SEEN, value)) throw new Error(`unknown value for ${part}: ${value}`);
    const verdict = graded === "unknown" && part === "address" ? UNMEASURED : SEEN[value];
    return { part, verdict, repair: verdict === FAIL ? PARTS[part].repair : null };
  });
  const verdicts = parts.map((p) => p.verdict);
  const verdict = verdicts.includes(FAIL) ? FAIL : verdicts.includes(UNMEASURED) ? UNMEASURED : PASS;
  return { type: graded, verdict, parts };
};

/* The lines that go in the audit email. */
export const resultLines = ({ parts }) =>
  parts.map(({ part, verdict, repair }) => `${PARTS[part].label}: ${verdict}.${repair ? ` Repair: ${repair}` : ""}`);
