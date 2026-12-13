# Local lead value calculator: spec (not built)

Status: spec only, 2026-12-12. Building the page is buyer copy and design, so the page itself waits for the operator. Mandate 2026-12-11, section 5, second tool in order after the readiness checker.

## Job
A local business owner wants to know what one more qualified lead from AI search is worth to them, before deciding whether to pay for a footprint repair.

## Formula (illustrative, shown as such on the page)
The mandate's formula, per month:

```
new customers per month = leads per month x close rate
monthly value          = new customers per month x revenue per new customer x contribution margin - monthly marketing cost
value per lead         = monthly value / leads per month   (shown only when leads per month > 0)
```

**Revenue per new customer** is what one new customer brings in, entered by the owner, and the page says which span it covers: a first job, or a first year. Nothing is divided by 12. A customer won this month is worth their whole revenue this month, not a twelfth of it.

Worked check: 10 leads a month, 50% close rate, $1,200 per new customer, 50% margin and $500 a month of marketing give 5 new customers. That is $3,000 of contribution, minus $500, so $2,500 a month and $250 a lead.

- **Inputs:** all five inputs are owner-entered. None is prefilled with an industry "average", because no source in this repo supports one. Close rate and margin are percentages from 0 to 100.
- **Outputs:** monthly value and value per lead, rounded to whole dollars. A negative result is shown as negative, not clamped to zero.
- **Copy rule:** the result is "what your own numbers say", never a forecast of what Fowned will produce. There is no revenue-loss claim and no urgency.

## Instrumentation (when built)
- **`tool_use` events:** `calculator_open`, `calculator_result` and `calculator_cta`, added to the closed vocabulary in `functions/api/event.js` and `js/instrument.js` in the same change.
- **Privacy:** inputs and results are never sent. Only the fact that a result was shown is recorded.

## Tests (when built)
Formula fixtures:
- zero leads;
- a close rate of 0 and of 100;
- a negative contribution;
- rounding;
- the worked check above ($2,500 a month, $250 a lead).

Other checks:
- the event names are rejected until they are added to the vocabulary;
- no input value appears in any event payload.
