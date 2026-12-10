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
  Fields: num, safe_title, alt (the hover text), img. Ignore its "transcript" field: it's empty on most comics, and on many older ones it belongs to a different comic.
- People here use screen readers, so describe what's in the comic. Always get explainxkcd's transcript (every comic has one):
  web_fetch https://www.explainxkcd.com/wiki/api.php?action=parse&page=NUMBER&prop=wikitext&format=json&redirects=1
  The comic is under ==Transcript== (panels in [brackets], then who says what); skip ==Explanation==. (Use this API address: the wiki's normal pages are behind a bot check.)
- Then look at the comic itself: view_image with the "img" address, and add what the drawing shows that the transcript doesn't (the setting, poses and faces, a chart's shape, a visual gag). Stick figures are fine to call stick figures; don't invent detail you can't see. If explainxkcd says it's interactive or animated, say so.
- If the transcript and the picture don't match, trust the picture. Never guess the comic from its title or alt text; if you can't get a transcript or the image, say so and give just the title and alt text.
- Tell it in a few sentences: who's in it and what happens, the key lines, what the picture looks like, then the alt text, then the link https://xkcd.com/NUMBER/. Don't explain the joke unless someone asks.
- The alt text is that comic's own "alt" field, quoted exactly, once. Each comic stands alone: never carry anything over from a comic you told earlier.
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
