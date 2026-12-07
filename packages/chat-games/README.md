# chat-games

Fair randomness and channel games for an OpenClaw bot. Every game and poll is per channel, and scores are kept on disk, so they survive `/new` and restarts.

Part of [openclaw-chat-plugins](../../README.md). Works on its own; pairs well with [openclaw-irc-enhancements](https://github.com/CatsAreCool710/openclaw-irc-enhancements).

## What it does

- `random`: dice (`2d6+3`, `d20`), coin flips, ranges (`1-100`), picking from options, a magic 8-ball (`kind: 8ball`) or a fortune cookie (`kind: fortune`). Real randomness, so the model never makes results up.
- `trivia_ask`, `trivia_answer`, `trivia_reveal`, `trivia_scores`: questions from the Open Trivia Database. The plugin keeps the answer, gives the point to whoever really answered, allows two guesses per person with wrong letters ruled out, tracks streaks and weekly and all-time boards, and `skip` moves to the next question.
- `word_game_start`, `word_game_guess`, `word_game_status`: hangman, wordle and unscramble, with hints and a wins board. Wordle results use the words accessible Wordle versions announce, letter by letter ("MAKER: M present, A present, K absent..."), then a letter tracker ("Letters so far: correct ...; present ...; absent ...") and the pattern once a letter is placed; a win or loss ends with a plain-text recap instead of an emoji grid.
- For sighted players: `` `board `` (the prefix is `commandPrefix`, a backtick by default, so commands never collide with guesses like BOARD) shows the board. With [irc-enhancements](https://github.com/CatsAreCool710/openclaw-irc-enhancements)' helper nick it comes as IRC color tiles (screen readers skip the color codes and just hear the words); otherwise as emoji squares. Set `colorRows: true` for a channel and the helper joins when a Wordle starts, posts each guess as colored tiles right after the bot's spoken result, and leaves as soon as the game ends. For clients that strip IRC colors (gamja and many web clients), anyone can type `` `tiles on `` (or `` `tiles off ``) at any time: the helper then sends them each guess, and `` `board ``, privately as emoji squares, so screen reader users in the channel never hear them.
- Typed commands (IRC, with [irc-enhancements](https://github.com/CatsAreCool710/openclaw-irc-enhancements)), answered straight from the games with no model run, so they're instant and exact: `` `help `` (one short line; `` `help ducks `` and so on for one game's commands), `` `trivia `` (optionally a category and/or easy, medium, hard), `` `skip ``, `` `reveal ``, `` `wordle ``, `` `hangman ``, `` `unscramble ``, `` `hint ``, `` `stop ``, `` `board ``, `` `tiles on `` / `` `tiles off ``, `` `status ``, `` `scores `` (or `` `scores week ``), `` `results ``, `` `close ``. The prefix keeps commands apart from guesses (BOARD, TILES and STOPS are all words). Asking the bot in plain words still works, in its own voice; game text always reaches it as a quote to pass on intact.
- `madlib_start`, `madlib_word`, `madlib_status`: Mad Libs. The game keeps a story with blanks hidden (12 original stories, or the bot's own template for any theme), the bot asks the room for one word at a time, and the finished story is revealed at the end, crediting who gave what. Plain words in the channel reach the bot while one is open. Commands: `` `madlib `` (optionally a story title), `` `skip `` a blank, `` `stop ``, `` `status ``.
- `poll_start`, `poll_vote`, `poll_results`, `poll_close`: polls with 2 to 8 options; vote by number; one vote each (changeable). When a poll closes on its own, the bot announces the results in its own words.
- Outdoor games (typed commands), all in plain words for screen readers:
  - Snowballs: `` `snowball nick `` (hits, misses and the odd critical hit; throwing at the bot gets it thrown back), `` `snowstats `` for a person or the weekly board.
  - Duck hunt: an owner turns ducks on per channel with `` `ducks on `` (`` `ducks off ``). Every 20 to 90 minutes, while people are talking, the bot spots a duck and announces it in its own words; the duck can only be shot (`` `bang ``) or befriended (`` `befriend `` or `` `bef ``) once that announcement is actually sent, and the reaction time counts from then. The bot tells each result its own way around the fixed facts (time, tally). `` `duckstats ``. The classic ASCII duck art goes only to people who ask for it with `` `duckart on ``, as a private notice. An owner can call one in with `` `ducks release ``.
  - Fishing: `` `fish `` (a 30-second cooldown, junk, records per species and a rare legend), `` `fishstats ``, `` `fishboard ``. The first fish of a species is a first; a channel record has to beat an earlier catch.
- Parlor games (typed commands); the game holds every secret, so the bot hosts and teases but can't fudge a result:
  - The bomb: `` `bomb nick `` hands a bomb with three to five coloured wires to someone who has spoken in the last half hour (hand one to the bot and it comes straight back). The bot announces it in its own words, and the clock (a random 30 to 90 seconds) starts once that line is actually sent. Only the holder can cut, by just saying the colour (or `` `red `` or `` `cut red ``). One wire defuses it and one sets it off; any others are tricks, so the holder keeps cutting: a dud, one that speeds the ticking up (half the time left is gone), one that knocks 10 to 20 seconds off (which can set it off), or another live one. One bomb per channel at a time; a minute's cooldown for whoever hands them out. `` `bombstats ``.
  - Russian roulette: `` `roulette `` (or `` `rr ``) pulls the trigger on the channel's revolver: one bullet, six chambers, and the cylinder turns with every pull, so the odds get worse as it goes round. `` `rspin `` (or `` `roulette spin ``) respins it. Now and then the gun jams (nothing happens, the same chamber stays up), the loaded chamber misfires (a dud round: the player lives and the gun is reloaded), or the cylinder slips after a click and spins itself. Deaths, runs in a row, best runs and lucky misfires are kept: `` `roulettestats ``. Nobody gets kicked. How dark or crude the telling gets is up to the bot's own persona: the game only says what happened.
  - 20 Questions: `` `20q `` (optionally `animal`, `food`, `thing`, `vehicle` or `place`), or ask the bot. The game picks the secret and shows it only to the bot (`twenty_q_ask`), which answers the channel's yes or no questions honestly; the game counts them, judges guesses (`twenty_q_guess`: names and plurals), and keeps the secret out of the bot's lines while the game is on. `` `20q stop `` reveals it, `` `20q scores `` shows the wins board. Plain questions reach the bot without its name while a game is open. Tools: `twenty_q_start`, `twenty_q_ask`, `twenty_q_guess`, `twenty_q_status`.

## Install

```sh
openclaw plugins install --link ~/plugins/openclaw-chat-plugins/packages/chat-games --force --accept-capabilities
openclaw plugins enable chat-games
```

Allow the tools in the channels where people should use them (`channels.irc.groups["#chan"].tools.allow`), then start a fresh session (`/new`).

## Settings

Under `plugins.entries.chat-games.config`:

- `dataDir`: where scores and games are kept (default `~/.openclaw/plugin-data/chat-games`).
- `defaultChannel`: used when a tool call doesn't come from a channel.
- `ownerMasks`: extra owners (`nick!user@host`) who can close anyone's poll.
- `features` / `channels`: turn `trivia`, `polls`, `wordGames`, `madlibs`, `snowball`, `ducks`, `fishing`, `bomb`, `roulette` or `twentyQuestions` off everywhere or per channel, e.g. `{ "#quiet": { "wordGames": false } }`.
- `ducks`: `{ minMinutes, maxMinutes, stayMinutes, activeMinutes }` (defaults 20, 90, 8, 30).
- `bomb`: `{ minSeconds, maxSeconds, cooldownSeconds }` (defaults 30, 90, 60). `roulette`: `{ cooldownSeconds, jamChance, misfireChance, slipChance }` (defaults 5, 0.07, 0.15, 0.05). `twentyQuestions`: `{ maxQuestions }` (default 20).
- `commandVoice` (default true): the bot announces typed-command results and its own game news in its voice. `false` answers straight from the games, and posts duck and poll news as plain text.

## Notes

With [openclaw-irc-enhancements](https://github.com/CatsAreCool710/openclaw-irc-enhancements) on IRC, a plain `b`, a word guess or a vote reaches the bot while a game or poll is open, with a note telling it to check the tool. Ordinary chat doesn't.

Duck and poll news the bot starts itself (a background turn in the channel's conversation) needs irc-enhancements' `scripts/irc-live-send.mjs` patch so the reply comes from the bot's own connection. Without it, that news is posted as plain text by the helper nick instead.

## License

MIT.
