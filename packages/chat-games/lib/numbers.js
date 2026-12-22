// Guess the number. Plain sentences only, for screen readers.
// `gtn picks a number from 1 to 100 (`gtn 1000 for a bigger range); anyone guesses by typing a
// number. Two kinds of hints: higher or lower (with the range that's left), or warmer and colder
// (`gtn warm), measured against the channel's last guess. The number is picked here with crypto
// randomness and never shown to the bot until the game ends. No clock: a game waits for days (and
// across restarts), and bare numbers count as guesses only while it's being played.
import fs from "node:fs";
import path from "node:path";
import { randomInt } from "node:crypto";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const plural = (n, one, many = `${one}es`) => `${n} ${n === 1 ? one : many}`;
const GUESS = /^\s*(?:is\s+it\s+|i\s+guess\s+|i\s+say\s+|maybe\s+|guess\s+)?(-?\d{1,6})\s*[?!.]*\s*$/i;

export class NumberGame {
  constructor({ file, rand = randomInt, now = () => Date.now(), idleMs = 7 * 86_400_000, wakeMs = 10 * 60_000, keep = null, cooldownMs = 1500, cmd = "`" } = {}) {
    Object.assign(this, { file, rand, now, idleMs, wakeMs, keep, cooldownMs, cmd });
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.players ??= {};
    this.live = keep?.load() ?? new Map(); // chan -> { chan, by, max, mode, secret, lo, hi, guesses, tried, last, lastAt, at, who }
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  #p(nick) { const k = low(nick); const p = (this.state.players[k] ??= { nick, wins: 0, guesses: 0, best: null }); p.nick = nick; return p; }
  get(chan) { return this.live.get(low(chan)) ?? null; }
  // being played right now, not just waiting for someone to come back to it
  awake(chan) { const g = this.get(chan); return Boolean(g && this.now() - g.at < this.wakeMs); }

  start({ chan, by, max = 100, mode = "hilo" }) {
    const old = this.get(chan);
    if (old) { old.at = this.now(); return { ok: false, quiet: true, message: `Still going. ${this.status(chan)} Type a number, or ${this.cmd}gtn stop.` }; }
    const m = Math.round(Number(max) || 100);
    if (m < 10 || m > 100_000) return { ok: false, quiet: true, message: "Pick a top number from 10 to 100000, like " + `${this.cmd}gtn 1000.` };
    const g = { chan, by, max: m, mode: mode === "warm" ? "warm" : "hilo", secret: 1 + this.rand(0, m), lo: 1, hi: m, guesses: 0, tried: new Set(), last: null,
      lastAt: new Map(), at: this.now(), who: {} };
    this.live.set(low(chan), g);
    const how = g.mode === "warm" ? "I'll say warmer or colder, compared with the last guess." : "I'll say higher or lower.";
    return { ok: true, message: `I'm thinking of a number from 1 to ${m}. Type a number to guess; ${how} No rush: it waits.` };
  }
  looksLikeGuess(chan, text) {
    const g = this.get(chan);
    const m = GUESS.exec(String(text ?? ""));
    return Boolean(g && this.awake(chan) && m && Number(m[1]) >= 1 && Number(m[1]) <= g.max);
  }
  #band(g, n) {
    const d = Math.abs(n - g.secret) / g.max;
    return d <= 0.01 ? "boiling" : d <= 0.05 ? "hot" : d <= 0.1 ? "warm" : d <= 0.25 ? "cool" : "cold";
  }
  guess({ chan, nick, text }) {
    const g = this.get(chan);
    if (!g) return null;
    const m = GUESS.exec(String(text ?? ""));
    const n = m ? Number(m[1]) : NaN;
    if (!Number.isInteger(n) || n < 1 || n > g.max) return { ok: false, quiet: true, message: `Guess a whole number from 1 to ${g.max}.` };
    const wait = this.cooldownMs - (this.now() - (g.lastAt.get(low(nick)) ?? -Infinity));
    if (wait > 0) return { ok: false, quiet: true, silent: true, message: "" }; // too fast: ignored, not answered
    if (g.tried.has(n)) return { ok: false, quiet: true, message: `${n} was already guessed.` };
    g.lastAt.set(low(nick), this.now());
    g.tried.add(n);
    g.guesses++;
    g.at = this.now();
    g.who[low(nick)] = (g.who[low(nick)] ?? 0) + 1;
    const p = this.#p(nick);
    p.guesses++;
    if (n === g.secret) {
      this.live.delete(low(chan));
      p.wins++;
      if (g.mode === "warm") p.warmWins = (p.warmWins ?? 0) + 1;
      const record = g.max === 100 && (p.best == null || g.guesses < p.best);
      if (record) p.best = g.guesses;
      this.save();
      const others = Object.keys(g.who).length > 1;
      return { ok: true, won: true, message: `${n} is right! ${nick} got it` +
        (others ? `, on the channel's ${ordinal(g.guesses)} guess (${nick}'s ${ordinal(g.who[low(nick)])}).` : ` in ${plural(g.guesses, "guess")}.`) +
        `${record && p.wins > 1 ? ` ${nick}'s best yet.` : ""} ${nick} has won ${p.wins} number game${p.wins === 1 ? "" : "s"}.` };
    }
    this.save();
    if (g.mode === "hilo") {
      if (n < g.secret) g.lo = Math.max(g.lo, n + 1); else g.hi = Math.min(g.hi, n - 1);
      return { ok: true, message: `${n} is too ${n < g.secret ? "low" : "high"}. ${g.lo === g.hi ? `It can only be ${g.lo}.` : `It's from ${g.lo} to ${g.hi}.`}` };
    }
    const band = this.#band(g, n);
    const prev = g.last;
    g.last = n;
    if (prev == null) return { ok: true, message: `${n}: ${band}.` };
    const was = Math.abs(prev - g.secret), now_ = Math.abs(n - g.secret);
    const rel = now_ < was ? "warmer" : now_ > was ? "colder" : "just as warm";
    return { ok: true, message: `${n}: ${rel} ${rel === "just as warm" ? "as" : "than"} ${prev} (${band}).` };
  }
  stop(chan, nick) {
    const g = this.get(chan);
    if (!g) return null;
    this.live.delete(low(chan));
    return { ok: true, message: `${nick} gives up on the number game. It was ${g.secret}, after ${plural(g.guesses, "guess")}.` };
  }
  status(chan) {
    const g = this.get(chan);
    if (!g) return "";
    return g.mode === "hilo" ? `Guess the number: it's from ${g.lo} to ${g.hi} (${plural(g.guesses, "guess")} so far).`
      : `Guess the number, warmer or colder: from 1 to ${g.max}${g.last != null ? `, last guess ${g.last}` : ""} (${plural(g.guesses, "guess")} so far).`;
  }
  // saved as it goes; one nobody's touched for a week is dropped without a word
  tick() {
    const posts = [];
    for (const [k, g] of this.live) {
      if (this.now() - g.at < this.idleMs) continue;
      this.live.delete(k);
    }
    this.keep?.save(this.live);
    return posts;
  }
  stats(nick) {
    const p = this.state.players[low(String(nick ?? "").trim())];
    if (!p) return { ok: true, message: `${String(nick ?? "").trim()} hasn't played the number game yet.` };
    return { ok: true, message: `${p.nick}: ${p.wins} number game${p.wins === 1 ? "" : "s"} won, ${plural(p.guesses, "guess")}${p.best != null ? `, best ${plural(p.best, "guess")} for 1 to 100` : ""}.` };
  }
  forget(nick) {
    const k = low(nick);
    const had = Boolean(this.state.players[k]);
    delete this.state.players[k];
    if (had) this.save();
    return had ? "number game stats" : "";
  }
}
function ordinal(n) {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}
