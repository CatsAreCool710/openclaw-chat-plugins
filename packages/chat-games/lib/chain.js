// Word chain: each word starts with the last letter of the one before. Anyone plays by typing a
// single word; no repeats, nobody twice in a row, and it has to be a real word (checked against a
// word list kept on the server; without one, an online dictionary, cached, and a word it can't
// check is given the benefit of the doubt).
// The chain ends when nobody adds a word in time. Plain sentences only, for screen readers.
import fs from "node:fs";
import path from "node:path";
import { randomInt } from "node:crypto";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const WORD = /^\s*([a-z][a-z'-]{1,23})\s*[.!]*\s*$/i;

// A word list on disk (one word per line), checked locally: nothing played leaves the server.
// Returns a lookup, or null when there's no list.
export function wordListLookup(file) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch { return null; }
  const set = new Set(text.split(/\r?\n/).map((w) => w.trim().toLowerCase()).filter(Boolean));
  if (!set.size) return null;
  const lookup = async (word) => set.has(String(word).toLowerCase()) || set.has(String(word).toLowerCase().replace(/['-]/g, ""));
  lookup.size = set.size;
  lookup.has = (word) => set.has(String(word).toLowerCase()); // the same check, right away
  lookup.local = true;
  return lookup;
}

// the online fallback when there's no word list: true (a word), false (not one), null (couldn't tell)
export async function dictionaryLookup(word, fetchImpl = globalThis.fetch) {
  try {
    const res = await fetchImpl(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { signal: AbortSignal.timeout(3000) });
    if (res.status === 404) return false;
    if (!res.ok) return null;
    const j = await res.json();
    return Array.isArray(j) && j.length > 0;
  } catch { return null; }
}

export class WordChain {
  constructor({ file, words = [], lookup = dictionaryLookup, rand = randomInt, now = () => Date.now(), turnMs = 60_000, keepMs = 14 * 86_400_000, keep = null, cmd = "`" } = {}) {
    Object.assign(this, { file, words, lookup, rand, now, turnMs, keepMs, keep, cmd });
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.players ??= {};   // nick -> { nick, words, longest }
    this.state.known ??= {};     // word -> true/false (dictionary answers, kept)
    this.live = keep?.load() ?? new Map(); // chan -> { chan, by, used: Set, last, letter, lastNick, at, deadline, turnMs, count, who: {} }
  }
  save() {
    if (!this.file) return;
    const k = Object.keys(this.state.known);
    if (k.length > 20_000) for (const w of k.slice(0, k.length - 20_000)) delete this.state.known[w];
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  #p(nick) { const k = low(nick); const p = (this.state.players[k] ??= { nick, words: 0, longest: 0 }); p.nick = nick; return p; }
  get(chan) { return this.live.get(low(chan)) ?? null; }
  awake(chan) { const g = this.get(chan); return Boolean(g && !g.resting); }
  // one player can keep a chain going alone; with others in it, turns are shared
  #alone(g, nick) { return Object.keys(g.who).every((k) => k === low(nick)); }
  shift(chan, ms) { const g = this.get(chan); if (g && ms > 0) g.deadline += ms; }
  #lastLetter(w) { return low(w).replace(/[^a-z]+$/g, "").slice(-1); }

  start({ chan, by, seconds }) {
    const old = this.get(chan);
    if (old?.resting) { // picked up where it was left
      old.resting = false; old.lastNick = null; old.deadline = this.now() + old.turnMs;
      return { ok: true, message: `The word chain is back on at ${old.count} word${old.count === 1 ? "" : "s"}! The last was ${old.last}, so the next starts with ${old.letter.toUpperCase()}.` };
    }
    if (old) return { ok: false, quiet: true, message: `There's already a word chain going: the next word starts with ${old.letter.toUpperCase()}.` };
    const turnMs = seconds ? Math.max(15, Math.min(300, Math.round(seconds))) * 1000 : this.turnMs;
    const first = this.words.length ? this.words[this.rand(0, this.words.length)] : "penguin";
    const g = { chan, by, used: new Set([low(first)]), last: first, letter: this.#lastLetter(first), lastNick: null, at: this.now(), deadline: this.now() + turnMs, turnMs, count: 0, who: {} };
    this.live.set(low(chan), g);
    return { ok: true, message: `Word chain! The first word is ${first}, so the next starts with ${g.letter.toUpperCase()}. Type one word; no repeats, and once two of you are playing, take turns. ` +
      `After ${Math.round(turnMs / 1000)} seconds without a word it takes a rest, and ${this.cmd}chain picks it up again.` };
  }
  looksLikeWord(chan, text) {
    const g = this.get(chan);
    const m = WORD.exec(String(text ?? ""));
    return Boolean(g && !g.resting && m && low(m[1])[0] === g.letter);
  }
  async play({ chan, nick, text }) {
    const g = this.get(chan);
    if (!g) return null;
    const m = WORD.exec(String(text ?? ""));
    if (!m || g.resting) return null;
    const w = String(m[1]).toLowerCase(); // (a word, not a key: low() marks a few names)
    if (w[0] !== g.letter) return { ok: false, quiet: true, message: `It has to start with ${g.letter.toUpperCase()}.` };
    if (g.lastNick && low(g.lastNick) === low(nick) && !this.#alone(g, nick)) return { ok: false, quiet: true, message: `Let someone else go, ${nick}. Next letter: ${g.letter.toUpperCase()}.` };
    if (g.used.has(w)) return { ok: false, quiet: true, message: `${w} was already used. Still ${g.letter.toUpperCase()}.` };
    if (w.replace(/[^a-z]/g, "").length < 3) return { ok: false, quiet: true, message: "Three letters at least." };
    let real = Object.hasOwn(this.state.known, w) ? this.state.known[w] : undefined;
    if (real === undefined) {
      real = await this.lookup(w);
      if (real !== null && !this.lookup.local) this.state.known[w] = real;
    }
    if (this.get(chan) !== g) return null; // it ended while the word was being looked up
    // someone else's word may have landed while this one was being looked up: check again
    if (w[0] !== g.letter) return { ok: false, quiet: true, message: `Too slow, ${nick}: ${g.last} got in first. Next letter: ${g.letter.toUpperCase()}.` };
    if (g.used.has(w)) return { ok: false, quiet: true, message: `${w} was just used. Still ${g.letter.toUpperCase()}.` };
    if (g.lastNick && low(g.lastNick) === low(nick) && !this.#alone(g, nick)) return { ok: false, quiet: true, message: `Let someone else go, ${nick}. Next letter: ${g.letter.toUpperCase()}.` };
    if (real === false) return { ok: false, quiet: true, message: `${w} isn't in my dictionary. Still ${g.letter.toUpperCase()}.` };
    g.used.add(w);
    g.last = w;
    g.letter = this.#lastLetter(w);
    g.lastNick = nick;
    g.count++;
    g.who[low(nick)] = { nick, n: (g.who[low(nick)]?.n ?? 0) + 1 };
    g.at = this.now();
    g.deadline = this.now() + g.turnMs;
    this.#p(nick).words++;
    this.save();
    return { ok: true, message: `${w}: next is ${g.letter.toUpperCase()} (${g.count} word${g.count === 1 ? "" : "s"}).` };
  }
  #end(g, how) {
    this.live.delete(low(g.chan));
    const ranked = Object.values(g.who).sort((a, b) => b.n - a.n);
    for (const x of ranked) { const p = this.#p(x.nick); p.longest = Math.max(p.longest, g.count); }
    this.save();
    if (!g.count) return `${how} The chain never got going.`;
    return `${how} The chain made ${g.count} word${g.count === 1 ? "" : "s"}, ending on ${g.last}${g.lastNick ? ` from ${g.lastNick}` : ""}.` +
      (ranked.length ? ` Most words: ${ranked[0].nick} (${ranked[0].n}).` : "");
  }
  stop(chan, nick) {
    const g = this.get(chan);
    return g ? { ok: true, message: this.#end(g, `${nick} ends the word chain.`) } : null;
  }
  tick() {
    const out = [];
    for (const g of [...this.live.values()]) {
      if (g.resting) { if (this.now() - g.at > this.keepMs) this.live.delete(low(g.chan)); continue; }
      if (this.now() < g.deadline) continue;
      if (!g.count) { this.live.delete(low(g.chan)); out.push({ chan: g.chan, text: "The word chain never got going." }); continue; }
      g.resting = true;
      for (const x of Object.values(g.who)) { const p = this.#p(x.nick); p.longest = Math.max(p.longest, g.count); }
      this.save();
      out.push({ chan: g.chan, text: `The word chain takes a rest at ${g.count} word${g.count === 1 ? "" : "s"}, ending on ${g.last}. The next one starts with ${g.letter.toUpperCase()}: ${this.cmd}chain picks it up any time.` });
    }
    this.keep?.save(this.live);
    return out;
  }
  stats(nick) {
    const p = this.state.players[low(String(nick ?? "").trim())];
    return p ? { ok: true, message: `${p.nick} at word chain: ${p.words} word${p.words === 1 ? "" : "s"} played, longest chain ${p.longest}.` }
      : { ok: true, message: `${String(nick ?? "").trim()} hasn't played word chain yet.` };
  }
  forget(nick) {
    const k = low(nick);
    const had = Boolean(this.state.players[k]);
    delete this.state.players[k];
    let playing = false; // and in chains still going, which would name them at the end
    for (const g of this.live.values()) {
      if (g.who[k]) { delete g.who[k]; playing = true; }
      if (g.lastNick && low(g.lastNick) === k) { g.lastNick = null; playing = true; }
    }
    if (had || playing) this.save();
    return had || playing ? "word chain stats" : "";
  }
}
