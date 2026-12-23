// chat-notes: simple, safe memory for a chat bot. Anyone can have it remember a short fact about
// themselves (owners: about anyone); the notes about whoever is talking or being talked about go into the prompt; people can make it forget
// notes about themselves; and about_me shows a person what the bot knows about them, including
// what Honcho has learned if Honcho is set up.
import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import os from "node:os";
import path from "node:path";
import { Notes } from "./lib/notes.js";
import { Honcho } from "./lib/honcho.js";
import { chanOf, nickOf, privateWith, isOwner, onForget } from "./lib/util.js";

const ID = "chat-notes";

export default definePluginEntry({
  id: ID,
  name: "Chat Notes",
  description: "Remember and forget short facts about people, shown to the model every turn, plus an about_me view.",
  register(api) {
    const log = api.logger ?? console;
    const cfg = api.pluginConfig ?? {};
    const notes = new Notes({
      file: cfg.notesFile || path.join(os.homedir(), ".openclaw", "workspace", "memory", "remembered.md"),
      maxNotes: cfg.maxNotes ?? 80,
      perSenderPerHour: cfg.perPersonPerHour ?? 6,
    });
    const owners = cfg.ownerMasks ?? [];
    // "forget me" from irc-enhancements: drop notes about that person.
    onForget(ID, (nick) => {
      const all = notes.read();
      const keep = all.filter((n) => n.about.toLowerCase() !== String(nick).toLowerCase());
      if (keep.length === all.length) return "";
      notes.write(keep);
      return `${all.length - keep.length} note${all.length - keep.length === 1 ? "" : "s"}`;
    });

    // only what's about the people in this conversation right now: the latest messages and who's talking
    const said = (m) => (typeof m?.content === "string" ? m.content : Array.isArray(m?.content) ? m.content.map((x) => x?.text ?? "").join(" ") : "");
    api.on("before_prompt_build", (event, ctx) => {
      const text = `${event?.prompt ?? ""}\n${(event?.messages ?? []).slice(-6).map(said).join("\n").slice(-6000)}`;
      const block = notes.promptBlock({ ...(cfg.allNotes ? {} : { text }), speaker: nickOf(ctx?.senderId) || privateWith(ctx), channel: Boolean(chanOf(ctx?.sessionKey)) });
      return block ? { appendContext: block } : undefined;
    });

    const honcho = new Honcho(cfg);

    api.registerTool((tctx) => {
      const senderId = tctx?.requesterSenderId ?? "";
      const from = nickOf(senderId) || "someone";
      const owner = isOwner(tctx, owners);
      const out = (r) => ({ content: [{ type: "text", text: r.message }], details: { ok: r.ok } });
      return [
        {
          name: "remember",
          description: "Save one short fact about a person so you know it in future conversations: something they told you about themselves (or an owner told you about anyone), like where they live and their time zone. Under 200 characters. Never passwords, addresses, phone numbers, health details or anything private. " +
            "Only what people really said or showed, close to their words: not a joke taken literally (\"X is now known as Y\" is a joke unless their nick really changed), not your own guesses, and not details from your earlier replies that nobody confirmed. " +
            "Asked to \"remember this\" about something you said, save only the parts people here said or agreed with.",
          parameters: { type: "object", additionalProperties: false, properties: { about: { type: "string", description: "Nick of the person (left out: whoever is asking)" }, fact: { type: "string" } }, required: ["fact"] },
          async execute(_id, p0) {
            const p = { ...p0, about: String(p0?.about ?? "").trim() || from };
            if (!owner && String(p?.about ?? "").toLowerCase() !== from.toLowerCase())
              return out({ ok: false, message: `Only ${from}'s own facts can be saved by ${from}; owners can save facts about anyone.` });
            const r = notes.add({ about: p?.about, fact: p?.fact, from, isAdmin: owner, priv: Boolean(privateWith(tctx)) });
            // read it back, so a wrong detail gets caught by the people who know
            if (r.ok && r.message.startsWith("Remembered"))
              return out({ ...r, message: `${r.message}\nNow tell them exactly what you saved (this note, near word for word, not "saved" or a summary of it), so they can correct it: forget and a few of its words takes it out.` });
            return out(r);
          },
        },
        {
          name: "forget",
          description: "Remove saved notes, and what Honcho has learned, containing some words. People can remove things about themselves or notes they added; owners can remove any.",
          parameters: { type: "object", additionalProperties: false, properties: { match: { type: "string" } }, required: ["match"] },
          async execute(_id, p) {
            const r = notes.forget({ match: p?.match, from, isAdmin: owner, channel: Boolean(chanOf(tctx?.sessionKey)) });
            if (!honcho.on) return out(r);
            let extra = "";
            try {
              const h = await honcho.forget({ match: p?.match, senderId, isAdmin: owner });
              if (h.tooMany) extra = `${h.hits} memories in Honcho contain that, too many to be sure; nothing removed there. Ask with more exact words.`;
              else if (h.removed) extra = `Also removed from Honcho: ${h.items.join(" | ").slice(0, 600)}`;
            } catch (e) { extra = `Couldn't reach Honcho to remove it there (${e.message}).`; }
            if (!extra) return out(r);
            const ok = r.ok || /removed from Honcho/.test(extra);
            return out({ ok, message: r.ok ? `${r.message}. ${extra}` : extra });
          },
        },
        {
          name: "about_me",
          description: "What you remember about the person asking: your saved notes about them and, if available, what Honcho has learned. Only ever about the asker.",
          parameters: { type: "object", additionalProperties: false, properties: {} },
          async execute() {
            const all = notes.read().filter((n) => n.about.toLowerCase() === from.toLowerCase());
            // in a channel, what was told in private is only counted
            const mine = chanOf(tctx?.sessionKey) ? all.filter((n) => !n.priv) : all, held = all.length - mine.length;
            const parts = [mine.length ? `Notes: ${mine.map((n) => n.fact).join("; ")}` : held ? "Notes: none I can say here" : "Notes: none saved"];
            if (held) parts.push(`${held} more told to me in private, so ask me in a private message for ${held === 1 ? "that" : "those"}`);
            try {
              const facts = await honcho.facts(senderId);
              if (facts.length) parts.push(`Honcho has noticed: ${facts.join(" ").slice(0, 900)}`);
            } catch { /* Honcho optional */ }
            return { content: [{ type: "text", text: `About ${from}. ${parts.join(". ")}. (They can ask you to forget a note.)` }], details: {} };
          },
        },
      ];
    }, { names: ["remember", "forget", "about_me"] });

    log.info?.(`${ID}: ready`);
  },
});
