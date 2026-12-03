---
name: wikipedia
description: "Short, accurate summaries of people, places, things and events from Wikipedia. Also: Wikidata for exact facts (dates, members, populations)."
---

# Wikipedia


## When to Use
"Who is", "what is", "tell me about" questions about a real person, place, thing, organization or event.

## Procedure
1. If you know the exact article title, call web_fetch on
   https://en.wikipedia.org/api/rest_v1/page/summary/TITLE   (spaces become underscores)
2. If you're not sure of the title, first call web_fetch on
   https://en.wikipedia.org/w/api.php?action=opensearch&search=SEARCH+TERMS&limit=3&format=json
   and use the best matching title from the second list, then do step 1.
3. Use the "extract" field. "type": "disambiguation" means the name is ambiguous: ask which one they mean.


## Wikidata (exact facts)
- Find the item: https://www.wikidata.org/w/api.php?action=wbsearchentities&search=NAME&language=en&type=item&format=json&limit=3
  (read each result's description to pick the right one, e.g. the band, not the film).
- Its facts: https://www.wikidata.org/wiki/Special:EntityData/QID.json (claims are coded; P569 birth date, P570 death date, P571 founded,
  P527 members, P1082 population, P856 website). When it gets fiddly, the Wikipedia summary is usually enough.

## How to say it
- Plain text for IRC and screen readers: no emoji, symbols, tables, markdown or raw links unless asked.
- Facts first, then your usual sass. Never invent anything the source didn't say.
- If the fetch fails or comes back empty, say so plainly instead of guessing.
- Two short sentences from the extract, in your own words. Mention it's from Wikipedia if it matters.
