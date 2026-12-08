// GENERATED from packages/shared.js by scripts/sync-shared.mjs. Edit that file, not this one.
// Small helpers shared by the packages. This is the source; `npm run sync` copies it into each
// package as lib/util.js, so every package installs and runs on its own.
import os from "node:os";
import path from "node:path";

export const nickOf = (senderId) => String(senderId ?? "").split("!")[0];
export const chanOf = (v) => {
  const m = String(v ?? "").match(/[#&][^\s,:]+/);
  return m ? m[0] : "";
};
// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
export const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
export const dataDirFor = (cfg, id) => cfg?.dataDir || path.join(os.homedir(), ".openclaw", "plugin-data", id);
// The conversation a tool call belongs to: IRC channel from the session key, else a default.
export const chanFor = (tctx, fallback = "") =>
  chanOf(tctx?.sessionKey) || chanOf(tctx?.nativeChannelId) || chanOf(tctx?.deliveryContext?.to) || fallback || String(tctx?.sessionKey ?? "default");
// A private conversation (a DM): the other person's nick, or "" in a channel. OpenClaw keys a DM
// "agent:<id>:<channel>:direct:<peer>" (session.dmScope per-peer or per-channel-peer), or puts every
// DM in "agent:<id>:main" (the default dmScope).
export const privateWith = (tctx) => {
  const key = String(tctx?.sessionKey ?? "");
  if (chanOf(key)) return "";
  const m = /:direct:([^:]+)/i.exec(key);
  if (m) return nickOf(m[1]);
  return /^agent:[^:]+:main$/i.test(key) ? nickOf(tctx?.requesterSenderId) : "";
};
// Owner: OpenClaw's own owner flag, or a configured nick!user@host mask.
export const isOwner = (tctx, ownerMasks = []) =>
  tctx?.senderIsOwner === true || ownerMasks.map(low).includes(low(tctx?.requesterSenderId));
// Per-channel switches: cfg.channels["#chan"].feature === false turns a feature off there.
export const featureOn = (cfg, chan, feature) => {
  const c = cfg?.channels?.[low(chan)] ?? cfg?.channels?.[chan];
  if (c && c[feature] === false) return false;
  return cfg?.features?.[feature] !== false;
};
// Simple nick patterns: plain, glob (* and ?), or /regex/.
export function nickMatcher(entries = []) {
  const plain = new Set(), res = [];
  for (const e of entries.map((x) => String(x ?? "").trim()).filter(Boolean)) {
    const re = e.match(/^\/(.+)\/([a-z]*)$/);
    if (re) { try { res.push(new RegExp(re[1], re[2].includes("i") ? re[2] : re[2] + "i")); } catch { /* skip */ } }
    else if (/[*?]/.test(e)) res.push(new RegExp(`^${e.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i"));
    else plain.add(low(e));
  }
  return (nick) => plain.has(low(nick)) || res.some((r) => r.test(low(nick)));
}
// Cross-plugin hooks (all optional; each plugin works alone).
export const IRC_FOLLOWUP_PASS = Symbol.for("openclaw.irc-enhancements.passThrough");
export const HELPER_SEND = Symbol.for("openclaw.irc-enhancements.send");
export const letThrough = (id, fn) => { (globalThis[IRC_FOLLOWUP_PASS] ??= new Map()).set(id, fn); };
export const helperSend = () => (typeof globalThis[HELPER_SEND] === "function" ? globalThis[HELPER_SEND] : null);
// Keep the helper nick in a channel while something runs (a game): { stay(id, chan), touch(id), leave(id, reason), held(id) }.
export const HELPER_STAY = Symbol.for("openclaw.irc-enhancements.helperStay");
export const helperStay = () => globalThis[HELPER_STAY] ?? null;
// Start a bot turn in an IRC channel from the background: register a token, then have the helper
// post a line carrying "[check <token>]"; irc-enhancements treats that line as addressed to the bot,
// with `note` added to its prompt. (OpenClaw only uses the bot's live connection for replies.)
export const HELPER_TRIGGERS = Symbol.for("openclaw.irc-enhancements.helperTriggers");
// Fix the bot's outgoing text before irc-enhancements' cleanup: fn({ chan, to, text }) returns new text or undefined.
export const OUTGOING = Symbol.for("openclaw.irc-enhancements.outgoing");
export const onOutgoing = (id, fn) => { (globalThis[OUTGOING] ??= new Map()).set(id, fn); };
export const helperTrigger = (token, { note, forNick, id, ttlMs = 120_000 }) => {
  (globalThis[HELPER_TRIGGERS] ??= new Map()).set(String(token), { note, for: forNick, id, expires: Date.now() + ttlMs });
};
// Privacy: irc-enhancements' "forget me" asks registered plugins to drop what they keep about a nick.
export const FORGET = Symbol.for("openclaw.irc-enhancements.forget");
export const onForget = (id, fn) => { (globalThis[FORGET] ??= new Map()).set(id, fn); };
// Link history: tell irc-enhancements what a shared link is, so "what was that link" shows titles.
export const LINK_TITLE = Symbol.for("openclaw.irc-enhancements.linkTitle");
export const noteLinkTitle = (url, title) => { try { globalThis[LINK_TITLE]?.(url, title); } catch { /* optional */ } };
