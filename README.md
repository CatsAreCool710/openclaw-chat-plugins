# openclaw-chat-plugins

Plugins and skills that make an [OpenClaw](https://openclaw.ai) bot good company in a chat channel, especially on IRC and for people using screen readers. Each plugin installs and works on its own; together with [openclaw-irc-enhancements](https://github.com/CatsAreCool710/openclaw-irc-enhancements) (the IRC side: conversation gate, channel log, reminders, presence, privacy) they make a full channel bot.

| Plugin | What it adds | Channels |
| --- | --- | --- |
| [chat-games](packages/chat-games) | Dice and random picks, magic 8-ball, fortunes, trivia with lasting scores and streaks, hangman, wordle, unscramble, polls | Any (best on IRC) |
| [chat-utils](packages/chat-utils) | Calculator, unit and time-zone conversion, countdowns, moon phase, host CPU/RAM/disk | Any |
| [chat-links](packages/chat-links) | Page titles and YouTube titles for links people share (fetched safely), YouTube transcripts | Any |
| [chat-notes](packages/chat-notes) | Remember and forget facts about people, shown to the model every turn; "what do you know about me" | Any |

Plus [skills](skills): weather; aurora, earthquakes and US weather alerts; sun, moon, air quality and tides; space; news; Wikipedia; dictionary and Urban Dictionary; wordplay and jokes; funny real-life stories (FML, Not Always Right); party questions (would you rather, never have I ever, truth or dare, FMK), riddles and boredom busters; dad jokes, xkcd, quotes, advice and animal facts; video games (Steam, deals, Pokémon); places and driving distances; internet radio, iTunes and free Gutenberg books; Linux and Android extras (end-of-life dates, F-Droid, ArchWiki, package versions); rocket launches; packaged food; Wiktionary and Wikidata; accessibility news (NVDA, Orca, JAWS, app accessibility); Android; Linux and developer lookups; music, TV and books; recipes and drinks; public holidays; stocks; sports; crypto; currency; on this day; Hacker News; trivia; summarize.

All free services, no API keys.

The channel log, reminders, birthdays, owner reports and Honcho identity mapping that used to be here as `irc-channel-log`, `irc-helper-bot` and `honcho-irc-identity` are now part of [openclaw-irc-enhancements](https://github.com/CatsAreCool710/openclaw-irc-enhancements).

## Requirements

- OpenClaw 2026.11 or newer.
- Node 24 or newer (the one that runs OpenClaw).
- Recommended: [openclaw-irc-enhancements](https://github.com/CatsAreCool710/openclaw-irc-enhancements) for IRC (so the bot answers like a person and game answers, votes and waiting messages get through), and a web search provider (the key-free DuckDuckGo plugin is fine) for the skills.

## Install

As the user that runs the gateway:

```sh
git clone https://github.com/CatsAreCool710/openclaw-chat-plugins.git ~/plugins/openclaw-chat-plugins
cd ~/plugins/openclaw-chat-plugins
# install the plugins you want, for example:
for p in chat-games chat-utils chat-links chat-notes; do
  openclaw plugins install --link "$PWD/packages/$p" --force --accept-capabilities
  openclaw plugins enable "$p"
done
```

`--force` is because they come from a local folder rather than ClawHub, and `--accept-capabilities` approves the tools and hooks they register. OpenClaw refuses plugins in world-writable folders; a normal `git clone` is fine.

Plugins that read the conversation (chat-links, chat-notes) need conversation access:

```sh
openclaw config set plugins.entries.chat-links.hooks.allowConversationAccess true --strict-json
openclaw config set plugins.entries.chat-notes.hooks.allowConversationAccess true --strict-json
```

Then allow the tools in each channel where people should use them. On IRC, that's the channel's tool list, for example:

```sh
openclaw config set 'channels.irc.groups["#yourchannel"].tools.allow' \
  '["web_search","web_fetch","skills_read","random","trivia_ask","trivia_answer","trivia_reveal","trivia_scores","calculate"]' --strict-json
```

Each plugin's README lists its tools. Start a fresh session (`/new`) so the bot sees them.

### Skills

Copy the skills you want into your agent's workspace and allow them per channel:

```sh
cp -r skills/weather skills/wordplay ~/.openclaw/workspace/skills/
openclaw config set 'channels.irc.groups["#yourchannel"].skills' '["weather","wordplay"]' --strict-json
```

Skills that need the owners' home location (weather, sky, aurora-quakes-alerts) read it from your `USER.md`: put the place, latitude, longitude and time zone there.

## How they fit together

- **Per channel.** Games and polls keep separate state for every channel, and the bot can be in several. Each plugin has a `channels` setting to switch automatic features off in one channel, for example `{ "#support": { "trivia": false } }`; tools are allowed or not per channel in OpenClaw's own `channels.irc.groups[...].tools`.
- **With irc-enhancements.** chat-games registers with its pass-through, so plain answers, guesses and votes reach the bot without its name. Without it, everything still works when people name the bot.
- **The helper nick speaks for the others.** When irc-enhancements has a helper nick, chat-games announces poll results through it.
- **Forget me.** When someone asks irc-enhancements to forget them, chat-notes deletes notes about them and chat-games drops their scores.
- **Owners.** Plugins treat OpenClaw's owner flag (`commands.ownerAllowFrom`) as owner, plus any `ownerMasks` (full `nick!user@host`) you configure.
- **Persona.** The tool habits that make these work well are in the [persona guide](https://github.com/CatsAreCool710/openclaw-irc-enhancements/blob/main/docs/persona.md).

## Privacy and safety

- Data stays on your machine, under `~/.openclaw/plugin-data/<plugin>/` (or `dataDir`).
- chat-links only fetches public web addresses on ports 80 and 443; internal, private and loopback addresses are refused, including after redirects.
- about_me only ever shows the person asking.

## Development

```sh
sh scripts/test-all.sh        # all tests (plain node, no OpenClaw needed)
node scripts/sync-shared.mjs  # after editing packages/shared.js
```

## License

MIT. See [LICENSE](LICENSE).
