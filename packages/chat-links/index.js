// chat-links: when a message that reaches the bot contains links, look up what they are and add a
// short note to the prompt: YouTube title and channel (via YouTube's oEmbed), or any web page's
// title and description (fetched safely: public addresses on ports 80/443 only). Plus a
// youtube_transcript tool that reads a video's captions. Works on any channel.
import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { YouTube, youtubeIds } from "./lib/links.js";
import { linkNote, urlsIn } from "./lib/linkinfo.js";
import { chanOf, featureOn, nickOf, noteLinkTitle } from "./lib/util.js";

const ID = "chat-links";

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
  description: "Page titles and YouTube titles for links people share, and YouTube transcripts.",
  register(api) {
    const log = api.logger ?? console;
    const cfg = api.pluginConfig ?? {};
    const localSummarize = path.join(os.homedir(), ".local", "bin", "summarize");
    const yt = new YouTube({ summarizeBin: cfg.summarizeBin || (fs.existsSync(localSummarize) ? localSummarize : "summarize"),
      perUserPerHour: cfg.transcriptsPerHour ?? 8 });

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
        const r = await yt.transcript(String(p?.url ?? ""), { isAdmin: tctx?.senderIsOwner === true, nick: nickOf(tctx?.requesterSenderId) });
        return { content: [{ type: "text", text: r.message }], details: { ok: r.ok } };
      },
    }), { names: ["youtube_transcript"] });

    log.info?.(`${ID}: ready`);
  },
});
