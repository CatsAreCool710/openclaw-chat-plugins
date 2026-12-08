// Slots: `slots pulls the lever. Credits only (no real money): everyone starts with 100, and anyone who
// goes broke gets topped back up to 100 once a day. Three reels of symbols from around the channel's
// games; three of a kind pays, cherries pay back, three bombs blow up a second bet, and three gems win
// the progressive jackpot (a cut of every losing bet goes in). Add-ons can add symbols to SYMBOLS.
import fs from "node:fs";
import path from "node:path";
import { randomInt } from "node:crypto";

const low = (s) => String(s ?? "").toLowerCase();
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// emoji, the name a screen reader may not give (said in the result), weight on a reel, three-of-a-kind pays (times the bet)
export const SYMBOLS = [
  { emoji: "🍒", name: "cherry", names: "cherries", w: 6, three: 4 },
  { emoji: "🍋", name: "lemon", names: "lemons", w: 5, three: 5 },
  { emoji: "🔔", name: "bell", names: "bells", w: 4, three: 8 },
  { emoji: "🐟", name: "fish", names: "fish", w: 3, three: 10 },
  { emoji: "🦆", name: "duck", names: "ducks", w: 2, three: 15 },
  { emoji: "💣", name: "bomb", names: "bombs", w: 2, three: 0, boom: true },
  { emoji: "💎", name: "gem", names: "gems", w: 1, three: 25, jackpot: true },
];
export const START = 100;
const MIN_BET = 1, MAX_BET = 50, DEFAULT_BET = 5, POT_START = 100, POT_CUT = 0.1, COOLDOWN_MS = 8000;

export class Slots {
  // rand(n): a whole number from 0 to n-1
  constructor({ file, rand = (n) => randomInt(0, n), now = () => Date.now(), cooldownMs = COOLDOWN_MS, cmd = "`", day = (t) => new Date(t).toISOString().slice(0, 10) } = {}) {
    Object.assign(this, { file, rand, now, cooldownMs, cmd, day });
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.players ??= {};
    this.state.pot ??= POT_START;
    this.last = new Map(); // nick -> last spin
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  #p(nick) {
    const k = low(nick);
    const p = (this.state.players[k] ??= { nick, credits: START, spins: 0, wins: 0, won: 0, biggest: 0, jackpots: 0, booms: 0, peak: START });
    p.nick = nick;
    return p;
  }
  #reel() {
    const total = SYMBOLS.reduce((a, s) => a + s.w, 0);
    let r = this.rand(total);
    for (const s of SYMBOLS) { if (r < s.w) return s; r -= s.w; }
    return SYMBOLS[0];
  }
  // what a line pays: { mult, why, boom, jackpot }
  #pays(reels) {
    const [a, b, c] = reels;
    if (a === b && b === c) {
      if (a.boom) return { mult: 0, boom: true, why: `Three ${a.names}! The machine blows up and takes a second bet with it.` };
      if (a.jackpot) return { mult: a.three, jackpot: true, why: `THREE ${a.names.toUpperCase()}! JACKPOT!` };
      return { mult: a.three, why: `Three ${a.names}!` };
    }
    const cherries = reels.filter((s) => s.name === "cherry").length;
    if (cherries === 2) return { mult: 2, why: "Two cherries." };
    if (cherries === 1) return { mult: 1, why: "A cherry: your bet back." };
    return { mult: 0, why: "Nothing." };
  }
  // `slots, `slots 20, `slots max
  spin({ nick, bet: raw = "" }) {
    const p = this.#p(nick);
    const now = this.now();
    const wait = this.cooldownMs - (now - (this.last.get(low(nick)) ?? -Infinity));
    if (wait > 0) return { ok: false, quiet: true, message: `The reels are still spinning, ${nick}. Give it ${plural(Math.ceil(wait / 1000), "second")}.` };
    let note = "";
    const first = p.spins === 0;
    // broke: the house tops you up, once a day
    if (p.credits < MIN_BET) {
      if (p.topUp === this.day(now)) return { ok: false, quiet: true, message: `${nick}, you're out of credits. The house tops you up again tomorrow.` };
      p.credits = START;
      p.topUp = this.day(now);
      note = `The house spots ${nick} ${START} credits. `;
    }
    const want = /^(?:max|all|all\s*in)$/i.test(String(raw).trim()) ? MAX_BET : String(raw).trim() === "" ? DEFAULT_BET : Number(String(raw).replace(/[^\d]/g, ""));
    if (!Number.isInteger(want) || want < MIN_BET) return { ok: false, quiet: true, message: `Bet ${MIN_BET} to ${MAX_BET} credits, like ${this.cmd}slots 20 (just ${this.cmd}slots bets ${DEFAULT_BET}).` };
    const bet = Math.min(want, MAX_BET, p.credits);
    this.last.set(low(nick), now);
    const reels = [this.#reel(), this.#reel(), this.#reel()];
    const r = this.#pays(reels);
    p.spins++;
    let win = 0, lost = bet;
    if (r.boom) { lost = Math.min(p.credits, bet * 2); p.booms++; }
    else if (r.jackpot) { win = bet * r.mult + Math.floor(this.state.pot); lost = 0; p.jackpots++; }
    else if (r.mult) { win = bet * r.mult; lost = 0; }
    const pot = r.jackpot ? Math.floor(this.state.pot) : 0;
    if (r.jackpot) this.state.pot = POT_START;
    else if (lost) this.state.pot = Math.round((this.state.pot + lost * POT_CUT) * 10) / 10; // a tenth of every loss, kept to a tenth; shown whole
    p.credits += win - (win ? bet : lost);
    const net = win - bet;
    if (net > 0) { p.wins++; p.won += net; p.biggest = Math.max(p.biggest, net); }
    p.peak = Math.max(p.peak ?? START, p.credits);
    this.save();
    const line = reels.map((s) => s.emoji).join(" ");
    const said = `(${reels.map((s) => s.name).join(", ")})`;
    const result = r.jackpot ? `${r.why} ${nick} wins ${win} credits, the ${pot}-credit pot included!`
      : r.boom ? `${r.why} ${nick} loses ${lost}.`
      : win > bet ? `${r.why} ${nick} wins ${win}!`
      : win === bet ? r.why : `${r.why} ${nick} loses ${bet}.`;
    const rules = first ? ` (First spin: everyone starts with ${START} credits, just for fun. Bet ${MIN_BET} to ${MAX_BET} with ${this.cmd}slots 20. Three of a kind pays, cherries pay back, three bombs cost double, three gems win the jackpot, now ${Math.floor(this.state.pot)}.)` : "";
    return { ok: true, win, bet, lost, net, jackpot: Boolean(r.jackpot), boom: Boolean(r.boom), reels: reels.map((s) => s.name),
      message: `${note}🎰 ${nick} bets ${bet}: ${line} ${said}. ${result} ${nick} has ${plural(p.credits, "credit")}.${rules}` };
  }
  credits(nick) {
    const p = this.state.players[low(nick)];
    return { ok: true, message: p ? `${p.nick} has ${plural(p.credits, "credit")} (${plural(p.spins, "spin")}, biggest win ${p.biggest}${p.jackpots ? `, ${plural(p.jackpots, "jackpot")}` : ""}). The jackpot is ${Math.floor(this.state.pot)}.`
      : `${nick} hasn't played the slots yet. Everyone starts with ${START} credits. The jackpot is ${Math.floor(this.state.pot)}.` };
  }
  board() {
    const ps = Object.values(this.state.players).filter((p) => p.spins).sort((a, b) => b.credits - a.credits).slice(0, 5);
    if (!ps.length) return { ok: true, message: `Nobody has played the slots yet. The jackpot is ${Math.floor(this.state.pot)}.` };
    const rich = ps.map((p, i) => `${i + 1}. ${p.nick} ${p.credits}`).join(", ");
    const big = Object.values(this.state.players).sort((a, b) => b.biggest - a.biggest)[0];
    return { ok: true, message: `Slots, most credits: ${rich}. Biggest win: ${big.nick}, ${big.biggest}. The jackpot is ${Math.floor(this.state.pot)}.` };
  }
  forget(nick) {
    if (!this.state.players[low(nick)]) return "";
    delete this.state.players[low(nick)];
    this.save();
    return "slots credits";
  }
}
