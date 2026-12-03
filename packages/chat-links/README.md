# chat-links

When a message to the bot contains links, this adds a short note to the prompt saying what they are, so the bot can react to the actual page or video.

Part of [openclaw-chat-plugins](../../README.md). Works on its own; pairs well with [openclaw-irc-enhancements](https://github.com/CatsAreCool710/openclaw-irc-enhancements).

## What it does

- Automatic: YouTube links get title and channel (YouTube's own oEmbed); other links get the page title and description.
- `youtube_transcript`: a video's description and captions, through the [summarize](https://www.npmjs.com/package/@steipete/summarize) CLI if installed. 8 per person per hour; owners unlimited.

## Install

```sh
openclaw plugins install --link ~/plugins/openclaw-chat-plugins/packages/chat-links --force --accept-capabilities
openclaw plugins enable chat-links
```

This plugin reads the conversation, so it needs:

```sh
openclaw config set plugins.entries.chat-links.hooks.allowConversationAccess true --strict-json
```

Allow the tools in the channels where people should use them (`channels.irc.groups["#chan"].tools.allow`), then start a fresh session (`/new`).

## Settings

Under `plugins.entries.chat-links.config`:

- `summarizeBin`: path to the summarize CLI (default `~/.local/bin/summarize` or `summarize` on PATH).
- `transcripts` (default true), `transcriptsPerHour` (8).
- `features` / `channels`: switch `links` or `youtube` off everywhere or per channel.

## Notes

Safety: only `http`/`https` on ports 80 and 443; every host is resolved and refused if it's private, loopback, link-local, carrier-grade NAT, multicast or a cloud metadata address, checked again after each redirect, and the connection is pinned to the checked address. Pages are read up to 300 KB with a 5 second limit.

## License

MIT.
