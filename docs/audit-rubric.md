# Free audit: the grading sheet

This is the sheet a person works from when a free audit request comes in. `src/audit-rubric.mjs` is the source. The public guide renders from it, and `tests/audit-rubric.test.mjs` fails if this sheet drifts.

## What the audit covers

The public website, and the path a customer takes to reach the business. Nobody edits a Google, Bing or Apple listing during an audit. Nobody submits a form, so an audit never shows that an estimate request reaches an inbox. Say so if the owner asks.

## The three verdicts

- **pass**: the check ran on the live page and the condition held.
- **fail**: the check ran and the condition did not hold. Name the repair.
- **could not measure**: no verdict. The page did not load, or the public pages leave the question open. Never fold this into a fail.

## The twelve checks

1. Page states who you are and what you sell in plain text
2. Business name, contact details and the right location are machine-readable
3. Organization schema present and valid
4. Service or Product schema describes what you sell
5. Headings describe the content beneath them
6. Answers appear as text, not only inside images
7. Canonical URL declared
8. robots.txt permits AI retrieval crawlers
9. Sitemap reachable and current
10. Page reachable without running JavaScript
11. Titles and descriptions unique per page
12. Contact route reachable in one step

## Check 2: settle the kind of business first

| How the business works | What to check |
| --- | --- |
| You travel to every customer and have no public location | Your business name, the area you serve and a working way to reach you. A home address you leave off your site is never a fail, and we never suggest adding it. |
| Customers visit your staffed location | Your business name, the public address customers visit and a working way to reach you. |
| Customers visit you, and you also travel to them | Your business name, the public address customers visit, the area you serve and a working way to reach you. |
| Your public pages do not show which of these you are | Your business name and a working way to reach you. The address check is marked could not measure, and it is never a fail. |

1. Write down where you saw the kind of business: "visit our showroom" with opening hours, "we come to you", or the owner told us. With no evidence, use the last row.
2. A missing address is not evidence of either kind. Do not guess from it.
3. If a contractor works from home, do not grade the address and do not mention it as a repair, whether it is on the site or not.
4. "A working way to reach you" means the phone number is readable text, or the estimate page opens. A link that goes nowhere or a number known to be disconnected is broken. Do not submit the form.
5. Google asks service-area businesses to hide their address on their [Business Profile](https://support.google.com/business/answer/3038177). That is a rule about the profile. Do not quote it as a website requirement.

## Worked samples

All three are fictional.

**Works from home.** Example HVAC Co. (fictional), example-hvac.example. The home page says "we come to you, no walk-ins". It names five cities, shows a phone number in text and shows no street address.

```
Business name: pass.
Area served: pass.
Way to reach you: pass.
```

Check 2 is a pass. There is nothing to say about the address.

**Showroom and travel.** Example Flooring Co. (fictional), example-flooring.example. The contact page says "visit our showroom, open Monday to Friday" and "we also measure at your home". The showroom address appears only inside a map embed, so it is not in the page text.

```
Business name: pass.
Public address: fail. Repair: Put the public address customers visit in readable text.
Area served: pass.
Way to reach you: pass.
```

Check 2 is a fail, because customers are asked to visit an address they cannot read.

**Kind of business not shown.** The first site again, without the "we come to you" line and with nobody to ask.

```
Business name: pass.
Public address: could not measure.
Way to reach you: pass.
```

Check 2 is could not measure. Ask the owner whether customers visit, then grade it.
