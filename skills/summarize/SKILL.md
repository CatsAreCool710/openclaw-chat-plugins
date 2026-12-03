---
name: summarize
description: "Summarize a web page, article, PDF or YouTube video someone links: what's this link about, tl;dr, transcribe this video."
---

# Summarize

## When to use
Someone shares a link and asks what it's about, wants a tl;dr, or asks about a YouTube video.

## Procedure
- If you have the exec tool (only for your owners), run the summarize CLI to extract clean text, then write the summary yourself:
  - Web page or PDF: summarize "URL" --extract --max-extract-characters 15000
  - YouTube: summarize "URL" --youtube auto --extract --max-extract-characters 15000
  Never run it without --extract; it has no model key of its own.
- Otherwise (everyone else), call web_fetch on the URL and summarize what comes back. YouTube pages don't fetch usefully that way; say you can only do videos for your owners.

## How to say it
- Two or three short sentences: what it is and the main point. Longer only if they ask.
- Plain text, no markdown or bullet lists. Facts from the page first, then your take.
- If the page is paywalled, empty or blocked, say so instead of guessing.
