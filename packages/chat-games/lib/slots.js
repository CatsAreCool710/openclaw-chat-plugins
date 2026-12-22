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
// Machine tricks: now and then a spin leaves something behind for that player's next spin (said
// at once, so nobody is caught out). Some help, some don't; the payback stays under 100%.
export const TRICK_CHANCE = 0.07;
// Credits from other games, paid into the same wallet: a coin fished up, a bingo win, an achievement,
// a clean getaway from the swear jar.
// Small, and capped per person per day for each, so nothing can be farmed for credits.
export const BONUS_CAPS = { fish: 50, bingo: 50, achievement: 100, jar: 50, ducks: 50 };
const NO_REPEAT = "Don't repeat the numbers or what the machine does next in your own sentence.";
export const TRICKS = [
  { kind: "hot", w: 1, set: () => "The lights start flashing: whatever your next spin pays, it pays double.", now: "The lights are still flashing" },
  { kind: "free", w: 2, set: () => "A token rattles into the tray: if your next spin loses, it's on the house.", now: "The token's in the slot" },
  { kind: "nudge", w: 2, set: () => "The third reel has gone wobbly: next spin, if two reels match, it nudges to make three.", now: "The wobbly reel is ready" },
  { kind: "sticky", w: 2, set: (s) => `The first reel sticks on ${s.name}: it stays put for your next spin.`, now: "The first reel stuck" },
  { kind: "cold", w: 4, set: () => "The machine grumbles and goes cold: your next spin's winnings are halved.", now: "The machine's still sulking" },
];
const POT_START = 100, POT_CUT = 0.1, COOLDOWN_MS = 8000;
// "", "20", "max": the bet wanted (not yet capped at what the player has); null when it isn't one
export function parseBet(raw) {
  const t = String(raw ?? "").trim().replace(/[.!?]+$/, "");
  if (/^(?:max|all|all\s*in)$/i.test(t)) return MAX_BET;
  if (t === "") return DEFAULT_BET;
  // ("5 5" isn't 55)
  const digits = t.replace(/\s*credits?$/i, "").replace(/(\d),(?=\d{3}(?:\D|$))/g, "$1");
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return Number.isInteger(n) && n >= MIN_BET ? Math.min(n, MAX_BET) : null;
}

export class Slots {
  // rand(n): a whole number from 0 to n-1
  // chance(n): the same, for the machine's tricks, kicks and rigging (kept apart so the reels can be tested alone)
  constructor({ file, rand = (n) => randomInt(0, n), chance = (n) => randomInt(0, n), now = () => Date.now(), cooldownMs = COOLDOWN_MS, cmd = "`", day = (t) => new Date(t).toISOString().slice(0, 10) } = {}) {
    Object.assign(this, { file, rand, chance, now, cooldownMs, cmd, day });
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
  // what's left of today's cap for credits from that game
  bonusLeft(nick, kind) {
    const b = this.state.players[low(nick)]?.bonus;
    const used = b?.day === this.day(this.now()) ? b[kind] ?? 0 : 0;
    return Math.max(0, (BONUS_CAPS[kind] ?? 0) - used);
  }
  // pays up to `amount` from another game into the wallet; returns what it paid (0 once today's cap is reached)
  bonus(nick, kind, amount) {
    const n = Math.min(Math.max(0, Math.floor(Number(amount) || 0)), this.bonusLeft(nick, kind));
    if (!n) return 0;
    const p = this.#p(nick), today = this.day(this.now());
    if (p.bonus?.day !== today) p.bonus = { day: today };
    p.bonus[kind] = (p.bonus[kind] ?? 0) + n;
    p.credits += n;
    p.bonusTotal = (p.bonusTotal ?? 0) + n;
    p.peak = Math.max(p.peak ?? START, p.credits);
    this.save();
    return n;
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
    // an easter egg: there are no sevens on this machine (an ordinary bet, not an all-in)
    const sevens = /^\s*777\s*$/.test(String(raw)) ? `There are no sevens on this machine. ${DEFAULT_BET} credits it is. ` : "";
    const want = sevens ? DEFAULT_BET : parseBet(raw);
    if (want == null) return { ok: false, quiet: true, message: `Bet ${MIN_BET} to ${MAX_BET} credits, like ${this.cmd}slots 20 (just ${this.cmd}slots bets ${DEFAULT_BET}).` };
    // only now is there a player (a bad bet or a wait leaves no record behind)
    const f = this.fund(nick);
    if (f.broke) return { ok: false, quiet: true, message: f.message };
    const p = f.p;
    const first = p.spins === 0;
    const note = f.note;
    // a trick left over from their last spin; it holds the bet it was set at, so nobody can bet
    // small until a good one turns up and then bet big
    const nx = p.next ?? null;
    delete p.next;
    const bet = Math.min(nx?.bet ?? want, p.credits);
    const held = nx?.bet != null && nx.bet !== want ? `The machine holds the bet at ${nx.bet}. ` : "";
    this.last.set(low(nick), now);
    const reels = [nx?.kind === "sticky" ? SYMBOLS.find((s) => s.name === nx.name) ?? this.#reel() : this.#reel(), this.#reel(), this.#reel()];
    let pre = "";
    if (nx?.kind === "nudge") {
      const pair = SYMBOLS.find((s) => !s.boom && !s.jackpot && reels.filter((x) => x === s).length === 2);
      if (pair) { reels[reels.findIndex((x) => x !== pair)] = pair; pre = "The wobbly reel nudges over to match. "; }
      else pre = "The wobbly reel had nothing to nudge toward. ";
    }
    const r = this.#pays(reels);
    p.spins++;
    let win = 0, lost = bet;
    const gain = (base) => (nx?.kind === "hot" && base > 0 ? base * 2 : nx?.kind === "cold" && base > bet ? bet + Math.floor((base - bet) / 2) : base);
    if (r.boom) { lost = Math.min(p.credits, bet * 2); p.booms++; }
    else if (r.jackpot) { win = gain(bet * r.mult) + Math.floor(this.state.pot); lost = 0; p.jackpots++; }
    else if (r.mult) { win = gain(bet * r.mult); lost = 0; }
    if (nx?.kind === "hot") pre += win ? "The flashing lights pay double! " : "The flashing lights fizzle out: nothing to double. ";
    if (nx?.kind === "cold") pre += win > bet ? "The cold machine pays half. " : "";
    if (nx?.kind === "free" && !win) { lost = 0; pre += "The token covers it. "; }
    else if (nx?.kind === "free") pre += "Didn't need the token. ";
    const pot = r.jackpot ? Math.floor(this.state.pot) : 0;
    if (r.jackpot) this.state.pot = POT_START;
    else if (lost) this.state.pot = Math.round((this.state.pot + lost * POT_CUT) * 10) / 10; // a tenth of every loss, kept to a tenth; shown whole
    p.credits += win - (win ? bet : lost);
    const net = win ? win - bet : -lost;
    if (net > 0) { p.wins++; p.won += net; p.biggest = Math.max(p.biggest, net); }
    p.peak = Math.max(p.peak ?? START, p.credits);
    // maybe a trick for next time (not on a first spin: there's enough to take in)
    let trick = "";
    if (!first && !r.jackpot && this.chance(1000) < TRICK_CHANCE * 1000) {
      // a gem never sticks (that would be a jackpot on a plate)
      const pool = TRICKS.filter((c) => !(c.kind === "sticky" && reels[0].jackpot));
      const tw = pool.reduce((a, t) => a + t.w, 0);
      let x = this.chance(tw), t = pool[0];
      for (const c of pool) { if (x < c.w) { t = c; break; } x -= c.w; }
      p.next = { kind: t.kind, bet, ...(t.kind === "sticky" ? { name: reels[0].name } : {}) };
      p.tricks = (p.tricks ?? 0) + 1;
      trick = ` ${t.set(reels[0])} It holds your bet at ${bet} for that spin.`;
    }
    this.save();
    const has = `${plural(p.credits, "credit")}`;
    const result = r.jackpot ? `${r.why} ${nick} wins ${win} credits, the ${pot}-credit pot included, and has ${has}.`
      : r.boom ? (lost ? `${r.why} ${nick} loses ${lost} and has ${has} left.` : `${r.why} ${nick} still has ${has}.`)
      : win > bet ? `${r.why} ${nick} wins ${win} and has ${has}.`
      : win === bet ? `${r.why} ${nick} has ${has}.` : !lost ? `${r.why} ${nick} still has ${has}.` : `${r.why} ${nick} loses ${bet} and has ${has} left.`;
    const back = SYMBOLS.filter((s) => s.one).map((s) => s.name);
    const rules = first ? ` First spin: everyone starts with ${START} credits, just for fun. Bet ${MIN_BET} to ${MAX_BET}, like ${this.cmd}slots 20. Three of a kind pays${back.length ? `, a ${list(back).replace(/ and /, " or ")} gives your bet back` : ""}, three bombs cost double, three gems win the jackpot (${Math.floor(this.state.pot)} now). ${this.cmd}slots help has the payouts.` : "";
    return { ok: true, win, bet, lost, net, jackpot: Boolean(r.jackpot), boom: Boolean(r.boom), reels: reels.map((s) => s.name), trick: p.next?.kind ?? null, used: nx?.kind ?? null,
      hint: "Don't repeat the reels, the numbers or what the machine does next in your own sentence, and add no emoji to them.",
      message: `${sevens}${note}${held}${nick} bets ${bet} and spins: ${reels.map((s) => s.name).join(", ")}. ${pre}${result}${trick}${rules}` };
  }
  // `slots rig: a dirty trick, once a day. A third of the time it works (the next spin pays double
  // winnings); otherwise the casino's security catches them: a fine, and a cold machine.
  rig(nick) {
    const p = this.#p(nick);
    const today = this.day(this.now());
    if (p.rigged === today) return { ok: false, quiet: true, message: `${nick}, security has your photo pinned up for today. Try again tomorrow.` };
    if (p.next) return { ok: false, quiet: true, message: `${nick}, the machine's already up to something for your next spin. Spin first.` };
    p.rigged = today;
    if (this.chance(3) === 0) {
      p.next = { kind: "hot", bet: DEFAULT_BET };
      p.rigWins = (p.rigWins ?? 0) + 1;
      this.save();
      return { ok: true, hint: NO_REPEAT, message: `${nick} jiggles a bent paperclip in the slot machine's coin slot, and the lights start flashing. Nobody saw a thing: whatever ${nick}'s next spin pays, at ${DEFAULT_BET} credits, it pays double.` };
    }
    const fine = Math.min(p.credits, 10);
    p.credits -= fine;
    p.next = { kind: "cold", bet: DEFAULT_BET };
    p.rigCaught = (p.rigCaught ?? 0) + 1;
    this.save();
    return { ok: true, hint: NO_REPEAT, message: `${nick} tries to rig the slot machine with a bent paperclip, and a security guard taps ${nick} on the shoulder. ` +
      `${fine ? `A ${fine}-credit fine, ` : "No credits to fine, "}and the machine goes cold: ${nick}'s next spin, at ${DEFAULT_BET} credits, pays half winnings.` };
  }
  // `slots kick: give the machine a kick, once a day. Sometimes it coughs up a few credits,
  // usually nothing, and now and then it takes offence (a cold next spin).
  kick(nick) {
    const p = this.#p(nick);
    const today = this.day(this.now());
    if (p.kicked === today) return { ok: false, quiet: true, message: `${nick}, the machine is still glaring at you from this morning. Once a day.` };
    p.kicked = today;
    const x = this.chance(10);
    let message;
    if (x < 4) { const n = 1 + this.chance(10); p.credits += n; p.peak = Math.max(p.peak ?? START, p.credits); p.kickWins = (p.kickWins ?? 0) + 1; message = `${nick} kicks the slot machine. It coughs up ${plural(n, "credit")}. ${nick} has ${plural(p.credits, "credit")}.`; }
    else if (x < 8) message = `${nick} kicks the slot machine. It clunks, and that's all.`;
    else if (p.next) message = `${nick} kicks the slot machine. It glares, but it's already up to something for ${nick}'s next spin.`;
    else { p.next = { kind: "cold", bet: DEFAULT_BET }; message = `${nick} kicks the slot machine, and it takes offence: it goes cold, and ${nick}'s next spin, at ${DEFAULT_BET} credits, pays half winnings.`; }
    this.save();
    return { ok: true, message, hint: NO_REPEAT };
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
