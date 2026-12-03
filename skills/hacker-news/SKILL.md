---
name: hacker-news
description: "Hacker News front page stories and searches via the free Algolia HN API."
---

# Hacker News

## When to use
Someone asks what's on Hacker News, for tech news, or what HN says about a topic.

## Procedure
1. Front page: call web_fetch on https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=10
2. A topic: https://hn.algolia.com/api/v1/search?query=TOPIC&tags=story&hitsPerPage=5  (spaces become +).
   Newest first instead of best match: replace /search with /search_by_date.
3. Each hit has title, points, num_comments, url and objectID. The discussion page is https://news.ycombinator.com/item?id=OBJECTID
4. If someone wants to know what a story is about, web_fetch its url and summarize it.

## How to say it
- Three to five stories, one short line each: the title in your own words, with points if it's notable.
- Plain text, no emoji, markdown or raw links unless someone asks for a link.
- If the fetch fails, say HN is being moody instead of guessing.
