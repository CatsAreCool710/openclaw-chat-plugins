---
name: currency
description: "Currency conversion with daily European Central Bank rates via frankfurter.dev."
---

# Currency


## When to Use
Converting money between currencies, or asking an exchange rate.

## Procedure
1. Use three-letter codes: USD, EUR, GBP, CAD, AUD, JPY, MXN, CHF, SEK and so on.
2. Call web_fetch on
   https://api.frankfurter.dev/v1/latest?amount=AMOUNT&base=FROM&symbols=TO
   for example https://api.frankfurter.dev/v1/latest?amount=50&base=EUR&symbols=USD
3. Read rates.TO. The date field is the rate date. Rates update once per business day and don't cover crypto (use the crypto skill).

## How to say it
- Plain text for IRC and screen readers: no emoji, symbols, tables, markdown or raw links unless asked.
- Facts first, then your usual sass. Never invent anything the source didn't say.
- If the fetch fails or comes back empty, say so plainly instead of guessing.
- One line: "50 euros is about 54.47 US dollars, at today's ECB rate." Round sensibly.
