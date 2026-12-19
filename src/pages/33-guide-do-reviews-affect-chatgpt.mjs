import { head, answer, cta, table } from "../ui.mjs";
import { SITE, bookHref } from "../layout.mjs";

/* Primary query: "do reviews affect chatgpt recommendations" and "does google
 * business profile affect chatgpt" (registry GAP rows, saved 2026-09-06, no
 * Search Console rows yet). This page owns the reviews and Business Profile
 * question only; which sources ChatGPT reads stays with
 * /guides/what-sources-chatgpt-uses-to-recommend-local-businesses/.
 * First-hand figures are one run on 2026-12-13 through a prompt testing tool,
 * plus one fetch of each plumber's homepage the same day. No business is named.
 * FAQ answers are shared constants so schema text matches visible text. */
const BOOK_HREF = bookHref();

const Q_REVIEWS = "Do reviews affect ChatGPT recommendations?";
const A_REVIEWS = "Probably, in part, though nobody outside OpenAI can say how much. In our test on 13 December 2026, reviews or ratings were given as a reason in 3 of 4 ChatGPT answers and 4 of 4 Gemini answers. That shows what the assistants said, not what moved the pick.";
const Q_PROFILE = "Does Google Business Profile affect ChatGPT?";
const A_PROFILE = "OpenAI does not say that it does. Its help page on web search mentions outside providers that help with local business listings and does not name Google Business Profile. No link in our 8 answers pointed to a Business Profile or Maps page. Google reviews still came up, so that does not show the profile went unused.";
const Q_RANK = "Do reviews help a business rank on Google?";
const A_RANK = "Google says they can. Its Business Profile help page says local results rest mainly on relevance, distance and popularity, and that more reviews and positive ratings can help local ranking. That statement is about Google results, not about ChatGPT.";
const Q_ASK = "Can I offer a discount for a review?";
const A_ASK = "Not on Google. Its policy bans incentives such as payment, discounts or free goods in exchange for a review, and it bans asking only happy customers. Ask every customer the same way and let them write what they want.";

const G_RANK = "https://support.google.com/business/answer/7091";
const G_POLICY = "https://support.google.com/contributionpolicy/answer/7400114";
const G_AI = "https://developers.google.com/search/docs/fundamentals/ai-optimization-guide";
const OAI = "https://help.openai.com/en/articles/9237897-searching-the-web-with-chatgpt";
const link = (href, text) => `<a class="inline-link" href="${href}" rel="noopener">${text}</a>`;

export default {
  path: "/guides/do-reviews-affect-chatgpt-recommendations/",
  title: "Do reviews affect ChatGPT recommendations? | Fowned",
  description:
    "Do reviews and Google Business Profile affect ChatGPT recommendations? A dated test of 8 answers, a phone number check, and what Google and OpenAI say.",
  schema: [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Resources", item: `${SITE.origin}/resources/` },
        { "@type": "ListItem", position: 2, name: "Do reviews affect ChatGPT recommendations", item: `${SITE.origin}/guides/do-reviews-affect-chatgpt-recommendations/` },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [
        { "@type": "Question", name: Q_REVIEWS, acceptedAnswer: { "@type": "Answer", text: A_REVIEWS } },
        { "@type": "Question", name: Q_PROFILE, acceptedAnswer: { "@type": "Answer", text: A_PROFILE } },
        { "@type": "Question", name: Q_RANK, acceptedAnswer: { "@type": "Answer", text: A_RANK } },
        { "@type": "Question", name: Q_ASK, acceptedAnswer: { "@type": "Answer", text: A_ASK } },
      ],
    },
  ],
  body: `  <section class="page-hero">
    <div class="container narrow">
      <span class="label">Guide</span>
      <h1>Do reviews affect ChatGPT recommendations?</h1>
      <p class="hero-sub">We put four local business questions to two assistants, once each, and wrote down the reasons they gave.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Short answer", h: "What did the assistants say about reviews?" })}
${answer(Q_REVIEWS, A_REVIEWS)}
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "A dated test", h: "How often did reviews come up as a reason?" })}
      <p>On 13 December 2026 we asked ChatGPT and Gemini four questions, once each, through a prompt testing tool with web search on. The tool is not the ChatGPT or Gemini app, so your results may differ. The questions were about a plumber in Tucson, a family dentist in Boise, an auto repair shop in Richmond, Virginia, and a roof repair company in Dayton, Ohio.</p>
${table(
  ["Question", "ChatGPT gave reviews or ratings as a reason", "Gemini gave reviews or ratings as a reason"],
  [
    ["Plumber, Tucson", "Yes, with star ratings and review counts", "Yes, with star ratings for some picks"],
    ["Family dentist, Boise", "No", "Yes, with a star rating for one pick"],
    ["Auto repair, Richmond", "Yes, with star ratings for some picks", "Yes, in words, with no numbers"],
    ["Roof repair, Dayton", "Yes, review counts mentioned without numbers", "Yes, with star ratings for some picks"],
  ]
)}
      <p>For the plumber, auto repair and roof questions, the pages ChatGPT cited for its review claims were list and directory sites. For the dentist question it cited the practices' own websites and gave no review figures. None of the links cited in the 8 answers was a Google Business Profile or Google Maps page. The tool shows only the links an answer cites, so it cannot show data an assistant used and did not cite. Google reviews were still in play: in the auto repair run ChatGPT searched for Google reviews, and Gemini named Google ratings in its plumber and roof answers. A missing Business Profile link does not show that the profile went unused.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "A second check", h: "Were the phone numbers in the answers right?" })}
      <p>The two plumber answers gave 8 phone numbers for 7 businesses. The same day we fetched each business's homepage once and searched its HTML for the number. Four numbers appeared there and four did not. The four missing numbers belonged to three businesses, and one business got a different number from each assistant, neither of them on its homepage.</p>
      <p>We did not call any number, and a number that differs from the homepage can be a call tracking number the business set up for a listing. It is still worth asking an assistant for your own business and reading the number it gives. If you do not recognize it, find the page it came from and fix it.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Google and OpenAI", h: "What do Google and OpenAI say?" })}
${answer(Q_PROFILE, A_PROFILE)}
${answer(Q_RANK, A_RANK)}
      <p>Sources: ${link(OAI, "OpenAI on searching the web with ChatGPT")} and ${link(G_RANK, "Google on local ranking")}. Google also says in its ${link(G_AI, "guide to AI features in Search")} that a Business Profile can help a business be visible in its AI responses. That is about Google Search.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Asking for reviews", h: "How do I ask for reviews without breaking the rules?" })}
${answer(Q_ASK, A_ASK)}
      <p>The ${link(G_POLICY, "Google Maps review policy")} also bans discouraging negative reviews, asking customers to include specific content, and giving staff a target number of reviews to collect.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "This week", h: "What should a local business do first?" })}
      <ol class="check-list">
        <li><strong>Ask both assistants for your service in your town.</strong> Write down the date, the names and the reasons. One answer is one sample, so repeat it next month.</li>
        <li><strong>Check the phone number and address</strong> on your website, your Business Profile and the list sites an answer cites.</li>
        <li><strong>Finish your Business Profile</strong> and reply to the reviews already there.</li>
        <li><strong>Ask every customer for a review,</strong> with no reward, and do not tell them what to write.</li>
      </ol>
    </div>
  </section>

${cta({
  h: "Start with the part that can be checked.",
  p: "The free audit checks whether your robots.txt allows search agents to retrieve your pages. A person emails it to you within 2 business days, and a call afterward is optional.",
  primary: { href: "/audit/", text: "Request my free audit →", ev: "guide_reviews_chatgpt" },
  secondary: { href: BOOK_HREF, text: "Book a call after the audit", ev: "guide_reviews_chatgpt_book", booking: true },
})}`,
};
