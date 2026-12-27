import { head, answer, cta, table, relatedGuides } from "../ui.mjs";
import { SITE } from "../layout.mjs";

/* Primary query: "local seo vs geo vs aeo" (and "geo vs aeo for local business",
 * "aeo for local businesses").
 * Funnel job: informational spoke -> /audit/. Citability owns the measurement
 * definitions; this page owns the three-way comparison and, from 2026-12-27, the
 * AEO question for a local business. The GEO qualification family stays with
 * /guides/geo-for-local-businesses/, and /geo/ keeps the GEO definition. */
export default {
  path: "/guides/local-seo-vs-geo-vs-aeo/",
  title: "AEO for local businesses vs local SEO and GEO | Fowned",
  description:
    "What AEO means for a local business, how it differs from local SEO and GEO, what Google says you do not need, and which work to do first.",
  schema: [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Resources", item: `${SITE.origin}/resources/` },
        { "@type": "ListItem", position: 2, name: "Local SEO vs GEO vs AEO", item: `${SITE.origin}/guides/local-seo-vs-geo-vs-aeo/` },
      ],
    },
  ],
  body: `  <section class="page-hero">
    <div class="container narrow">
      <span class="label">Guide</span>
      <h1>AEO for local businesses, next to local SEO and GEO.</h1>
      <p class="hero-sub">Answer engine optimization (AEO) is one of three labels a local business hears. This guide says what it covers, where it overlaps the other two, and which work to do first.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Short answer", h: "What is AEO for a local business?" })}
      <p>AEO for a local business means writing your pages so the questions customers ask, such as what you do, where you work and when you are open, have a short and clear answer in the text. The aim is for a search feature, a voice reply or an assistant to be able to use that answer. That last part overlaps GEO, described below. Nobody can promise that any of them will.</p>
      <p>The label is newer than the work. Google says in its <a class="inline-link" href="https://developers.google.com/search/docs/fundamentals/ai-optimization-guide" rel="noopener">guide to generative AI features in Search</a> that, from its side, optimizing for AI search is still search engine optimization. That statement covers Google Search only. It does not describe how ChatGPT or any other assistant picks its answers.</p>
${answer(
  "How do you do AEO for a local business?",
  "Write down the questions customers ask before they call. Put each one on the page that covers that service, with a direct answer underneath in plain text. State services, service area and hours in words and not only in pictures. Then check that the same facts appear on your Google Business Profile."
)}
${answer(
  "Do you need special markup or an AI text file?",
  "Not for Google Search. The same Google guide says you do not need new machine readable files, AI text files or special schema.org markup to appear there, including in its AI features. It also says you do not need to write in a special way for its AI features. We suggest questions and answers because they are easy for a customer to read. The guide still calls structured data a good idea for rich results, and other services may treat extra files differently."
)}
${answer(
  "Can you mark a page as the featured snippet?",
  "No. Google states in its <a class=\"inline-link\" href=\"https://developers.google.com/search/docs/appearance/featured-snippets\" rel=\"noopener\">featured snippets documentation</a> that its systems determine whether a page would make a good snippet for a search, and that you cannot mark a page as one."
)}
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Definitions", h: "What each one is actually optimizing for." })}
${answer(
  "Local SEO",
  "Local search optimization competes for a position in a list: the map pack and the organic results Google shows for a query with local intent. The unit of output is a ranking position. Google says in its <a class=\"inline-link\" href=\"https://support.google.com/business/answer/7091\" rel=\"noopener\">local ranking help page</a> that local results are mainly based on relevance, distance and popularity. Rank tracking shows your position. The performance figures in your Google Business Profile show how customers found and contacted you."
)}
${answer(
  "AEO, answer engine optimization",
  "Answer engine optimization competes to be the text an engine lifts directly into an answer box, a featured snippet or a voice reply. The unit of output is a quoted passage. On your own pages the work is a clear question, an answer that makes sense on its own, and facts stated in plain text and not only inside an image."
)}
${answer(
  "GEO, generative engine optimization",
  "Generative engine optimization competes to be the business a generated answer names when a customer asks an assistant such as ChatGPT or Perplexity for a recommendation. The unit of output is being named, with or without a link. The work overlaps AEO on the writing and leans harder on two things: whether the assistant can reach your pages, and whether listings and sites other than your own describe you the same way. For the full definition, read <a class=\"inline-link\" href=\"/geo/\">what GEO is</a>. Whether your business needs it is a separate question, answered in <a class=\"inline-link\" href=\"/guides/geo-for-local-businesses/\">GEO for local businesses</a>."
)}
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Comparison", h: "Side by side, without the sales gloss." })}
${table(
  ["", "Local SEO", "AEO", "GEO"],
  [
    ["What it optimizes", "A position in a list", "A passage lifted into an answer box", "Being named in a generated answer"],
    ["Where the customer sees it", "Google Maps and organic results", "Featured snippets, voice replies", "ChatGPT, Perplexity, Gemini, Copilot, AI Overviews"],
    ["What you control", "Profile, reviews, citations, pages", "Content shape on your own pages", "Retrieval access, content shape, off-site consistency"],
    ["How it is measured", "Rank position, profile performance", "Which page holds the snippet for a question", "How many sampled answers name you, out of how many asked"],
    ["What the measurement needs", "A rank tracker", "Searching each question and recording it", "Repeated sampling over time, plus Search Console for Google AI features"],
    ["Typical first fix", "Profile completeness and categories", "Put a clear answer on the page for each question", "Check crawler access and make business facts match"],
  ]
)}
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Overlap", h: "Why one fix often serves all three." })}
      <p>A page a crawler cannot fetch is hard for any of the three to use. A name, address or phone number that differs from one listing to the next leaves a customer and a system unsure which is right. A fact stated only inside a picture may be missed. Find out what is broken in that shared foundation before you pay for new work.</p>
      <p>Where they diverge is the top layer. Local SEO turns on relevance, distance and how well known the business is. AEO adds the question of whether a clear answer is on the page. GEO leans harder on what other sites say about you, which also matters for local SEO. Paying for any of these before the foundation is sound risks a report that says the work was done while customers still cannot find you.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "A dated check", h: "Could a crawler read this page without running scripts?" })}
      <p>On 27 December 2026, before this revision, we requested the live version of this page twice from our own computer: once with a plain command line tool and once sending the user agent name of OAI-SearchBot, the crawler OpenAI uses for ChatGPT search. Both requests returned status 200, and the HTML already held the local SEO, AEO and GEO headings, each with its definition paragraph, before any script ran.</p>
      <p>This shows less than it may seem. The requests did not come from OpenAI, so they do not prove what the real crawler receives, and they say nothing about whether any assistant will name a business. OpenAI says on its <a class="inline-link" href="https://developers.openai.com/api/docs/bots" rel="noopener">crawler overview page</a> that sites opted out of OAI-SearchBot are not shown in ChatGPT search answers, although they can still appear as navigational links. To see your own setting, open your site address followed by /robots.txt. If there is a group of rules for that name, it applies in place of the group for all crawlers. A firewall can still block the crawler, and this file will not show that.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Order", h: "Which one to fund first." })}
      <ol class="check-list">
        <li><strong>Fix retrieval and consistency first.</strong> Most of these checks have a plain yes or no answer, and all three kinds of work depend on them.</li>
        <li><strong>Then local SEO, if the map pack is where your customers already look.</strong> You can watch your position and your profile figures yourself, so you are not relying on a report you cannot check.</li>
        <li><strong>Then AEO, starting with pages you already have.</strong> Adding a clear question and answer to an existing page is mainly editing time.</li>
        <li><strong>The rest of GEO last, and only with a measurement in place.</strong> Without a sampled baseline and a schedule, no one can tell you whether the assistant started naming you or whether you got lucky on the day someone checked.</li>
      </ol>
      <p>Much of GEO for a local business is the shared foundation, which comes first. What comes last is the off-site work and counting, again and again, how often sampled answers name you. The free audit on this site checks the on-site part of the foundation: whether your business facts are in the page and whether search agents are allowed to fetch it. Compare your other listings separately, or see <a class="inline-link" href="/services/">the services</a>.</p>
    </div>
  </section>

${relatedGuides("/guides/local-seo-vs-geo-vs-aeo/")}

${cta({
  h: "Find out which layer is broken on your site.",
  p: "The free audit checks whether search agents can read your business facts, and reports each check as pass, fail or could not measure. A person emails it to you within 2 business days.",
  primary: { href: "/audit/", text: "Request my free audit →", ev: "guide_local_seo_vs_geo_vs_aeo" },
  secondary: { href: "/geo/", text: "What GEO is, in full", ev: "guide_local_seo_vs_geo_vs_aeo_geo" },
})}`,
};
