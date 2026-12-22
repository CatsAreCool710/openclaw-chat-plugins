// chat-links: when a message that reaches the bot contains links, look up what they are and add a
// short note to the prompt: YouTube title and channel (via YouTube's oEmbed), or any web page's
// title and description (fetched safely: public addresses on ports 80/443 only). Plus a
// youtube_transcript tool that reads a video's captions. Works on any channel.
import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { YouTube, youtubeIds } from "./lib/links.js";
import { linkInfo, linkNote, urlsIn } from "./lib/linkinfo.js";
import { Whisper } from "./lib/whisper.js";
// captions that are mostly [Music] / [Applause] markers aren't a transcript
const mostlyMusic = (t) => { const tags = (String(t).match(/\[(?:music|applause|laughter|instrumental)\]|♪/gi) ?? []).length; const words = String(t).split(/\s+/).length; return tags * 8 > words; };
import { chanOf, featureOn, nickOf, noteLinkTitle } from "./lib/util.js";

const ID = "chat-links";
// Lets irc-enhancements' link history look up titles of links nobody asked the bot about.
const LOOKUP_TITLE = Symbol.for("openclaw.chat-links.lookupTitle");

// The user message of this turn, from the prompt build event (text of the latest user input).
function latestText(event) {
  const p = event?.prompt;
  if (typeof p === "string") return p.slice(-4000);
  const msgs = event?.messages ?? [];
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i]?.role === "user") {
    const c = msgs[i].content;
    return typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => x?.text ?? "").join(" ") : "";
  }
  return "";
}

export default definePluginEntry({
  id: ID,
  name: "Chat Links",
  description: "Page titles and YouTube titles for links people share, YouTube transcripts, and speech-to-text for audio and video links.",
  register(api) {
    const log = api.logger ?? console;
    const cfg = api.pluginConfig ?? {};
    const localSummarize = path.join(os.homedir(), ".local", "bin", "summarize");
    const yt = new YouTube({ summarizeBin: cfg.summarizeBin || (fs.existsSync(localSummarize) ? localSummarize : "summarize"),
      perUserPerHour: cfg.transcriptsPerHour ?? 8 });
    const wcfg = cfg.whisper ?? {};
    const whisper = wcfg.enabled === false ? null : new Whisper({ baseUrl: wcfg.baseUrl, model: wcfg.model, ytdlpBin: wcfg.ytdlpBin,
      maxMinutes: wcfg.maxMinutes, perUserPerHour: wcfg.perUserPerHour, ffmpegBin: wcfg.ffmpegBin,
      // the cloud listener (OpenRouter) unless switched off; Demucs for songs where it's installed
      cloudKey: wcfg.cloud === false ? "" : (process.env[wcfg.cloudKeyEnv ?? "OPENROUTER_API_KEY"] ?? ""), cloudModel: wcfg.cloudModel, cloudMaxMinutes: wcfg.cloudMaxMinutes,
      demucsPython: wcfg.demucsPython ?? (fs.existsSync(path.join(os.homedir(), ".local/share/demucs/bin/python")) ? path.join(os.homedir(), ".local/share/demucs/bin/python") : ""),
      demucsModel: wcfg.demucsModel, demucsDevice: wcfg.demucsDevice, songModel: wcfg.songModel,
      // full transcripts saved for a web page that serves them (transcriptUrl + "/" + id)
      transcriptDir: wcfg.transcriptUrl ? (wcfg.transcriptDir ?? path.join(os.homedir(), ".openclaw/plugin-data/chat-links/transcripts")) : "",
      transcriptUrl: wcfg.transcriptUrl ?? "", transcriptDays: wcfg.transcriptDays });

    // same safe lookups as the prompt notes: YouTube's oEmbed, or a public page's title
    globalThis[LOOKUP_TITLE] = async (url) => {
      const id = youtubeIds(String(url ?? ""))[0];
      if (id) { const i = await yt.info(id).catch(() => null); return i ? `${i.title}, by ${i.channel || "unknown channel"} (YouTube)` : ""; }
      const i = await linkInfo(String(url ?? "")).catch(() => null);
      return i?.title ? (i.site && !i.title.includes(i.site) ? `${i.title} (${i.site})` : i.title) : "";
    };

    api.on("before_prompt_build", async (event, ctx) => {
      const chan = chanOf(ctx?.sessionKey) || String(ctx?.sessionKey ?? "");
      const text = latestText(event);
      if (!text || !/https?:\/\/|youtu\.?be/i.test(text)) return;
      const who = nickOf(ctx?.senderId) || "Someone";
      const notes = [];
      const onTitle = noteLinkTitle; // shared with irc-enhancements' link history, if installed
      if (featureOn(cfg, chan, "youtube") && youtubeIds(text).length) notes.push(yt.noteFor(who, text, { onTitle }).catch(() => ""));
      if (featureOn(cfg, chan, "links") && urlsIn(text).length) notes.push(linkNote(who, text, { onTitle }).catch(() => ""));
      const got = (await Promise.all(notes)).filter(Boolean);
      return got.length ? { appendContext: got.join("\n") } : undefined;
    });

    if (cfg.transcripts !== false) api.registerTool((tctx) => ({
      name: "youtube_transcript",
      description: "Get a YouTube video's description and spoken transcript (captions), to know what's said in a video someone shared. Takes 10-30 seconds.",
      parameters: { type: "object", additionalProperties: false, properties: { url: { type: "string", description: "YouTube link or 11-character video id" } }, required: ["url"] },
      async execute(_id, p) {
        const who = { isAdmin: tctx?.senderIsOwner === true, nick: nickOf(tctx?.requesterSenderId), unlisted: !chanOf(tctx?.sessionKey) };
        const r = await yt.transcript(String(p?.url ?? ""), who);
        if (r.ok && r.noCaptions && whisper) {
          // no captions: listen to it instead
          const w = await whisper.transcribe(r.url, who);
          const desc = r.message.replace(/^No captions on this video; this is only the description\.\n/, "").slice(0, 1500);
          if (w.ok) return { content: [{ type: "text", text: `${w.message}\n\nVideo description:\n${desc}` }], details: { ok: true, whisper: true } };
          // say why listening didn't work either, so it isn't reported as just "no captions"
          return { content: [{ type: "text", text: `No captions, and local Whisper couldn't listen to it either. ${w.message}\nAll there is, the description:\n${desc}` }], details: { ok: true, whisper: false } };
        }
        return { content: [{ type: "text", text: r.message }], details: { ok: r.ok } };
      },
    }), { names: ["youtube_transcript"] });

    if (whisper) api.registerTool((tctx) => ({
      name: "transcribe_audio",
      description: "Transcribe the speech or singing in an audio or video link (podcast episode, SoundCloud, Bandcamp, Vimeo, YouTube, a direct .mp3/.mp4 file, and most video sites). " +
        "A YouTube video's own captions are used when it has them (quick and free); set listen true only when someone says the captions are wrong. Without captions it listens: for a SONG the vocals are separated from the music first; set song true if it's music. " +
        "When there's a link to the full transcript, give that instead of pasting it. from/to transcribe just part of it (\"1:20\" to \"1:45\"). Up to 90 minutes; takes from 30 seconds to a few minutes (songs longer).",
      parameters: { type: "object", additionalProperties: false, properties: {
        url: { type: "string", description: "Link to the audio or video page or file" },
        song: { type: "boolean", description: "true if it's a song (vocals are separated first), false if it's speech; leave out to let the page decide" },
        from: { type: "string", description: "Start of the part to transcribe, like 1:20 (optional)" },
        to: { type: "string", description: "End of the part to transcribe, like 1:45 (optional)" },
        listen: { type: "boolean", description: "true: listen to the audio even if the YouTube video has captions" } }, required: ["url"] },
      async execute(_id, p) {
        const url = String(p?.url ?? "");
        // YouTube's own captions first, where there are any (and they're words, not just [Music])
        if (yt && youtubeIds(url).length && p?.listen !== true && p?.from == null && p?.to == null) {
          const c = await yt.transcript(url, { isAdmin: tctx?.senderIsOwner === true, nick: nickOf(tctx?.requesterSenderId) }).catch(() => null);
          if (c?.ok && !c.noCaptions && !mostlyMusic(c.message))
            return { content: [{ type: "text", text: `From the video's YouTube captions (if they're wrong, ask again with listen true):\n${c.message}` }], details: { ok: true, captions: true } };
        }
        const r = await whisper.transcribe(url, { isAdmin: tctx?.senderIsOwner === true, nick: nickOf(tctx?.requesterSenderId), unlisted: !chanOf(tctx?.sessionKey), // (asked for privately: only people with the link see it)
          song: typeof p?.song === "boolean" ? p.song : null, from: p?.from ?? null, to: p?.to ?? null });
        return { content: [{ type: "text", text: r.message }], details: { ok: r.ok } };
      },
    }), { names: ["transcribe_audio"] });

    log.info?.(`${ID}: ready`);
  },
});
