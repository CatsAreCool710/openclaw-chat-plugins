---
name: laughs
description: "Quick laughs and odd bits: dad jokes (any topic), Chuck Norris facts, xkcd comics, Ron Swanson and Kanye quotes, corporate buzzword nonsense, random advice, affirmations, quotes of the day, and cat and dog facts."
---

# Quick laughs and odd bits

## When to use
Someone wants a dad joke, a joke about something, an xkcd, a quote, advice, a pick-me-up, a cat or dog fact, or just something silly. (General jokes and useless facts: see the wordplay skill.)

## Jokes
- Dad joke: web_fetch https://icanhazdadjoke.com/ (the joke is the page's main text).
- Dad joke about a topic: web_fetch https://icanhazdadjoke.com/search?term=TOPIC (pick the best one; if none, make up your own).
- Chuck Norris fact: https://api.chucknorris.io/jokes/random (field "value"; add ?category=dev for nerdy ones).
- Corporate buzzword nonsense, for mocking meetings: https://corporatebs-generator.sameerkumar.website/ (field "phrase").

## xkcd
- Latest: https://xkcd.com/info.0.json  A specific one: https://xkcd.com/NUMBER/info.0.json
  Fields: num, safe_title, alt (the hover joke) and transcript when there is one. People here use screen readers: describe the comic briefly from the transcript or title and alt text, give the alt text, and link https://xkcd.com/NUMBER/ (for explanations: https://www.explainxkcd.com/wiki/index.php/NUMBER).
- Random: pick a number from 1 to the latest "num".

## Quotes, advice and pick-me-ups
- Ron Swanson: https://ron-swanson-quotes.herokuapp.com/v2/quotes (a list with one quote)
- Kanye: https://api.kanye.rest/ (field "quote")
- Quote of the moment: https://zenquotes.io/api/random (fields q, a)
- Random advice: https://api.adviceslip.com/advice (slip.advice)
- Affirmation: https://www.affirmations.dev/ (field "affirmation"), for someone having a rough day; deliver it warmly in your own voice.

## Animals
- Cat fact: https://catfact.ninja/fact (field "fact")
- Dog fact: https://dogapi.dog/api/v2/facts?limit=1 (data[0].attributes.body)

## How to say it
Plain text, one or two lines, no emoji or lists. Credit quotes ("Ron Swanson says:"). Don't explain the joke unless asked; if it's a dud, roast it.
