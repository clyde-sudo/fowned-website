import { head, answer, cta, table } from "../ui.mjs";
import { SITE, bookHref } from "../layout.mjs";

/* Primary query: "does schema help local businesses appear in ai search"
 * (registry GAP row, saved 2026-09-06, no Search Console rows yet). This page
 * owns the structured data question for local businesses only. First-hand
 * figures are one run on 2026-12-13 through a prompt testing tool, then one
 * fetch of each named business's homepage, no JavaScript run. No business is
 * named. FAQ answers are shared constants so schema text matches visible text. */
const BOOK_HREF = bookHref();

const Q_HELP = "Does schema help local businesses appear in AI search?";
const A_HELP = "No source we read shows that it does. Google says structured data is not required for its AI search features and that there is no special markup to add. It still advises using it for rich results. In our check, assistants named businesses with and without it.";
const Q_WHAT = "What is local business schema?";
const A_WHAT = "It is a short block of code that states your business facts in a fixed format, using names from schema.org. Google lists the business name and address as required, and suggests others such as phone number, opening hours and web address. Visitors do not see the code.";
const Q_ADD = "Should I still add it?";
const A_ADD = "Yes, if it is cheap to do. Google says it helps a page qualify for rich results, although it does not guarantee that they show. Keep every fact in the code identical to what a visitor reads. Leave your own star ratings out: Google recommends review markup only for sites that review other businesses.";
const Q_FIRST = "What matters more than schema for AI search?";
const A_FIRST = "Being reachable comes first. OpenAI says a site must allow its OAI-SearchBot crawler, and the host must allow that crawler's published addresses, for the site to be eligible for ChatGPT search. Google says a page must be indexed and eligible to be shown with a snippet to appear in its AI features. Neither one guarantees a mention.";

const G_AI = "https://developers.google.com/search/docs/fundamentals/ai-optimization-guide";
const G_LOCAL = "https://developers.google.com/search/docs/appearance/structured-data/local-business";
const G_RULES = "https://developers.google.com/search/docs/appearance/structured-data/sd-policies";
const OAI = "https://help.openai.com/en/articles/9237897-searching-the-web-with-chatgpt";
const link = (href, text) => `<a class="inline-link" href="${href}" rel="noopener">${text}</a>`;

export default {
  path: "/guides/does-schema-help-local-businesses-in-ai-search/",
  title: "Does schema help local businesses in AI search? | Fowned",
  description:
    "Does schema markup help a local business appear in AI search? We checked 27 homepages of businesses that ChatGPT and Gemini named, and read what Google says.",
  schema: [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Resources", item: `${SITE.origin}/resources/` },
        { "@type": "ListItem", position: 2, name: "Does schema help local businesses in AI search", item: `${SITE.origin}/guides/does-schema-help-local-businesses-in-ai-search/` },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [
        { "@type": "Question", name: Q_HELP, acceptedAnswer: { "@type": "Answer", text: A_HELP } },
        { "@type": "Question", name: Q_WHAT, acceptedAnswer: { "@type": "Answer", text: A_WHAT } },
        { "@type": "Question", name: Q_ADD, acceptedAnswer: { "@type": "Answer", text: A_ADD } },
        { "@type": "Question", name: Q_FIRST, acceptedAnswer: { "@type": "Answer", text: A_FIRST } },
      ],
    },
  ],
  body: `  <section class="page-hero">
    <div class="container narrow">
      <span class="label">Guide</span>
      <h1>Does schema help local businesses appear in AI search?</h1>
      <p class="hero-sub">We opened the homepages of businesses that two assistants had just named and looked for the markup.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Short answer", h: "Do I need schema to be named by an assistant?" })}
${answer(Q_HELP, A_HELP)}
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "A dated check", h: "Did the named businesses have local business markup?" })}
      <p>On 13 December 2026 we asked ChatGPT and Gemini for a plumber in Tucson, a family dentist in Boise, an auto repair shop in Richmond, Virginia, and a roof repair company in Dayton, Ohio. We used a prompt testing tool with web search on, which is not the same as either app. The answers named 28 businesses, and we found a website for 27 of them.</p>
      <p>We fetched each homepage once, without running JavaScript, and looked for a schema.org type for a local business, such as Plumber, Dentist, RoofingContractor or LocalBusiness.</p>
${table(
  ["Trade and city", "Homepages checked", "With a local business type", "Without one"],
  [
    ["Plumbers, Tucson", "7", "5", "2"],
    ["Dentists, Boise", "7", "4", "3"],
    ["Auto repair, Richmond", "6", "3", "3"],
    ["Roofers, Dayton", "7", "4", "3"],
    ["Total", "27", "16", "11"],
  ]
)}
      <p>Of the 11 without a local business type, 8 had no schema.org type that we could find, and 3 had other types such as Organization.</p>
      <p>This check has real limits. We did not look at businesses that were not named, so it cannot show whether markup raises or lowers the chance of being named. It read homepages only, and a business can carry the markup on an inner page or add it with JavaScript. It was one run on one day.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "What the companies say", h: "What do Google and OpenAI say about schema?" })}
      <p>Google's ${link(G_AI, "guide to AI features in Search")} says that structured data is not required for generative AI search and that there is no special schema.org markup to add. The same passage advises keeping it as part of ordinary search work because it helps with eligibility for rich results.</p>
      <p>OpenAI's ${link(OAI, "help page on searching the web with ChatGPT")} does not mention schema or structured data. It talks about access for its crawler.</p>
${answer(Q_FIRST, A_FIRST)}
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Adding it", h: "How do I add local business schema?" })}
${answer(Q_WHAT, A_WHAT)}
${answer(Q_ADD, A_ADD)}
      <ol class="check-list">
        <li><strong>Check what you have.</strong> Open your homepage, view the page source and search for <code>ld+json</code>. A site builder may have added a block already.</li>
        <li><strong>Pick the closest type,</strong> such as Plumber or Dentist, in place of the general LocalBusiness.</li>
        <li><strong>Fill in the facts</strong> from ${link(G_LOCAL, "Google's local business page")}: name, address, phone and opening hours.</li>
        <li><strong>Follow the ${link(G_RULES, "structured data guidelines")},</strong> which say not to mark up content that readers cannot see.</li>
        <li><strong>Test it</strong> with Google's Rich Results Test, and test again after any site change.</li>
      </ol>
    </div>
  </section>

${cta({
  h: "Start with the part that can be checked.",
  p: "The free audit checks whether your robots.txt allows search agents to retrieve your pages. A person emails it to you within 2 business days, and a call afterward is optional.",
  primary: { href: "/audit/", text: "Request my free audit →", ev: "guide_schema_ai" },
  secondary: { href: BOOK_HREF, text: "Book a call after the audit", ev: "guide_schema_ai_book", booking: true },
})}`,
};
