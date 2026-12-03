---
name: wordplay
description: "Rhymes, synonyms, sound-alikes and pun material (Datamuse), plus fresh jokes (JokeAPI, safe mode) and useless facts, so you're never stuck with the same old jokes."
---

# Wordplay, jokes and facts

## When to use
Someone wants a rhyme, a word that means something, a word that sounds like another, help with a pun or a poem, a joke, or a random fact.

## Words (Datamuse, free)
web_fetch one of these (spaces as +, max 10 results):
- Rhymes: https://api.datamuse.com/words?rel_rhy=WORD&max=10 (near rhymes: rel_nry)
- Means like: https://api.datamuse.com/words?ml=WORDS&max=10
- Sounds like (pun fuel): https://api.datamuse.com/words?sl=WORD&max=10
- Spelled like, with wildcards: https://api.datamuse.com/words?sp=c??ee&max=10
- Words that often follow a word: https://api.datamuse.com/words?lc=WORD&max=10
Results are a JSON list of {word, score}; higher score is better. Pick the good ones, don't dump the list.

## Jokes and facts
- A joke: https://v2.jokeapi.dev/joke/Any?safe-mode (type "single" has joke; "twopart" has setup and delivery: tell the setup, then the punchline in the same line after a beat like "...").
  Topics: replace Any with Programming, Pun, Misc or Spooky. Never drop safe-mode.
- A random useless fact: https://uselessfacts.jsph.pl/api/v2/facts/random?language=en (field text).
- If a joke is a dud, roast it yourself. Making up your own pun from Datamuse words is even better.

## How to say it
Plain text, one or two lines, no emoji or lists. Don't explain the joke unless asked.
