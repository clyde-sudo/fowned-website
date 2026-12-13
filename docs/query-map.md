# Fowned query universe (persisted 2026-09-06)

**Superseded as the source of truth on 2026-12-13 by `seo/query-registry.json`**, enforced by `tests/query-registry.test.mjs`. The table below is the September starting point, kept for history. Where they disagree, the registry wins.

Source of truth for keyword rows: OpenSEO project fowned.live, saved keywords, tags `c1`..`c7` and `owner:<path>`.
Metrics: OpenSEO get_keyword_metrics, US, 2026-09-06. 13 of 50 queries carry Google Ads volume; the other 37 return no data (not zero demand, unmeasured).

| Cluster | Queries | Owner URL | Measured volume |
|---|---|---|---|
| c1 hire-provider | 13 | /services/ (choose-agency guide assists) | ai seo agency 1300 KD0; ai seo services 1300 KD2; GEO services 720 KD19; geo services 720; geo agency 590; aeo agency 480; aeo services 390; ai search optimization agency 390; GEO agency 390 KD0; GEO company 110; llm seo agency 110 |
| c2 local-ai-visibility | 7 | /ai-visibility/ | none measured |
| c3 why-missing | 5 | /answers/why-my-business-is-not-showing-up-on-chatgpt/ | none measured |
| c4 become-recommended | 7 | /answers/how-to-get-chatgpt-to-recommend-my-business/ (6), /answers/how-to-get-your-business-listed-in-chatgpt/ (1) | how to get cited by chatgpt 70 |
| c5 audit-intent | 7 | /guides/ai-visibility-audit-for-local-businesses/ then /audit/ | none measured |
| c6 local-seo-bridge | 6 | /guides/local-seo-vs-geo-vs-aeo/ (4); GAP evidence posts: GBP effect, reviews effect (2) | geo vs seo vs aeo 260 KD11 |
| c7 sources | 5 | /guides/what-sources-chatgpt-uses-to-recommend-local-businesses/ (2); GAP evidence posts: directories, local citations, schema (3) | none measured |

Rule: one owner per query. A new page is created only for a `owner:GAP-evidence-post` row.
Five GAP rows collapse into at most three evidence posts (GBP+reviews, directories+citations, schema).

## Refresh-or-spoke rule (operator, 2026-11-11)

The site is worked as one cluster: every guide is a spoke, and the work list
comes from Search Console, not from outside keyword tools.

1. Pull query + page rows from Search Console. For each page, list the queries
   it is shown for whose phrase is not on the page.
2. **Refresh first.** Add the phrase to the page that is already shown for it,
   as a question heading with its answer, when that page can answer it honestly.
3. **New spoke only when it cannot be added.** A query cannot be added when its
   intent is not the page's job, or when another page owns it. A page being
   inside its 28-day freeze is a reason to wait, not a reason for a new page.
4. Queries that cannot be housed are grouped by intent. One new spoke per
   intent, never one page per phrase. A group under 20 impressions per 28 days
   waits until it grows.
5. One owner per query still holds. When a new spoke takes a query, the page
   that used to be shown for it links to the spoke and does not add the phrase.

First use (2026-11-11; superseded for the bare head term on 2026-12-12, see the registry section below): `/guides/chatgpt-tracking-for-local-businesses/` takes the
"chatgpt tracking" group (785 impressions, 2026-08-12..11-09) from the
lead-tracking guide, which owns lead attribution only.

## Registry reconcile (2026-12-12)

`seo/query-registry.json` holds every query in the 50-row map, every query a page's `Primary query` comment declares, and every query in the committed Search Console pull (`seo/gsc-query-page-2026-11-13_2026-12-10.json`: 38 query and page rows with 3 or more impressions, final data). Each has one owner, or sits on an explicit ignore list with a reason.

`tests/query-registry.test.mjs` fails on:
- an exact duplicate;
- a semantic duplicate with two owners (one name per discipline, so ai seo, aeo, llm seo and generative engine optimization all read as geo; filler words dropped; plurals and -ing/-ed folded; word order ignored);
- an owner that is not a built route;
- a quarantine or GAP row without a reason and review date;
- a page whose `Primary query` sentence names a query registered elsewhere;
- a page gaining, losing or renaming that comment;
- a Search Console query with no row.

Pages 00 to 22 carry no such comment. The registry is their only ownership record, and comments are added on each page's next content edit, because a comment-only commit moves dateModified.

Changes from the September map:
- **Local GEO family moves to page 29.** The local GEO family (`geo`, `aeo`, `ai seo`, `chatgpt seo`, `generative engine optimization` for local businesses, `local aeo`, `local ai seo`) moves from `/ai-visibility/` to `/guides/geo-for-local-businesses/`, the page built for that family. `/ai-visibility/` keeps `ai visibility for local businesses` (the outcome term, not the discipline).
- **`/geo/` keeps the definition.** `what is geo for a local business` stays on `/geo/` as a documented distinct intent (definition versus decision).
- **`chatgpt tracking` is quarantined.** This covers the bare head term and its generic variants, including `tools that track chatgpt`. Page 1 is privacy questions and tool lists, and Citability owns tool intent. The tracking guide also missed its pre-registered day-28 read (28-day average position 53.3, target 30). This reverses the 2026-11-11 "first use" above for the head term only, pending the operator's review on 2027-01-13. Page 31 keeps its text as the interim house and gets no new edits aimed at the phrase. No other page adds it. Page 31 keeps the local phrasings (`track my business in chatgpt`).
- **Queries with no local, my-business, agency or leads modifier route out**, per the portfolio map:
  - `ai search visibility audit` and `chatgpt visibility audit for business` go to citability.dev;
  - `how to get cited by chatgpt`, `how to appear in ai search` and `how to improve chatgpt visibility` go to chudi.dev.
- **`how does a local business get cited by chatgpt` goes to the sources guide.** Search Console shows the local cited-by-ChatGPT phrasings there (PR #29's query table), so that page is refreshed first. The local modifier keeps it distinct from chudi.dev's general guide.
- **`geo agency for local business` stays on `/services/`** (portfolio map). Page 26's comment still claims it, so it is recorded as a `stale_claims` exception until that page's next edit.

Baseline and the overdue reads: `seo/gsc-baseline-2026-12-10.json`. Each cluster carries audience, funnel stage, SERP intent, destination, competitors and evidence. Competitors are collected for two clusters so far; the rest say "not yet collected" (Phase 2).
