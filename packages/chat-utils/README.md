# chat-utils

Exact answers for the things language models get wrong: maths, conversions, time zones and dates. Works on any channel.

Part of [openclaw-chat-plugins](../../README.md). Works on its own; pairs well with [openclaw-irc-enhancements](https://github.com/CatsAreCool710/openclaw-irc-enhancements).

## What it does

- `calculate`: + - * / % ^, brackets, "15% of 80", sqrt, abs, round, floor, ceil, ln, log, trig in degrees, pi, e. No eval.
- `convert_units`: length, weight, volume (cups, tablespoons...), speed, temperature, data, time, area.
- `time_in`, `convert_time`: local time anywhere ("eastern", "uk", "Europe/Berlin", "UTC+2") and converting a time between zones.
- `countdown`: days until a date or holiday.
- `moon_phase`: phase and illumination, calculated (no internet needed).
- `arch_package`: an Arch Linux package from the official repos and the AUR (also its `-git` version): version, repo, description, dependencies, last update and out-of-date flag; close matches when the name isn't exact. Public archlinux.org and AUR APIs, cached 10 minutes. `arch: false` turns it off.
- `project_news`: by default the latest stable release (or stable tag) and what changed since the stable one before it, with a link to the release notes when the release has real ones. `channel: "dev"` gives the newest beta or RC if it's ahead of stable, and the commits on the main branch that aren't in a stable release yet. Merges, bots and translation updates are left out. Knows NVDA, Orca (GNOME GitLab), eSpeak NG, BRLTTY, Speech Dispatcher, liblouis, RHVoice, Piper, irssi, i3, Emacspeak and TDSR out of the box, plus whatever you add under `projectNews` (below); `owner/repo` means any GitHub project. Cached 10 minutes. `news: false` turns it off.
- `docs_lookup`: offline documentation from a local [kiwix-serve](https://kiwix.org): the Arch Wiki, DevDocs, man pages, or any ZIM you build yourself. Searches by keyword and, when vector indexes are there (`<vectorsDir>/<book>.json` + `.i8`) and a local Ollama embedding model answers, by meaning too; the best page's opening comes with the results. Only talks to the configured server and only reads its `/content/` pages. Off with `docs: { enabled: false }`. What the bot knows about your books comes from a catalog (below).
- `braille`: print to braille and braille back to print through liblouis: UEB grade 1 or 2, EBAE, computer braille or any liblouis table, as Unicode cells, dot numbers (for people without a display) and ASCII braille. Needs liblouis installed; `braille: false` turns it off.
- `system_status`: the host's CPU, RAM, NVIDIA GPU memory (when there is one; `gpu: false` turns it off, `gpuIndex` picks the card) and local disks. On Linux it reads `/proc` and `df`; under WSL it can report the Windows machine instead (`hostMode: "windows-host"`, chosen automatically when PowerShell is reachable). Cloud drives (Google Drive, OneDrive...) are skipped.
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

- `xkcdVision`: a vision model that describes xkcd comics in words; without it the picture itself goes to the bot.
- `timeZone` (default UTC): for countdowns.
- `checkLater`: `{ enabled, perPerson, maxMinutes }`; `ownerMasks`: full `nick!user@host` masks with no limits.
- `hostStatus` (default true), `hostMode` (`auto`, `linux`, `windows-host`), `hostLabel` ("Host"), `excludeDrives` (e.g. `["D:"]` or `["/data"]`).
- `docs`: `{ enabled, baseUrl (default http://127.0.0.1:8890), vectorsDir (default /srv/kiwix/vectors), embedUrl (default http://127.0.0.1:11434), minScore, hints, catalogFile }`.
- `projectNews`: more projects for `project_news`:

  ```json5
  projectNews: {
    gitea: { url: "https://git.example.org", owner: "alice" },   // any of alice's repos, by name
    projects: { myapp: { host: "gitea", repo: "alice/myapp", title: "MyApp" },
                tool: { host: "gitlab", base: "https://gitlab.com", repo: "group/tool", title: "Tool" } },
    aliases: { app: "myapp" },
  }
  ```

### The docs catalog

Out of the box `docs_lookup` knows the common public books: `arch` for the Arch Wiki, `man` for man pages, DevDocs by their names (`python`, `bash`...). To teach it your own ZIMs, point `docs.catalogFile` at a JSON file like this (everything is optional; it adds to the built-in catalog, or replaces it with `"replace": true`):

```json
{
  "toolDescription": "Offline docs; prefer them over web search for the Arch Wiki, man pages, our homelab notes and the NVDA user guide. Ask in plain words.",
  "sourceDescription": "arch, man, homelab, nvda, or a DevDocs name (python, bash...). Empty = everything.",
  "aliases": { "homelab": "homelab_en_docs", "nvda": "nvda_en_docs", "screen readers": ["nvda_en_docs", "orca_en_help"] },
  "named": ["homelab", "nvda"],
  "hints": { "nvda": "nvda", "homelab": "homelab" },
  "show": { "nvda": "NVDA" },
  "instruct": "Instruct: Given a question about software or computers, find the documentation pages that answer it\nQuery: "
}
```

- `aliases`: short names people use for a book (its kiwix name, the part before the date), or several books.
- `named`: words that, said in a question, mean "search that project's books first".
- `hints`: words that add a note to the bot's prompt telling it to try `docs_lookup` (with that source) before the web, and not to take the word for someone's nick. `show` is how to write the name in that note.
- `instruct`: the query prefix for Qwen3-style embedding models.

## License

MIT.
