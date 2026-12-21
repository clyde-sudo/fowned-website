import { head, answer, cta, table, relatedGuides } from "../ui.mjs";
import { SITE } from "../layout.mjs";
import { AUDIT_CHECKS, LOCATION_RULES } from "../audit-rubric.mjs";

/* Primary query: "ai visibility audit for local business" / "what does an ai
 * visibility audit check". Funnel job: pre-audit explainer -> /audit/. The
 * twelve checks are rendered from src/audit-rubric.mjs, the list the person
 * running the audit grades with. */
export default {
  path: "/guides/ai-visibility-audit-for-local-businesses/",
  title: "AI visibility audit for local businesses | what we check and why | Fowned",
  description:
    "Every check in the free AI visibility audit for a local business, the reason each one exists, and what pass, fail and could not measure mean.",
  schema: [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Resources", item: `${SITE.origin}/resources/` },
        { "@type": "ListItem", position: 2, name: "AI visibility audit for local businesses", item: `${SITE.origin}/guides/ai-visibility-audit-for-local-businesses/` },
      ],
    },
  ],
  body: `  <section class="page-hero">
    <div class="container narrow">
      <span class="label">Guide</span>
      <h1>AI visibility audit for local businesses: what we check and why.</h1>
      <p class="hero-sub">Twelve checks, each with a reason. Nothing on this list is a score, a grade or a promise. Each one is a question about your site that has a yes, a no, or a could not tell.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Before you pay anyone", h: "What the free audit shows, and what it cannot prove." })}
      <p>A homeowner asks ChatGPT for a contractor in your city. It names two competitors and leaves you out. Before you pay anyone to fix that, check whether your website makes three things easy to find: what work you take on, where you do it, and how someone can request an estimate.</p>
      <p>The free audit checks what we can verify on your live site, explains what we could not measure, and shows you where to start. It cannot tell you why ChatGPT picked a competitor, and it cannot promise that ChatGPT will recommend you.</p>
${head({ label: "Example", h: "What a finding looks like." })}
      <p>Say your service areas appear only in a graphic on your homepage. The audit would point to that page and suggest putting the city names in readable text. If we could not load the page, we would mark that check as could not measure, so a page we could not reach never reads as a failure on your side. This is an example, not a customer result.</p>
      <p>To get yours, <a class="inline-link" href="/audit/" data-ev="guide_audit_checks_inline">request the free audit</a>. You enter your website and email so we can send you the findings. A call is optional.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Three verdicts", h: "What the results mean before you read them." })}
${answer(
  "Pass",
  "The check ran against your live site and the condition held. A pass is evidence about that page on that day. It is not evidence that an assistant names you; that is a separate measurement with a separate instrument."
)}
${answer(
  "Fail",
  "The check ran and the condition did not hold. Every fail on this list has a specific repair, and the repair is named in the result. Publishing a private home address is never one of those repairs. A fail is the most useful outcome of the audit because it is the one that changes what you do next."
)}
${answer(
  "Could not measure",
  "The check could not reach a verdict, usually because the page could not be fetched or timed out. It also covers a question your public pages leave open, such as whether customers visit your location. This is reported as itself and never folded into a fail, because a broken instrument reporting zero is worse than one reporting unmeasured. If most checks land here, the first fix is reachability."
)}
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "The checks", h: "Twelve questions, grouped by what they protect." })}
${table(["Check", "Why it exists"], AUDIT_CHECKS)}
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "If you work from home", h: "Does your address need to be on your website?" })}
      <p>That depends on whether customers come to you. If you run a plumbing business from home and travel to every job, you can keep your home address off your site, and this audit will not count it against you. The second check looks for the location that fits how you work.</p>
${table(["How you work", "What we check"], Object.values(LOCATION_RULES).map(({ who, checks }) => [who, checks]))}
      <p>Google has its own rule for your Business Profile: <a class="inline-link" href="https://support.google.com/business/answer/3038177" rel="noopener">a service-area business should hide its address from customers</a>. That rule covers your profile on Google. It does not decide what your website has to say.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "What is not on the list", h: "And why." })}
      <ul class="check-list">
        <li><strong>Whether ChatGPT names you.</strong> That is answer presence, and it is sampled on a schedule with a stated denominator rather than checked once. The instrument for it is <a class="inline-link" href="https://citability.dev/" rel="noopener">Citability</a>; the audit here covers what you can fix on your own site before that measurement means anything.</li>
        <li><strong>A visibility score out of 100.</strong> Twelve checks with three possible verdicts do not become a percentage without hiding the could-not-measure column, and hiding that column is how a broken site gets reported as a healthy one.</li>
        <li><strong>Your map listings.</strong> The audit reads your website and the path a customer takes to reach you. It does not edit your Google, Bing or Apple listing.</li>
        <li><strong>Whether an estimate request reaches your inbox.</strong> We can see that a phone number is readable and that an estimate page opens. We do not send a test request, so send one yourself and confirm that it arrives.</li>
        <li><strong>Review counts and star ratings.</strong> They matter for the map pack and they are not something a website audit can repair.</li>
      </ul>
      <p>The audit is free because the diagnosis is the cheap part. What you do with a fail is described on <a class="inline-link" href="/services/">the services page</a>, and the first conversation about it happens after the results, not before.</p>
    </div>
  </section>

${relatedGuides("/guides/ai-visibility-audit-for-local-businesses/")}

${cta({
  h: "Get the twelve checks run on your site.",
  p: "A person runs them and emails the audit within 2 business days. Each check reports as pass, fail or could not measure, with the repair named next to every fail.",
  primary: { href: "/audit/", text: "Request my free audit →", ev: "guide_audit_checks" },
  secondary: { href: "/how-it-works/", text: "How the results turn into work", ev: "guide_audit_checks_hiw" },
})}`,
};
