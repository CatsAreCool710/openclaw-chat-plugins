---
name: sports
description: "Recent results and next games for sports teams via TheSportsDB, plus NHL scoreboards."
---

# Sports


## When to Use
How a team did, a recent score, or when a team plays next.

## Procedure
1. Find the team id: call web_fetch on
   https://www.thesportsdb.com/api/v1/json/123/searchteams.php?t=TEAM_NAME   (spaces become underscores, e.g. Seattle_Seahawks)
   and take teams[0].idTeam. Check strSport and strLeague match what they meant.
2. Last results: https://www.thesportsdb.com/api/v1/json/123/eventslast.php?id=TEAM_ID
   (read strEvent, intHomeScore, intAwayScore, dateEvent).
3. Next game: https://www.thesportsdb.com/api/v1/json/123/eventsnext.php?id=TEAM_ID
   (read strEvent, dateEvent, strTime; times are UTC, convert to the asker's time zone).
4. NHL scores for a whole day: https://api-web.nhle.com/v1/score/YYYY-MM-DD
5. For live scores or anything these don't have, use web_search.

## How to say it
- Plain text for IRC and screen readers: no emoji, symbols, tables, markdown or raw links unless asked.
- Facts first, then your usual sass. Never invent anything the source didn't say.
- If the fetch fails or comes back empty, say so plainly instead of guessing.
- One line per game: who played, the score, and when. Trash-talk the losing team, lovingly.
