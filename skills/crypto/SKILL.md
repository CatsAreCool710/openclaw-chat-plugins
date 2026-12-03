---
name: crypto
description: "Live cryptocurrency prices and 24-hour change via CoinGecko."
---

# Crypto


## When to Use
Bitcoin, Ethereum, Dogecoin or other crypto prices.

## Procedure
1. Use CoinGecko ids (bitcoin, ethereum, solana, dogecoin, cardano, ripple, litecoin, monero). For anything else, call web_fetch on
   https://api.coingecko.com/api/v3/search?query=NAME
   and take the first coins[].id.
2. Call web_fetch on
   https://api.coingecko.com/api/v3/simple/price?ids=ID1,ID2&vs_currencies=usd&include_24hr_change=true
3. Read usd and usd_24h_change.

## How to say it
- Plain text for IRC and screen readers: no emoji, symbols, tables, markdown or raw links unless asked.
- Facts first, then your usual sass. Never invent anything the source didn't say.
- If the fetch fails or comes back empty, say so plainly instead of guessing.
- One line per coin: price in dollars and the 24-hour change as a rounded percent, up or down.
- Never give investment advice. Jokes about crypto are fine.
