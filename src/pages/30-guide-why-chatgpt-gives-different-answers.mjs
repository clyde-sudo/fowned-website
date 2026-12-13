import { head, answer, cta, table, relatedGuides } from "../ui.mjs";
import { SITE } from "../layout.mjs";

/* Primary query: "why does chatgpt give different answers to the same question"
 * (Google autocomplete, 2026-10-29, with seven sibling phrasings), plus whether
 * AI recommendations can be trusted and why AI referrals dip. Every study
 * figure in the evidence table is from the DrBicuspid article (2026-10-28), read
 * in full; keep it that way. The study's date, app names, prompt (five practices with phone numbers), same-day repeat and Featured placements are from dental.me/dental-market-data/ai-dentist-recommendations/, read 2026-12-08. The 2026-12-06 table is Fowned's own one-run test. FAQ answers are shared constants so the schema text matches the
 * visible text exactly. Funnel job: informational spoke -> /audit/. */
const Q_WHY = "Why does ChatGPT give different answers to the same question?";
const A_WHY = "An assistant writes each answer fresh. It chooses its words with some randomness built in, and when web search is on it reads some of the pages its search returns at that moment. Change the wording, the assistant or the location and the list can change again. Asking the same question twice gives two separate samples, not two looks at one fixed ranking.";
const Q_RANDOM = "Are AI recommendations for local businesses random?";
const A_RANDOM = "Not entirely. An assistant draws on what it learned in training and on the pages it finds when it searches. In a 2026 Dental.me study, a same-day repeat of the question in the 10 largest US cities changed 38% of recommended practices, so most stayed in that test. A business can work on a site the assistant can fetch, pages that say plainly what it does and where, and outside listings that agree. None of these guarantees a mention.";
const Q_DIP = "Why did my AI referrals go down this month?";
const A_DIP = "Check four things before concluding anything. Answers vary, so one month can be noise; compare several. Some visits from AI apps arrive with no referrer, so they read as direct visits. The analytics tag on your site may report to a different account than the one you are reading, which can happen when more than one agency has worked on the site. And many categories are seasonal. A fall in referrals alone does not show that the recommendations changed. To learn that, ask the same questions on a schedule and count how often your business is named.";
const Q_SAME = "Does ChatGPT give everyone the same answer?";
const A_SAME = "No. Two people asking the same question can get different answers, and so can one person asking twice. Each answer is written fresh, the pages it reads can change, and the wording, the place and saved memories or past chats can change who is named. Different assistants can name different businesses too: in our test on 6 December 2026, one question about family dentists in Richmond, Virginia, asked once of each through a testing tool, ChatGPT and Gemini named only one practice in common.";
const STUDY_METHOD = "https://dental.me/dental-market-data/ai-dentist-recommendations/";
const STUDY = "https://www.drbicuspid.com/dental-practice/patient-communication/marketing/article/15838262/asking-ai-to-recommend-dentists-isnt-going-well";

export default {
  path: "/guides/why-chatgpt-gives-different-answers/",
  title: "Why ChatGPT gives different answers to the same question | Fowned",
  description:
    "Why ChatGPT and Gemini can recommend different businesses, what a 2026 dentist study and our own test found, and how a local business can measure it.",
  schema: [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Resources", item: `${SITE.origin}/resources/` },
        { "@type": "ListItem", position: 2, name: "Why ChatGPT gives different answers", item: `${SITE.origin}/guides/why-chatgpt-gives-different-answers/` },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [
        { "@type": "Question", name: Q_WHY, acceptedAnswer: { "@type": "Answer", text: A_WHY } },
        { "@type": "Question", name: Q_SAME, acceptedAnswer: { "@type": "Answer", text: A_SAME } },
        { "@type": "Question", name: Q_RANDOM, acceptedAnswer: { "@type": "Answer", text: A_RANDOM } },
        { "@type": "Question", name: Q_DIP, acceptedAnswer: { "@type": "Answer", text: A_DIP } },
      ],
    },
  ],
  body: `  <section class="page-hero">
    <div class="container narrow">
      <span class="label">Guide</span>
      <h1>Why ChatGPT can give a different answer each time you ask.</h1>
      <p class="hero-sub">If you asked an assistant to recommend a business like yours, asked again, and got a different list, nothing broke. This page explains why it happens, what one large study and one small test of our own found, and how to measure a business's AI visibility when no single answer can be trusted on its own.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Short answer", h: "Each answer is a new sample." })}
${answer(Q_WHY, A_WHY)}
${answer(Q_SAME, A_SAME)}
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "The causes", h: "Five reasons the list changes." })}
${answer(
  "1. The answer is written, not looked up",
  "There is no stored list of the best dentists in your town that the assistant reads out. Each answer is generated word by word, and the model is built to vary its choices slightly each time. On a question with many reasonable answers, such as which local business to choose, that small variation can be enough to change who gets named."
)}
${answer(
  "2. Live search returns different pages",
  "When an assistant searches the web before it answers, it reads some of the pages that come back, and what comes back changes over time. A business named on a page the assistant read may appear in the answer, but being on that page does not guarantee a mention. The next search may bring back different pages."
)}
${answer(
  "3. The wording and the place change the question",
  "Best orthodontist near me, best reviewed orthodontist in a named town, and how much braces cost nearby are three different questions to an assistant, and each one can lead it to different sources. Where the person is, or which town the question names, can change the candidates before anything else happens."
)}
${answer(
  "4. Each assistant is a different system",
  "ChatGPT, Gemini, Claude and Perplexity are built by different companies, may search the web through different systems and can rely on different sources. A business named by one is not automatically named by the others, which is why each one has to be checked on its own."
)}
${answer(
  "5. The person asking is different",
  "ChatGPT can use saved memories and an approximate location when it searches, and Gemini can personalize answers from past chats where that feature is available. Two people typing the same words may not be giving the assistant the same context."
)}
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "The evidence", h: "What a 2026 study of dentist recommendations found." })}
      <p>Dental.me, a dental directory, asked the ChatGPT, Gemini and Claude apps on 16 October 2026 for the best dentists in each of the 50 largest US cities, requesting five practices with phone numbers. <a class="inline-link" href="${STUDY_METHOD}" rel="noopener">Dental.me describes its method</a>, and <a class="inline-link" href="${STUDY}" rel="noopener">DrBicuspid reported the results</a> on 28 October 2026.</p>
${table(
  ["Finding", "Result"],
  [
    ["Different practices named as best, across all three assistants", "560"],
    ["Practices named by all three", "30"],
    ["Cities where no practice appeared on all three lists", "28 of 50"],
    ["Recommended practices that changed when the same question was asked again, in the 10 largest cities", "38%"],
    ["A Baltimore practice Gemini included in its five highly rated picks", "3.1 stars on 24 Google reviews"],
    ["Baltimore practices in the directory's own data at 4.8 stars or higher with more than 100 reviews", "49"],
  ]
)}
      <p>Two cautions. The study comes from a dental directory that sells featured placements, and it asked a very broad question. The article reports a repeat question only for the 10 largest cities. The Baltimore rows are the ones for a business owner to note: one of Gemini's five picks had 3.1 stars on 24 reviews, in a city where the directory counts 49 practices at 4.8 stars or higher on more than 100 reviews. In that answer, a practice did not need a strong rating to be named.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Our own test", h: "Same question, two assistants." })}
      <p>On 6 December 2026 we asked ChatGPT and Gemini the same question, with web search on, using a prompt-testing tool. We set the country to the United States, and the tool's record shows that setting for ChatGPT only. The question was: Who are the best family dentists in Richmond, Virginia? The tool reported the models as gpt-5.6-luna and gemini-3.8-flash. Answers from a tool can differ from what a person sees in the ChatGPT or Gemini app.</p>
${table(
  ["What we counted", "ChatGPT", "Gemini"],
  [
    ["Family practices named", "6, plus 1 children's practice and 1 mentioned only for its hours", "6"],
    ["Pages cited", "3, none a practice's own site", "12 links across 9 sites; 6 of the 9 sites are practice-owned"],
  ]
)}
      <p>Only one practice appeared in both answers. This is one question in one city, asked once of each assistant, so it shows that these two answers differed on that day. It does not show how often either one repeats itself, and it is not a measure of any business's share of answers. For that you need the repeated, counted method in the steps below.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "What it means for you", h: "Variable is not the same as random." })}
${answer(Q_RANDOM, A_RANDOM)}
      <p>That work is described in <a class="inline-link" href="/guides/geo-for-local-businesses/">GEO for local businesses</a>.</p>
${answer(
  "Is one AI answer good evidence either way?",
  "No. One answer is one sample. A screenshot showing your business named proves it can be named, not that it usually is, and a screenshot showing a competitor proves just as little. Anyone selling or judging AI visibility from a single answer is reporting a sample of one."
)}
${answer(Q_DIP, A_DIP)}
      <p><a class="inline-link" href="/guides/how-to-track-leads-from-chatgpt/">Tracking leads from ChatGPT</a> covers the measurement side.</p>
    </div>
  </section>

  <section>
    <div class="container narrow">
${head({ label: "Measuring through it", h: "How to get a number you can trust." })}
      <ol class="check-list">
        <li><strong>Write the questions the way customers ask them.</strong> Include the town, the service and the price questions, not only the business name. A business can be recognised by name and still be missing from every recommendation.</li>
        <li><strong>Ask each question more than once, on a schedule.</strong> The same set, the same way, every time. A change in the set is a change in the instrument, and it breaks the comparison with last month.</li>
        <li><strong>Report a share with its denominator.</strong> Named in 7 of 20 answers says what was measured. A percentage with no count behind it does not.</li>
        <li><strong>Keep each assistant separate.</strong> A combined score hides the assistant where you are missing.</li>
        <li><strong>Read the trend, not the day.</strong> A single run is a snapshot. Movement that holds across several runs is a finding.</li>
      </ol>
    </div>
  </section>

${relatedGuides("/guides/why-chatgpt-gives-different-answers/")}

${cta({
  h: "Find out whether assistants can read your site.",
  p: "The free audit checks whether your robots.txt allows AI search agents and whether your key business details can be read on your pages. A person emails it to you within 2 business days.",
  primary: { href: "/audit/", text: "Request my free audit →", ev: "guide_why_answers_change" },
  secondary: { href: "/guides/geo-for-local-businesses/", text: "GEO for local businesses", ev: "guide_why_answers_change_geo" },
})}`,
};
