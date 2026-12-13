# Local lead value calculator: spec (not built)

Status: spec only, 2026-12-12. Building the page is buyer copy and design, so the page itself waits for the operator. Mandate 2026-12-11, section 5, second tool in order after the readiness checker.

## Job
A local business owner wants to know what one more qualified lead from AI search is worth to them, before deciding whether to pay for a footprint repair.

## Formula (illustrative, shown as such on the page)
```
monthly value = leads per month x close rate x revenue per customer x contribution margin - monthly marketing cost
value per lead = monthly value / leads per month   (shown only when leads per month > 0)
```
- **Inputs:**
  - All five inputs are owner-entered. None is prefilled with an industry "average", because no source in this repo supports one.
  - Close rate and margin are percentages from 0 to 100.
  - Revenue is per customer per year, divided by 12 for the monthly line. This is labelled.
- **Outputs:**
  - Monthly value and value per lead, rounded to whole dollars.
  - A negative result is shown as negative, not clamped to zero.
- **Copy rule:** the result is "what your own numbers say", never a forecast of what Fowned will produce. There is no revenue-loss claim and no urgency.

## Instrumentation (when built)
- **`tool_use` events:** `calculator_open`, `calculator_result` and `calculator_cta`, added to the closed vocabulary in `functions/api/event.js` and `js/instrument.js` in the same change.
- **Privacy:** inputs and results are never sent. Only the fact that a result was shown is recorded.

## Tests (when built)
Formula fixtures:
- zero leads;
- a close rate of 0 and of 100;
- a negative contribution;
- rounding.

Other checks:
- the event names are rejected until they are added to the vocabulary;
- no input value appears in any event payload.
