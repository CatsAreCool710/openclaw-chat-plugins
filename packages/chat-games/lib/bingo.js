// Channel bingo: one hidden card for the whole channel. Nobody knows its phrases (the bot doesn't
// either: the card lives here). Squares turn over by themselves when someone says one of them in
// ordinary chat; the channel wins together when a row, column or diagonal is complete, and whoever
// found the most squares is the round's star. Quiet by design: finds aren't announced, only the
// start and the win. Plain sentences only, for screen readers.
// Fair play: the bot's own lines never count, game commands don't count, one square per message,
// and one find per person every few minutes, so pasting a list of guesses doesn't sweep the card.
import fs from "node:fs";
import path from "node:path";
import { randomInt } from "node:crypto";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
// things this channel says; owners add and remove, anyone can suggest
export const PHRASES = [
  "coffee", "tea", "brb", "lol", "good morning", "good night", "bedtime", "lunch", "pizza", "snow", "cold", "rain", "weather",
  "screen reader", "NVDA", "JAWS", "VoiceOver", "TalkBack", "braille", "Orca", "keyboard", "headphones", "update", "reboot", "rebooting",
  "lag", "bug", "it works", "broken", "Linux", "Windows", "Android", "iPhone", "laptop", "battery", "Wi-Fi", "password", "backup",
  "popcorn", "pancakes", "sandwich", "duck", "fishing", "salmon", "trivia", "bomb", "snowball", "cheese", "cat", "dog",
  "nap", "tired", "sleepy", "music", "podcast", "audiobook", "game", "movie", "dinner", "breakfast", "chocolate", "cookie",
  "thank you", "congrats", "oops", "typo", "same", "fair enough", "honestly", "anyway", "welcome back", "long day", "weekend", "Monday",
  "y'all", "insane", "dammit", "speaking of", "reminds me", "fun fact", "oh no", "holy cow", "mate", "dude", "yay", "lmao", "hugs",
  "Tailscale", "TeamTalk", "irssi", "Mumble", "Raspberry Pi",
];
// other ways of saying a phrase that turn its square over too (add-ons may add their own)
export const ALSO = {
  "dammit": ["damn it"], "holy cow": ["holy crap", "holy shit"], "y'all": ["yall"], "good night": ["goodnight"],
};
const SIZE = 4, CELLS = SIZE * SIZE;
const LINES = (() => {
  const l = [];
  for (let r = 0; r < SIZE; r++) l.push({ name: `row ${r + 1}`, cells: [...Array(SIZE)].map((_, c) => r * SIZE + c) });
  for (let c = 0; c < SIZE; c++) l.push({ name: `column ${c + 1}`, cells: [...Array(SIZE)].map((_, r) => r * SIZE + c) });
  l.push({ name: "the diagonal from square 1", cells: [...Array(SIZE)].map((_, i) => i * SIZE + i) });
  l.push({ name: `the diagonal from square ${SIZE}`, cells: [...Array(SIZE)].map((_, i) => i * SIZE + (SIZE - 1 - i)) });
  return l;
})();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const one = (p) => esc(low(p)).replace(/\s+/g, "[\\s-]+").replace(/'/g, "['\u2019]?");
// (an add-on's spellings that aren't a list of strings are left out, not split into letters)
const also = (p) => { const a = ALSO[low(p)]; return Array.isArray(a) ? a.filter((x) => typeof x === "string" && x.trim().length >= 2) : []; };
const matcher = (p) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${[p, ...also(p)].map(one).join("|")})(?![\\p{L}\\p{N}])`, "iu");
export function cleanPhrase(raw) {
  const t = String(raw ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().replace(/^["']|["']$/g, "");
  if (t.length < 2 || t.length > 30) return { ok: false, message: "A bingo phrase is 2 to 30 characters." };
  if (/https?:|www\.|[#&]\S|^[`!/.]/.test(t)) return { ok: false, message: "No links, channel names or commands." };
  if (!/[\p{L}\p{N}]/u.test(t)) return { ok: false, message: "It needs some letters." };
  return { ok: true, text: t };
}

const GONE = "someone"; // who found a square, after they asked to be forgotten

export class Bingo {
  constructor({ file, rand = randomInt, now = () => Date.now(), findGapMs = 3 * 60_000, roundMs = 0, cmd = "`" } = {}) {
    Object.assign(this, { file, rand, now, findGapMs, roundMs, cmd });
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.players ??= {};            // nick -> { nick, finds, stars, wins }
    this.state.rounds ??= {};             // chan -> { chan, by, at, cells: [{ phrase, by }], lastFind: { nick: ms } }
    this.state.added ??= [];
    this.state.removed ??= [];
    this.state.queue ??= [];              // [{ id, text, by, at }]
    this.state.nextId ??= 1;
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  #p(nick) { const k = low(nick); const p = (this.state.players[k] ??= { nick, finds: 0, stars: 0, wins: 0 }); p.nick = nick; return p; }
  pool() {
    const gone = new Set(this.state.removed.map(low));
    const seen = new Set();
    return [...PHRASES, ...this.state.added].filter((p) => { const k = low(p); if (gone.has(k) || seen.has(k)) return false; seen.add(k); return true; });
  }
  get(chan) { return this.state.rounds[low(chan)] ?? null; }

  start({ chan, by }) {
    if (this.get(chan)) return { ok: false, quiet: true, message: `There's already a bingo card going here: ${this.#found(this.get(chan))} of ${CELLS} squares found. ${this.cmd}bingo card to see it.` };
    const pool = this.pool();
    if (pool.length < CELLS) return { ok: false, quiet: true, message: `Bingo needs at least ${CELLS} phrases; there are ${pool.length}.` };
    const pick = [...pool];
    for (let i = pick.length - 1; i > 0; i--) { const j = this.rand(0, i + 1); [pick[i], pick[j]] = [pick[j], pick[i]]; }
    this.state.rounds[low(chan)] = { chan, by, at: this.now(), cells: pick.slice(0, CELLS).map((phrase) => ({ phrase, by: null })), lastFind: {} };
    this.save();
    return { ok: true, message: `Channel bingo! There's a hidden card of ${CELLS} everyday phrases. Just chat: when someone says one, its square turns over quietly. ` +
      `A full row, column or diagonal and the whole channel wins. ${this.cmd}bingo card shows what's been found.` };
  }
  #found(r) { return r.cells.filter((c) => c.by).length; }

  // An ordinary channel line. Returns { found, won? } when it turned a square over, else null.
  heard({ chan, nick, text }) {
    const r = this.get(chan);
    if (!r || !nick || !text) return null;
    const last = r.lastFind[low(nick)] ?? -Infinity;
    if (this.now() - last < this.findGapMs) return null;
    const i = r.cells.findIndex((c) => !c.by && matcher(c.phrase).test(String(text)));
    if (i < 0) return null;
    r.cells[i].by = nick;
    r.lastFind[low(nick)] = this.now();
    const fp = this.#p(nick);
    fp.finds++;
    // which squares each person has turned over, by phrase (for achievements about a phrase)
    fp.said ??= {};
    const pk = low(r.cells[i].phrase);
    fp.said[pk] = (fp.said[pk] ?? 0) + 1;
    const line = LINES.find((l) => l.cells.every((c) => r.cells[c].by));
    if (!line) { this.save(); return { found: { square: i + 1, phrase: r.cells[i].phrase, nick } }; }
    return { found: { square: i + 1, phrase: r.cells[i].phrase, nick }, won: this.#finish(chan, r, line) };
  }
  #finish(chan, r, line) {
    delete this.state.rounds[low(chan)];
    const counts = {};
    for (const c of r.cells) if (c.by) counts[low(c.by)] = { nick: c.by, n: (counts[low(c.by)]?.n ?? 0) + 1 };
    const ranked = Object.values(counts).sort((a, b) => b.n - a.n);
    const star = ranked[0];
    const tied = ranked.filter((x) => x.n === star.n);
    for (const x of tied) if (x.nick !== GONE) this.#p(x.nick).stars++;
    // each person once, however they had their nick cased; a forgotten person's squares ("someone") earn nobody anything
    const helpers = [...new Map(line.cells.map((c) => [low(r.cells[c].by), r.cells[c].by])).values()];
    for (const h of helpers) if (h !== GONE) this.#p(h).wins++;
    this.save();
    const phrases = line.cells.map((c) => r.cells[c].phrase);
    const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
    return { helpers: helpers.filter((h) => h !== GONE), stars: tied.map((x) => x.nick).filter((h) => h !== GONE), text: `BINGO! The channel completed ${line.name}: ${list(phrases)}, said by ${list(helpers)}. ` +
      `${tied.length > 1 ? `Stars of the round: ${list(tied.map((x) => x.nick))}` : `Star of the round: ${star.nick}`}, with ${star.n} square${star.n === 1 ? "" : "s"} found.` };
  }

  card(chan) {
    const r = this.get(chan);
    if (!r) return { ok: true, message: `No bingo card here. ${this.cmd}bingo starts one.` };
    // only what's been found (a list of "hidden" squares is just noise), how many are left, and the closest line
    const found = r.cells.map((c, i) => ({ c, i })).filter((x) => x.c.by).map((x) => `square ${x.i + 1}, ${x.c.phrase} (${x.c.by})`);
    const hidden = CELLS - found.length;
    const best = LINES.map((l) => ({ l, left: l.cells.filter((c) => !r.cells[c].by).length })).sort((a, b) => a.left - b.left)[0];
    const near = !found.length ? "" : best.left === 1 ? ` ${best.l.name[0].toUpperCase()}${best.l.name.slice(1)} is one away.` : ` The closest line is ${best.l.name}, ${best.left} to go.`;
    return { ok: true, message: `Bingo, ${found.length} of ${CELLS} found${found.length ? `: ${found.join("; ")}` : ""}. ${hidden} still hidden.${near}` };
  }
  stop(chan, nick, owner) {
    const r = this.get(chan);
    if (!r) return null;
    if (!owner && low(nick) !== low(r.by)) return { ok: false, quiet: true, message: "Only whoever started the card, or an owner, can stop it." };
    delete this.state.rounds[low(chan)];
    this.save();
    return { ok: true, message: `Bingo's off, with ${this.#found(r)} of ${CELLS} squares found. The card had: ${r.cells.map((c) => c.phrase).join(", ")}.` };
  }
  // a card stays until it's won (or stopped); with roundMs set, one that runs that long ends quietly,
  // returned so the channel can be told if it's awake
  tick() {
    const out = [];
    if (!(this.roundMs > 0)) return out;
    for (const [k, r] of Object.entries(this.state.rounds)) {
      if (this.now() - r.at < this.roundMs) continue;
      delete this.state.rounds[k];
      out.push({ chan: r.chan, text: `The bingo card ran out of time with ${this.#found(r)} of ${CELLS} squares found.` });
    }
    if (out.length) this.save();
    return out;
  }

  // ---- the phrase pool ----
  phrases() { const p = this.pool(); return { ok: true, message: `Bingo phrases (${p.length}): ${p.join(", ")}.` }; }
  add(raw) {
    const c = cleanPhrase(raw);
    if (!c.ok) return c;
    if (this.pool().some((p) => low(p) === low(c.text))) return { ok: false, message: `"${c.text}" is already a bingo phrase.` };
    this.state.removed = this.state.removed.filter((p) => low(p) !== low(c.text));
    if (!PHRASES.some((p) => low(p) === low(c.text))) this.state.added.push(c.text);
    this.save();
    return { ok: true, message: `Added "${c.text}" to the bingo phrases.` };
  }
  remove(raw) {
    const t = String(raw ?? "").trim();
    const hit = this.pool().find((p) => low(p) === low(t));
    if (!hit) return { ok: false, message: `"${t}" isn't a bingo phrase.` };
    this.state.added = this.state.added.filter((p) => low(p) !== low(hit));
    if (PHRASES.some((p) => low(p) === low(hit))) this.state.removed.push(hit);
    this.save();
    return { ok: true, message: `Removed "${hit}" from the bingo phrases.` };
  }
  suggest(raw, nick) {
    const c = cleanPhrase(raw);
    if (!c.ok) return c;
    if (this.pool().some((p) => low(p) === low(c.text)) || this.state.queue.some((q) => low(q.text) === low(c.text))) return { ok: false, message: `"${c.text}" is already there or waiting.` };
    if (this.state.queue.length >= 30) return { ok: false, message: "The bingo suggestion box is full until an owner goes through it." };
    if (this.state.queue.filter((q) => low(q.by) === low(nick)).length >= 3) return { ok: false, message: `${nick}, you have 3 suggestions waiting already.` };
    this.state.queue.push({ id: this.state.nextId++, text: c.text, by: nick, at: this.now() });
    this.save();
    return { ok: true, message: `Thanks, ${nick}: "${c.text}" is waiting for an owner to look at it.` };
  }
  waiting() {
    const q = this.state.queue;
    return { ok: true, count: q.length, message: q.length ? `Bingo suggestions: ${q.map((x) => `${x.id}. "${x.text}" from ${x.by}`).join("; ")}.` : "No bingo suggestions waiting." };
  }
  accept(id) {
    const q = this.state.queue.find((x) => String(x.id) === String(id));
    if (!q) return { ok: false, message: `There's no suggestion ${id}.` };
    this.state.queue = this.state.queue.filter((x) => x !== q);
    const r = this.add(q.text);
    this.save();
    return r;
  }
  reject(id) {
    const q = this.state.queue.find((x) => String(x.id) === String(id));
    if (!q) return { ok: false, message: `There's no suggestion ${id}.` };
    this.state.queue = this.state.queue.filter((x) => x !== q);
    this.save();
    return { ok: true, message: `Dropped "${q.text}".` };
  }
  stats(nick) {
    const p = this.state.players[low(String(nick ?? "").trim())];
    return p ? { ok: true, message: `${p.nick} at bingo: ${p.finds} square${p.finds === 1 ? "" : "s"} found, ${p.wins} winning line${p.wins === 1 ? "" : "s"}, star ${p.stars} time${p.stars === 1 ? "" : "s"}.` }
      : { ok: true, message: `${String(nick ?? "").trim()} hasn't found a bingo square yet.` };
  }
  forget(nick) {
    const k = low(nick);
    let had = Boolean(this.state.players[k]);
    delete this.state.players[k];
    const q0 = this.state.queue.length;
    this.state.queue = this.state.queue.filter((x) => low(x.by) !== k);
    if (this.state.queue.length !== q0) had = true;
    // a round going now: squares they found stay found, by "someone"
    for (const r of Object.values(this.state.rounds ?? {})) {
      for (const c of r.cells ?? []) if (c.by && low(c.by) === k) { c.by = "someone"; had = true; }
      if (r.lastFind && Object.hasOwn(r.lastFind, k)) { delete r.lastFind[k]; had = true; }
      if (low(r.by) === k) { r.by = "someone"; had = true; }
    }
    if (had) this.save();
    return had ? "bingo stats" : "";
  }
}
