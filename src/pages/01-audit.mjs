import { head, answer, auditForm } from "../ui.mjs";
import { bookBtn } from "../layout.mjs";

export default {
  path: "/audit/",
  title: "Free AI visibility audit | Fowned",
  description:
    "Request a free check of what AI assistants can and cannot read about your business. A person runs it and emails you the audit within 2 business days.",
  scripts: ["/js/audit.js"],
  body: `  <section class="page-hero">
    <div class="container narrow">
      <span class="label">Free audit</span>
      <h1>See what AI tools can read about you.</h1>
      <p class="hero-sub">Leave your website address and an email. A person checks the signals AI assistants rely on when they decide which business to name, and sends you the audit within 2 business days. Anything that could not be measured is reported as unmeasured rather than as a zero.</p>
    </div>
  </section>

  <section id="audit">
    <div class="container">
      <div class="final-cta">
${auditForm()}
      </div>
    </div>
  </section>

  <section class="band">
    <div class="container narrow">
${head({ label: "Before you request it", h: "What the audit does and does not do." })}
${answer(
  "What does the audit check?",
  "Whether your business name, service area, hours, contact details and service descriptions exist in the served HTML; whether structured data identifies the business; whether reviews and location are machine-readable; and whether search agents are allowed to retrieve the page at all."
)}
${answer(
  "Does it prove an AI will recommend me?",
  "No. It measures whether the inputs AI assistants rely on are present and readable. Presence of the inputs is a precondition for being named, not a guarantee of it, and we do not report it as one."
)}
${answer(
  "What happens to a check that cannot be measured?",
  "It is reported on its own line as not measured, and it is removed from the denominator. A check that never returned a verdict is not a failure and is never counted as one."
)}
${answer(
  "How long does it take, and do I need an account?",
  "No account. A person checks your site and emails the audit to the address you leave, within 2 business days. Nothing is shown on this page in the meantime, because an instant result would be a guess."
)}
    </div>
  </section>

  <section class="band">
    <div class="container">
      <div class="final-cta">
        <h2>Want it walked through instead?</h2>
        <p>If you want to talk it through with a person, you can pick a 30-minute call with Clyde Sada, or call the number below. Booking a call is optional and separate from the audit.</p>
        <div class="hero-ctas">
          ${bookBtn("Book a 30-minute call", "audit_consult_book", "btn btn-secondary")}
          <a href="/how-it-works/" class="btn btn-secondary" data-ev="cta_click" data-ev-label="audit_how">How it works</a>
        </div>
      </div>
    </div>
  </section>`,
};
