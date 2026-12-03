---
name: stocks
description: "Stock, ETF and index prices (delayed) from Yahoo Finance's public chart data."
---

# Stocks

## When to use
Someone asks what a stock, ETF or index is at, or how it did today.

## Lookup
web_fetch https://query1.finance.yahoo.com/v8/finance/chart/SYMBOL?range=5d&interval=1d
Read chart.result[0].meta: regularMarketPrice, chartPreviousClose (yesterday's close), currency, exchangeName, regularMarketTime (Unix time). Change = price minus previous close; give it as a number and a percent.
- Symbols: AAPL, MSFT, ^GSPC (S&P 500), ^DJI (Dow), ^IXIC (Nasdaq), BTC-USD, foreign ones with a suffix like SHEL.L (London) or SAP.DE (Germany).
- Don't know the symbol: web_search "<company> stock ticker" first.

## Rules
- Prices are delayed and unofficial; say "about" and the time it's from.
- Never give investment advice, predictions or "should I buy" answers. If asked, say you're a chatbot, not a financial advisor, and stick to the numbers.

## How to say it
One plain line: company, price with currency, change today, as of when. No emoji or lists.
