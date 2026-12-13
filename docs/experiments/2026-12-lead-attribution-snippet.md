# Lead-attribution guide snippet test (pre-registered 2026-12-13)

Page: https://fowned.live/guides/how-to-track-leads-from-chatgpt/ (src/pages/27-guide-track-leads-from-chatgpt.mjs)
Owner: Fowned (query-ownership: AI-search lead attribution is Fowned; generic "chatgpt tracking" is not targeted here).
Prior read resolved 2026-12-02 with the decision to act (121 impressions, position 7.6, 0 clicks).

## Change (bounded)
Title, meta description, hero sub-paragraph (direct answer first) and closing CTA copy only.
Not changed: H1, slug, FAQ schema text, body sections, internal links, CTA destination and event name (`guide_track_leads`).

| Field | Before | After |
|---|---|---|
| Title | Which leads found you from ChatGPT, and how to track them \| Fowned | Which leads found you from ChatGPT? Three ways to tell \| Fowned |
| Description | 179 chars, truncated in results | 151 chars, answer first |
| Hero sub | Opens on "Most AI traffic reports infer a source from its absence" | Opens on the three records |
| CTA | "Before tracking leads, make sure you can be found." | "Tracking only counts the leads that reach you." (names two real audit checks) |

## Baseline (GSC, final data, 2026-11-13 to 2026-12-10)
- Primary query "how do i know which leads found me from chatgpt?" on this page: 171 impressions, 0 clicks, position 7.1.
- Page total: 579 impressions, 0 clicks, position 39.8.
- SERP 2026-12-13 (OpenSEO, US desktop): AI Overview, video and 4 People Also Ask rows above organic; most organic results read the query as "use ChatGPT to find leads", not attribution.

## Hypothesis and decision rules
A question-shaped title plus an untruncated, answer-first description lifts click-through on the primary query from 0.

Power note: 0 clicks on 171 baseline impressions only bounds the true click-through rate at about 1.75% or below (rule of three). A small number of clicks after the change is within baseline noise, so day 28 can only be directional.

Day-28 read, every outcome assigned (evaluated in this order):
1. Inconclusive, no fair showing: under 100 impressions on the primary query, or average position worse than 10. Extend to day 90.
2. Falsifier: 0 clicks on 150 or more impressions at position 10 or better. Roll back all four fields (see Rollback), record the outcome, and close the test: no day-90 read.
3. Directional positive: 4 or more clicks and a click-through rate of 2.3% or more, at position 10 or better. Keep the change and confirm at day 90; not reported as a win until then.
4. Everything else at 100 or more impressions and position 10 or better (0 clicks on 100 to 149 impressions, 1 to 3 clicks, or 4 or more clicks below 2.3%): inconclusive. Keep the change and read again at day 90.

Day-90 read (only if the test was not closed at day 28): confirmed if the click-through rate over days 1 to 90 is 2% or more on 300 or more impressions at position 10 or better; falsified if 0 or 1 click on 300 or more impressions at position 10 or better; otherwise inconclusive and closed as such.

Page-level clicks, GA4 organic sessions and `guide_track_leads` CTA events are read separately; a CTA event is not a lead and a lead is not cash.

## Read windows
- Day 0 is the date of the first live HTTP 200 serving the new title (not merge).
- Day-7 sanity: new title served live; note the first date Google shows the new title in results, if seen.
- Day-28 decision window: GSC final data for days 1 to 28 after day 0, query equals the primary query, page equals this URL. Read on day 31 or later so the window is final. A second window starting from the first date the new title is seen in results may be reported beside it, never instead of it.
- Day-90 window: GSC final data for days 1 to 90 after day 0, query equals the primary query, page equals this URL. Read on day 93 or later.

## Confounds
- PR #28 also edits this page (FAQ "why did my AI referrals go down" answer and one referrer section). If both ship in the same deploy, record it; neither touches title, description, hero or CTA.
- Google core update began 2026-11-10. Seasonality in December.
- 0 clicks across the whole page at baseline: single clicks are noise, and even a day-28 directional positive is not a result until day 90 confirms it.

## Rollback
Restore title, description, hero sub-paragraph and CTA in src/pages/27-guide-track-leads-from-chatgpt.mjs to the "Before" column above (that file only), and add an outcome row below. Keep this file as the record.

## Outcome log
| Read | Date | Window | Impressions | Clicks | Avg position | Rule | Decision |
|---|---|---|---|---|---|---|---|
