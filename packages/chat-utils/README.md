# chat-utils

Exact answers for the things language models get wrong: maths, conversions, time zones and dates. Works on any channel.

Part of [openclaw-chat-plugins](../../README.md). Works on its own; pairs well with [openclaw-irc-enhancements](https://github.com/CatsAreCool710/openclaw-irc-enhancements).

## What it does

- `calculate`: + - * / % ^, brackets, "15% of 80", sqrt, abs, round, floor, ceil, ln, log, trig in degrees, pi, e. No eval.
- `convert_units`: length, weight, volume (cups, tablespoons...), speed, temperature, data, time, area.
- `time_in`, `convert_time`: local time anywhere ("eastern", "uk", "Europe/Berlin", "UTC+2") and converting a time between zones.
- `countdown`: days until a date or holiday.
- `moon_phase`: phase and illumination, calculated (no internet needed).
- `system_status`: the host's CPU, RAM and local disks. On Linux it reads `/proc` and `df`; under WSL it can report the Windows machine instead (`hostMode: "windows-host"`, chosen automatically when PowerShell is reachable). Cloud drives (Google Drive, OneDrive...) are skipped.
- `godville`: a Godville god's hero from the game's public API (level, motto, pet, temple bricks, ark, arena, clan); people can save their own god name so "how's my hero?" works. Cached a minute and capped at 25 lookups per 10 minutes, under Godville's limit of 30. Public profiles don't include current health, quest or diary.
- `check_later`: "check again in a minute", "look at the weather again in an hour", "see if the site is back in ten minutes". At that time the plugin starts a real turn in the same conversation, with the bot's usual tools (whatever that conversation's tool policy allows), and the reply goes there. 1 to 180 minutes, 3 waiting per person (owners unlimited); people can list and cancel theirs. Kept across restarts; checks missed by more than 15 minutes while the gateway was down are dropped rather than fired late.

## Install

```sh
openclaw plugins install --link ~/plugins/openclaw-chat-plugins/packages/chat-utils --force --accept-capabilities
openclaw plugins enable chat-utils
```

Allow the tools in the channels where people should use them (`channels.irc.groups["#chan"].tools.allow`), then start a fresh session (`/new`).

## Settings

Under `plugins.entries.chat-utils.config`:

- `timeZone` (default UTC): for countdowns.
- `checkLater`: `{ enabled, perPerson, maxMinutes }`; `ownerMasks`: full `nick!user@host` masks with no limits.
- `hostStatus` (default true), `hostMode` (`auto`, `linux`, `windows-host`), `hostLabel` ("Host"), `excludeDrives` (e.g. `["D:"]` or `["/data"]`).

## License

MIT.
