// The bot is asked to pass game text on word for word and add a sentence of its own. Sometimes its
// own sentence just says the result again ("put it down in 7.6 seconds" right before "amy:
// 7.6 seconds."), so a screen reader reads the same thing twice. dropEchoes takes out the bot's own
// sentences that repeat a game sentence or one of its amounts, or that talk about its instructions
// ("no reel prompt this time"), and leaves the game text alone.

const WORDS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// amounts worth matching: two digits or more, or a decimal (a lone "5" turns up everywhere)
const amounts = (s) => {
  const out = new Set();
  for (const m of String(s).matchAll(/\d+(?:\.\d+)?/g)) if (m[0].length >= 2) out.add(String(Number(m[0])));
  for (const w of String(s).toLowerCase().match(/[a-z]+/g) ?? []) if (WORDS[w]) out.add(String(WORDS[w]));
  return out;
};
// the bot talking about its own instructions ("no reel prompt this time"): never meant for the channel
const META = /\b(?:prompts?|game text|(?:my|these|the) instructions|word for word|tool calls?)\b/i;
const sentences = (s) => String(s).split(/(?<=[.!?])\s+/).filter((x) => x.trim());

export function dropEchoes(text, gameTexts = []) {
  const cur = String(text ?? "");
  const low = cur.toLowerCase();
  // where each game text sits in the message
  const spans = [];
  for (const g of gameTexts) {
    const core = String(g ?? "").trim().replace(/[.!?]+$/, "");
    if (core.length < 12) continue;
    const at = low.indexOf(core.toLowerCase());
    if (at >= 0) spans.push({ at, end: at + core.length, g: String(g) });
  }
  if (!spans.length) return cur;
  spans.sort((a, b) => a.at - b.at);
  const game = spans.map((x) => x.g).join(" ");
  const nums = amounts(game);
  const said = new Set(sentences(game).map(norm).filter((x) => x.length >= 10));
  // five words in a row from the game text ("your next spin pays double") is saying it again
  const gw = norm(game).split(" ");
  const runs = new Set(gw.slice(0, Math.max(0, gw.length - 4)).map((_, i) => gw.slice(i, i + 5).join(" ")));
  // strict: the sentence says the game text again, or talks about its instructions. A shared amount
  // alone ("ten bucks of his own money") is a weaker sign: it only counts while the bot still has
  // other words of its own left, so its one line of voice is never cut down to nothing
  const strictEcho = (s) => {
    const n = norm(s);
    if (!n) return false;
    if (META.test(s)) return true;
    if (said.has(n)) return true;
    const w = n.split(" ");
    for (let i = 0; i + 5 <= w.length; i++) if (runs.has(w.slice(i, i + 5).join(" "))) return true;
    return false;
  };
  const amountEcho = (s) => { for (const a of amounts(s)) if (nums.has(a)) return true; return false; };
  const ownAll = [];
  {
    let j = 0;
    for (const sp of spans) { if (sp.at < j) continue; ownAll.push(cur.slice(j, sp.at)); j = sp.end; }
    ownAll.push(cur.slice(j));
  }
  const ownSentences = ownAll.flatMap((t) => sentences(t.replace(/^[.!?]*/, "")));
  const voiceLeft = ownSentences.some((x) => /\p{L}/u.test(x) && !strictEcho(x) && !amountEcho(x));
  const echo = (s) => strictEcho(s) || (voiceLeft && amountEcho(s));
  // the bot's own pieces, between the game texts
  const pieces = [];
  let i = 0;
  for (const sp of spans) {
    if (sp.at < i) continue; // overlapping: the earlier one covers it
    pieces.push({ own: true, t: cur.slice(i, sp.at) }, { own: false, t: cur.slice(sp.at, sp.end) });
    i = sp.end;
  }
  pieces.push({ own: true, t: cur.slice(i) });
  let changed = false;
  const kept = pieces.map((p, idx) => {
    if (!p.own || !p.t.trim()) return p.t;
    // a trailing "." left over from a game text whose full stop was matched off
    const lead = /^[.!?]*/.exec(p.t)[0];
    const body = p.t.slice(lead.length);
    const parts = sentences(body);
    const keep = parts.filter((s) => !echo(s));
    if (keep.length === parts.length) return p.t;
    changed = true;
    // an opening emoji or two stays when the sentence it started goes
    const emoji = idx === 0 ? (/^\s*((?:[^\p{L}\p{N}\s"'`(]\s*)+)/u.exec(body)?.[1] ?? "") : "";
    const startsWithEmoji = emoji && !echo(emoji) && !keep.some((s) => s.startsWith(emoji.trim()));
    return `${lead}${idx === 0 ? "" : " "}${startsWithEmoji ? `${emoji.trim()} ` : ""}${keep.join(" ")}${idx === pieces.length - 1 || !keep.length ? "" : " "}`;
  });
  if (!changed) return cur;
  return kept.join("").replace(/\s{2,}/g, " ").trim();
}

// "Honestly" is a filler the bot is told to drop and keeps reaching for. It comes off her own words,
// with or without a comma after it ("Honestly, that's..." and "Honestly at this point...").
// A roast is about what somebody did, never who they are: a model reaching for a stock insult now and then
// lands on one that is, and that one word goes ("you limp-wristed discount lumberjack" is still an insult).
export const dropSlights = (text) => String(text ?? "").replace(/\b(?:limp[- ]wristed|sissy|spastic|spaz(?:zy)?|retarded|mongoloid)\s+(?=\p{L})/giu, "");
export function dropHonestly(text) {
  return String(text ?? "")
    .replace(/(^|[.!?…]["'”’)]*\s+)Honestly,?\s+(\w)/g, (_, a, c) => a + c.toUpperCase())
    .replace(/,\s*honestly,\s*/gi, ", ")
    .replace(/\s+—\s*honestly,?\s+/gi, " — ")
    .replace(/,\s*honestly(?=[.!?])/gi, "");
}

// Two games' texts in one reply (two moves that came in together, answered in one go): it reads as
// one muddle, so it goes out as one message per game. Each cut is at the last sentence end before the
// next game's text, so the bot's lead-in for it goes along with it. Returns the parts (one if there's
// nothing to split).
export function splitAtGameTexts(text, gameTexts = []) {
  const cur = String(text ?? "");
  const low = cur.toLowerCase();
  const spans = [];
  for (const g of gameTexts) {
    const core = String(g ?? "").trim().replace(/[.!?]+$/, "");
    if (core.length < 12) continue;
    const at = low.indexOf(core.toLowerCase());
    if (at >= 0) spans.push({ at, end: at + core.length });
  }
  spans.sort((a, b) => a.at - b.at);
  const cuts = [];
  for (let i = 1; i < spans.length; i++) {
    const from = spans[i - 1].end, to = spans[i].at;
    if (to <= from) continue; // overlapping: one covers the other
    const between = cur.slice(from, to);
    let cut = -1;
    for (const m of between.matchAll(/[.!?…]["'”’)]*\s+/g)) cut = from + m.index + m[0].length;
    cuts.push(cut >= 0 ? cut : to);
  }
  if (!cuts.length) return [cur];
  const parts = [];
  let last = 0;
  for (const c of cuts) { parts.push(cur.slice(last, c).trim()); last = c; }
  parts.push(cur.slice(last).trim());
  return parts.filter(Boolean);
}
