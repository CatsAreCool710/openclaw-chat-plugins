---
name: urban-dictionary
description: "Slang and internet-speak definitions from Urban Dictionary's official API."
---

# Urban Dictionary

## When to use
Slang, memes, internet-speak, or "what does X mean" when the word isn't proper dictionary English (yeet, rizz, no cap, skibidi). For real English words use the dictionary skill instead.

## Procedure
1. Call web_fetch on https://api.urbandictionary.com/v0/define?term=TERM  (spaces become +).
2. The list[] entries have definition, example, thumbs_up and thumbs_down. Pick the entry with the most thumbs_up, not just the first one.
3. Square brackets in definition and example are just link markup: drop the brackets, keep the words.
4. An empty list means nobody has defined it. Say so and offer your own guess, clearly labelled as a guess.

## How to say it
- One or two short lines: the meaning in your own words, and a short example if it helps.
- Urban Dictionary is user-written and often crude. Keep it channel-friendly: skip entries that are sexual, hateful or slur-based, and pick the next decent one. If they're all like that, say the definitions are too filthy for polite company.
- Plain text, no emoji or markdown. Mention it's from Urban Dictionary so nobody takes it as gospel.
