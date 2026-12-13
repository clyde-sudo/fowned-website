# Lead-attribution guide snippet test (pre-registered 2026-12-13)

Page: https://fowned.live/guides/how-to-track-leads-from-chatgpt/ (src/pages/27-guide-track-leads-from-chatgpt.mjs)
Owner: Fowned (query-ownership: AI-search lead attribution is Fowned; generic "chatgpt tracking" is not targeted here).
Obligation: hx-chatgpt-fowned-growth-autopilot-20261211. Prior read: cp-seo100-fowned-read-20261201 resolved 2026-12-02, disposition act (121 impressions, position 7.6, 0 clicks).

## Change (bounded)
Title, meta description, hero sub-paragraph (direct answer first) and closing CTA copy only.
Not changed: H1, slug, FAQ schema text, body sections, internal links, CTA destination and event name (`guide_track_leads`).

| Field | Before | After |
|---|---|---|
| Title | Which leads found you from ChatGPT, and how to track them \| Fowned | Which leads found you from ChatGPT? Three ways to tell \| Fowned |
| Description | 180+ chars, truncated in results | 151 chars, answer first |
| Hero sub | Opens on "Most AI traffic reports infer a source from its absence" | Opens on the three records |
| CTA | "Before tracking leads, make sure you can be found." | "Tracking only counts the leads that reach you." (names two real audit checks) |

## Baseline (GSC, final data, 2026-11-13 to 2026-12-10)
- Primary query "how do i know which leads found me from chatgpt?" on this page: 171 impressions, 0 clicks, position 7.1.
- Page total: 579 impressions, 0 clicks, position 39.8.
- SERP 2026-12-13 (OpenSEO, US desktop): AI Overview, video and 4 People Also Ask rows above organic; most organic results read the query as "use ChatGPT to find leads", not attribution.

## Hypothesis and falsifier
A question-shaped title plus an untruncated, answer-first description lifts click-through on the primary query from 0.
- Day-28 hit: at least 2 clicks on the primary query, with 100+ impressions and average position 10 or better.
- Falsifier: 0 clicks on 150+ impressions at average position 10 or better. Then revert the title or test an answer-format change, not more copy.
- Inconclusive: under 100 impressions, or average position worse than 10 (the change did not get a fair showing). Low power is reported as inconclusive, never as a win.
- Page-level clicks, GA4 organic sessions and `guide_track_leads` CTA events are read separately; a CTA event is not a lead and a lead is not cash.

## Read dates
Counted from the first live HTTP 200 serving the new title (not from merge). Day 7 sanity (title served, indexed copy refreshed), day 28 decision read, day 90 follow-up.

## Confounds
- PR #28 also edits this page (FAQ "why did my AI referrals go down" answer and one referrer section). If both ship in the same deploy, record it; neither touches title, description, hero or CTA.
- Google core update began 2026-11-10. Seasonality in December.
- 0 clicks across the whole page at baseline: any single click is noise until the day-28 threshold is met.

## Rollback
Revert the commit that introduced this file; it carries the whole change.
