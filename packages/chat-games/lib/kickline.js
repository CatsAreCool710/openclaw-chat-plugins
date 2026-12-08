// The words on a bomb kick, written by the bot. The bot only ever supplies the text: the game decides
// whether there's a kick and who it's for, and a line that isn't clean, short and harmless is
// thrown away for a stock one. Returns { ok, text } or { ok: false, why }.
const MAX = 80; // characters; irc-enhancements caps it again at 100 bytes
const URL_RE = /\b(?:https?:\/\/|www\.)|\b[a-z0-9-]+\.(?:com|net|org|io|gg|me|ly|tv|co|xyz|dev|app|link|info|biz|ru|cn)\b/i;
// hate, slurs, and anything telling someone to hurt themself: never, not even as a joke
const NEVER = new RegExp([
  "n[i1!|]gg", "f[a@4]gg?[o0e3]?t", "f[a@4]g\\b", "\\bretard", "\\btrann", "\\bdyke", "\\bk[iy]ke\\b", "\\bspic\\b", "\\bchink", "\\bgook", "\\bwetback",
  "\\bcoon\\b", "\\braghead", "\\bpaki\\b", "\\bsp[a@]z", "\\bcripple", "\\bkys\\b", "kill\\s+(?:your|ur)\\s*self", "\\bdie\\b", "\\bsuicide", "\\bnazi", "\\bhitler",
  "\\brape", "\\bmolest",
].join("|"), "i");

export function cleanKickLine(raw) {
  if (typeof raw !== "string") return { ok: false, why: "no text" };
  // IRC colour and formatting codes, then any other control characters
  let t = raw.replace(/\u0003\d{0,2}(?:,\d{1,2})?/g, "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, " ")
    .replace(/\s+/g, " ").trim().replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, "").trim();
  if (t.length < 3) return { ok: false, why: "too short" };
  if (t.length > 200) return { ok: false, why: "too long: keep it under 80 characters" };
  if (URL_RE.test(t)) return { ok: false, why: "no links" };
  if (/(?:^|\s)[#&][^\s]{1,}/.test(t)) return { ok: false, why: "no channel names" };
  if (/^[\/!`.]/.test(t)) return { ok: false, why: "it can't look like a command" };
  if (NEVER.test(t)) return { ok: false, why: "keep it friendly" };
  if (/(.)\1{7,}/.test(t)) t = t.replace(/(.)\1{7,}/g, "$1$1$1$1$1"); // "BOOOOOOOOOOOM" is fine, a wall isn't
  if ((t.match(/[A-Z]/g) ?? []).length > 40) t = t.toLowerCase().replace(/^./, (c) => c.toUpperCase());
  if (Array.from(t).length > MAX) {
    const cut = Array.from(t).slice(0, MAX).join("");
    t = `${cut.replace(/\s+\S*$/, "").replace(/[\s,;:-]+$/, "")}...`;
  }
  return { ok: true, text: t };
}
