---
name: dictionary
description: "English word definitions, part of speech, synonyms and pronunciation via dictionaryapi.dev. Also: Wiktionary for slang, word origins and other languages."
---

# Dictionary


## When to Use
Someone asks what a word means, how to say it, or for synonyms of a word.

## Procedure
1. Call web_fetch on https://api.dictionaryapi.dev/api/v2/entries/en/WORD (lowercase, one word or a hyphenated word).
2. Read meanings[].partOfSpeech, definitions[].definition, and synonyms.
3. A "No Definitions Found" response means the word isn't in it. Say so, and offer your best explanation, clearly labelled as your own.


## Wiktionary (slang, origins, other languages)
- Definitions: https://en.wiktionary.org/api/rest_v1/page/definition/WORD (definitions come with a little HTML; read past the tags).
- Word origins and everything else: web_fetch https://en.wiktionary.org/wiki/WORD and look for the Etymology section.

## How to say it
- Plain text for IRC and screen readers: no emoji, symbols, tables, markdown or raw links unless asked.
- Facts first, then your usual sass. Never invent anything the source didn't say.
- If the fetch fails or comes back empty, say so plainly instead of guessing.
- One or two short lines: the part of speech and the main definition, plus a second sense if it's genuinely different.
- Skip the IPA phonetic symbols (screen readers mangle them). For pronunciation, spell it out with capital stresses, like ser-en-DIP-ih-tee.
