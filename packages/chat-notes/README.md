# chat-notes

Simple memory a whole channel can use. People tell the bot something about themselves (where they live, their time zone, their pets) and it's saved as a one-line note that the model sees every turn.

Part of [openclaw-chat-plugins](../../README.md). Works on its own; pairs well with [openclaw-irc-enhancements](https://github.com/CatsAreCool710/openclaw-irc-enhancements).

## What it does

- `remember`: save one short fact about a person. Anyone can save facts about themselves; owners can save about anyone. Capped at 200 characters, 6 per person per hour, newest 80 kept.
- `forget`: remove notes; people can remove notes about themselves or that they added, owners any.
- `about_me`: what the bot knows about the person asking (their notes, and Honcho's observations if configured). Never about anyone else.

## Install

```sh
openclaw plugins install --link ~/plugins/openclaw-chat-plugins/packages/chat-notes --force --accept-capabilities
openclaw plugins enable chat-notes
```

This plugin reads the conversation, so it needs:

```sh
openclaw config set plugins.entries.chat-notes.hooks.allowConversationAccess true --strict-json
```

Allow the tools in the channels where people should use them (`channels.irc.groups["#chan"].tools.allow`), then start a fresh session (`/new`).

## Settings

Under `plugins.entries.chat-notes.config`:

- `notesFile` (default the workspace's `memory/remembered.md`), `maxNotes` (80), `perPersonPerHour` (6), `ownerMasks`.
- `honchoUrl`, `honchoWorkspace`, `honchoApiKey`, `honchoPeersFile`: to include [Honcho](https://honcho.dev)'s observations in about_me.

## License

MIT.
