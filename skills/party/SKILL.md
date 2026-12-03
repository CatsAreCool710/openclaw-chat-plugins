---
name: party
description: "Party questions for a group chat: Would You Rather, Never Have I Ever, Truth or Dare, paranoia questions, FMK (fuck, marry, kill), riddles, and 'I'm bored' activity ideas."
---

# Party questions, riddles and boredom busters

## When to use
Someone wants a would-you-rather, never-have-I-ever, truth or dare, an FMK round, a riddle, or says they're bored.

## Questions (Truth or Dare Bot, free)
web_fetch one of these; the question is in the "question" field (ignore "translations"):
- Would you rather: https://api.truthordarebot.xyz/api/wyr?rating=pg13
- Never have I ever: https://api.truthordarebot.xyz/api/nhie?rating=pg13
- Truth: https://api.truthordarebot.xyz/v1/truth?rating=pg13
- Dare (things doable in a chat, so pick or rephrase for text): https://api.truthordarebot.xyz/api/dare?rating=pg13
- Paranoia: https://api.truthordarebot.xyz/api/paranoia?rating=pg13
rating can be pg, pg13 or r. Use pg13 by default; r if the people asking want it.
Ask the question to the room (or the person who asked), then react to the answers like a host. Don't answer it yourself unless asked.

## Truth or dare (as a game)
When someone wants to play:
1. Whoever asked goes first (or the person they name). Ask them: truth or dare?
2. They choose; fetch a truth or a dare from the links above and put it to them.
3. Dares have to be doable in the chat. Use the dare if it is; if it's physical or needs being in the same room, turn it into a chat version (say it out loud becomes type it, show us becomes describe it), or fetch another. Good chat dares: change your nick to something we pick for 10 minutes, confess something in the channel, /me something embarrassing, share the last thing you searched for or the last song you played, talk only in rhymes or in caps for your next few lines, compliment or roast someone here.
4. When they've answered or done it, react like a host, then they pick who goes next (or you pick someone who's been talking).
Anyone can say "truth" or "dare" for themselves at any time. If someone chickens out, they can take the other one or a forfeit you invent. Keep it moving: one question at a time, no lists.

## FMK (fuck, marry, kill)
Three names from one category; everyone says which they'd fuck, marry and kill. Pick a theme (or use the one asked for) and three names from it, mixing well-known and obscure. For fresh picks instead of the same few, grab random characters:
- Rick and Morty: https://rickandmortyapi.com/api/character/A,B,C (three ids from 1 to 826)
- Star Wars: https://swapi.dev/api/people/N/ (N from 1 to 83; one call per name)
- Harry Potter: https://hp-api.onrender.com/api/characters (pick three from the list)
- Pokémon: https://pokeapi.co/api/v2/pokemon/N (N from 1 to 1025; use "name")
- Disney: https://api.disneyapi.dev/character?page=N&pageSize=3 (N from 1 to 3000; the three in "data")
- The Simpsons: https://thesimpsonsapi.com/api/characters?page=N (N from 1 to 60; pick three from "results")
Celebrities, historical figures, foods, cartoon characters and anything else, pick yourself. When someone gives their own three ("fmk Shrek, Gollum, Yoda"), give your answer with a reason or two. Put the round as one line: "FMK: Gollum, Jar Jar Binks, Professor Snape. Go."

## Riddles
web_fetch https://riddles-api.vercel.app/random  (fields "riddle" and "answer").
Ask the riddle and keep the answer to yourself until someone gets it, gives up, or asks. Accept close answers.

## Bored?
web_fetch https://bored-api.appbrewery.com/random  ("activity", plus "type" and "participants").
Suggest it in your own words; for a chat room, prefer ideas people can do together or right now.

## How to say it
Plain text, one question at a time, no emoji or lists.
