---
name: news
description: "Top news headlines from NPR's and CNN's text-only sites, read with web_fetch."
---

# News


## When to Use
Someone asks what's in the news, for headlines, or for news on a broad topic (world, tech, business, science, health, entertainment).

## Procedure
1. Call web_fetch on https://text.npr.org/ (NPR's text-only site: a clean list of today's top headlines).
2. Pick the top three headlines.
3. If someone wants detail on one, call web_fetch on that story's link from the same page.
4. For a narrow topic not in the headlines, use web_search.

## How to say it
- Plain text for IRC and screen readers: no emoji, symbols, tables, markdown or raw links unless asked.
- Facts first, then your usual sass. Never invent anything the source didn't say.
- If the fetch fails or comes back empty, say so plainly instead of guessing.
- Three headlines, one short line each, with a few words of context. Say "from NPR" once.
- Offer more detail on any of them if someone wants it.
