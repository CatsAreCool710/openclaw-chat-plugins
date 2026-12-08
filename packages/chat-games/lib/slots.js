// Slots: `slots pulls the lever. Credits only (no real money): everyone starts with 100, and anyone who
// goes broke gets topped back up to 100 once a day. Three reels of symbols from around the channel's
// games, said as words (an emoji row reads badly with a screen reader); three of a kind pays, cherries pay back, three bombs blow up a second bet, and three gems win
// the progressive jackpot (a cut of every losing bet goes in). Add-ons can add symbols to SYMBOLS.
import fs from "node:fs";
import path from "node:path";
import { randomInt } from "node:crypto";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// emoji (kept for add-ons; the reels are said as names), weight on a reel, three-of-a-kind pays (times the bet);
// one/two: what one or two of it pays when it isn't three of a kind (one: 1 is the bet back)
export const SYMBOLS = [
  { emoji: "🍒", name: "cherry", names: "cherries", w: 6, three: 4, one: 1, two: 2 },
  { emoji: "🍋", name: "lemon", names: "lemons", w: 5, three: 5 },
  { emoji: "🔔", name: "bell", names: "bells", w: 4, three: 8 },
  { emoji: "🐟", name: "fish", names: "fish", w: 3, three: 10 },
  { emoji: "🦆", name: "duck", names: "ducks", w: 2, three: 15 },
  { emoji: "💣", name: "bomb", names: "bombs", w: 2, three: 0, boom: true },
  { emoji: "💎", name: "gem", names: "gems", w: 1, three: 25, jackpot: true },
];
export const START = 100;
const list = (xs) => xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs.join("");
// the payouts in a sentence or two, from SYMBOLS as it is now (add-ons may have added some)
export function payRules() {
  const plain = SYMBOLS.filter((s) => s.three && !s.jackpot && !s.boom).sort((a, b) => a.three - b.three);
  const back = SYMBOLS.filter((s) => s.one || s.two);
  const boom = SYMBOLS.filter((s) => s.boom), gem = SYMBOLS.filter((s) => s.jackpot);
  return [
    `Three of a kind pays ${list(plain.map((s, i) => `${s.names} ${s.three}${i ? "" : " times your bet"}`))}.`,
    back.length ? `One ${list(back.map((s) => s.name)).replace(/ and /, " or ")} gives your bet back, two pay double.` : "",
    boom.length ? `Three ${boom[0].names} blow up the machine and cost a second bet.` : "",
    gem.length ? `Three ${gem[0].names} pay ${gem[0].three} times plus the jackpot, which grows with every losing bet.` : "",
  ].filter(Boolean).join(" ");
}
export const MIN_BET = 1, MAX_BET = 50, DEFAULT_BET = 5;
const POT_START = 100, POT_CUT = 0.1, COOLDOWN_MS = 8000;
// "", "20", "max": the bet wanted (not yet capped at what the player has); null when it isn't one
export function parseBet(raw) {
  const t = String(raw ?? "").trim();
  if (/^(?:max|all|all\s*in)$/i.test(t)) return MAX_BET;
  if (t === "") return DEFAULT_BET;
  if (!/^\d+$/.test(t.replace(/[,\s]|credits?$/gi, ""))) return null;
  const n = Number(t.replace(/[,\s]|credits?$/gi, ""));
  return Number.isInteger(n) && n >= MIN_BET ? Math.min(n, MAX_BET) : null;
}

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
  // The wallet, shared with blackjack: the player's record, topped up to START if they're broke and
  // haven't been topped up today. { p, note } or { p, broke, message }. The caller saves.
  fund(nick) {
    const p = this.#p(nick);
    if (p.credits >= MIN_BET) return { p, note: "" };
    // credits out on the blackjack table aren't gone: no top-up until that hand is settled
    if (this.state.bjHands?.[low(nick)]) return { p, broke: true, message: `${nick}, your credits are on the blackjack table. Finish that hand first (${this.cmd}hit or ${this.cmd}stand).` };
    const today = this.day(this.now());
    if (p.topUp === today) return { p, broke: true, message: `${nick}, you're out of credits. The house tops you up again tomorrow.` };
    p.credits = START;
    p.topUp = today;
    return { p, note: `The house spots ${nick} ${START} credits. ` };
  }
  player(nick) { return this.state.players[low(nick)]; }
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
    // otherwise the best of the symbols that pay on their own (a cherry, two cherries)
    let best = { mult: 0, why: "Nothing." };
    for (const s of new Set(reels)) {
      const n = reels.filter((x) => x === s).length;
      const mult = (n === 2 ? s.two : s.one) ?? 0;
      if (mult > best.mult) best = { mult, why: n === 2 ? `Two ${s.names}.` : `${/^[aeiou]/i.test(s.name) ? "An" : "A"} ${s.name}: your bet back.` };
    }
    return best;
  }
  // `slots, `slots 20, `slots max
  spin({ nick, bet: raw = "" }) {
    const now = this.now();
    const wait = this.cooldownMs - (now - (this.last.get(low(nick)) ?? -Infinity));
    if (wait > 0) return { ok: false, quiet: true, message: `The reels are still spinning, ${nick}. Give it ${plural(Math.ceil(wait / 1000), "second")}.` };
    const want = parseBet(raw);
    if (want == null) return { ok: false, quiet: true, message: `Bet ${MIN_BET} to ${MAX_BET} credits, like ${this.cmd}slots 20 (just ${this.cmd}slots bets ${DEFAULT_BET}).` };
    // only now is there a player (a bad bet or a wait leaves no record behind)
    const f = this.fund(nick);
    if (f.broke) return { ok: false, quiet: true, message: f.message };
    const p = f.p;
    const first = p.spins === 0;
    const note = f.note;
    const bet = Math.min(want, p.credits);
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
    const has = `${plural(p.credits, "credit")}`;
    const result = r.jackpot ? `${r.why} ${nick} wins ${win} credits, the ${pot}-credit pot included, and has ${has}.`
      : r.boom ? `${r.why} ${nick} loses ${lost} and has ${has} left.`
      : win > bet ? `${r.why} ${nick} wins ${win} and has ${has}.`
      : win === bet ? `${r.why} ${nick} has ${has}.` : `${r.why} ${nick} loses ${bet} and has ${has} left.`;
    const back = SYMBOLS.filter((s) => s.one).map((s) => s.name);
    const rules = first ? ` First spin: everyone starts with ${START} credits, just for fun. Bet ${MIN_BET} to ${MAX_BET}, like ${this.cmd}slots 20. Three of a kind pays${back.length ? `, a ${list(back).replace(/ and /, " or ")} gives your bet back` : ""}, three bombs cost double, three gems win the jackpot (${Math.floor(this.state.pot)} now). ${this.cmd}slots help has the payouts.` : "";
    return { ok: true, win, bet, lost, net, jackpot: Boolean(r.jackpot), boom: Boolean(r.boom), reels: reels.map((s) => s.name),
      hint: "Don't repeat the reels or the numbers in your own sentence, and add no emoji to them.",
      message: `${note}${nick} bets ${bet} and spins: ${reels.map((s) => s.name).join(", ")}. ${result}${rules}` };
  }
  credits(nick) {
    const p = this.state.players[low(nick)];
    const hands = p?.bj?.hands ?? 0;
    const played = [p?.spins ? `${plural(p.spins, "spin")}, biggest slots win ${p.biggest}${p.jackpots ? `, ${plural(p.jackpots, "jackpot")}` : ""}` : "", hands ? `${plural(hands, "blackjack hand")}, ${p.bj.wins} won` : ""].filter(Boolean).join("; ");
    return { ok: true, message: p ? `${p.nick} has ${plural(p.credits, "credit")}${played ? ` (${played})` : ""}. The jackpot is ${Math.floor(this.state.pot)}.`
      : `${nick} hasn't played slots or blackjack yet. Everyone starts with ${START} credits. The jackpot is ${Math.floor(this.state.pot)}.` };
  }
  board() {
    const ps = Object.values(this.state.players).filter((p) => p.spins || p.bj?.hands).sort((a, b) => b.credits - a.credits).slice(0, 5);
    if (!ps.length) return { ok: true, message: `Nobody has played the slots yet. The jackpot is ${Math.floor(this.state.pot)}.` };
    const rich = ps.map((p, i) => `${i + 1}. ${p.nick} ${p.credits}`).join(", ");
    const big = Object.values(this.state.players).filter((p) => p.spins).sort((a, b) => b.biggest - a.biggest)[0] ?? { nick: "nobody", biggest: 0 };
    return { ok: true, message: `Most credits (slots and blackjack): ${rich}. Biggest slots win: ${big.nick}, ${big.biggest}. The jackpot is ${Math.floor(this.state.pot)}.` };
  }
  forget(nick) {
    if (!this.state.players[low(nick)]) return "";
    delete this.state.players[low(nick)];
    this.save();
    return "slots and blackjack credits";
  }
}
