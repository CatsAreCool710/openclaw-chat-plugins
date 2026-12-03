---
name: on-this-day
description: "Historical events, births and deaths for today's date or any date, from Wikipedia's on-this-day lists."
---

# On This Day


## When to Use
"What happened today in history", "on this day", famous birthdays or deaths for a date.

## Procedure
1. Get the date from the timestamp on the person's message unless they name another date.
2. Call web_fetch on one of these (month and day as plain numbers, no leading zero):
   - Events: https://byabbe.se/on-this-day/MONTH/DAY/events.json
   - Births: https://byabbe.se/on-this-day/MONTH/DAY/births.json
   - Deaths: https://byabbe.se/on-this-day/MONTH/DAY/deaths.json
3. Each entry has a year and a description. Pick the most interesting or fun ones, not just the oldest.

## How to say it
- Plain text for IRC and screen readers: no emoji, symbols, tables, markdown or raw links unless asked.
- Facts first, then your usual sass. Never invent anything the source didn't say.
- If the fetch fails or comes back empty, say so plainly instead of guessing.
- One to three items, each one short line starting with the year.
