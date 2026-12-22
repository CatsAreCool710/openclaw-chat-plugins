// The swear jar: every cuss said in a channel puts money in the jar, priced by how strong it is
// (a "heck" is 5 cents, an f-word 50 cents, the strongest a dollar), so it fills slowly. Counted from channel lines only (never private
// messages), never the bot's own, and never anyone who has opted out of being logged. Each word is
// counted, per person and for the channel, for the jar's own boards and achievements. Now and then
// the jar gets a mention when it passes a round number, with what it could buy by now.
import fs from "node:fs";
import path from "node:path";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
export const money = (cents) => (cents % 100 ? `$${(cents / 100).toFixed(2)}` : `$${cents / 100}`);
// a price: "10 cents", "$1"
const price = (c) => (c < 100 ? `${c} cents` : money(c));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Families: the root, its price in cents, a kind (mild, british) and its words. Whole words only
// (so "class", "Scunthorpe", "assess", "hello" and "shitake" are safe).
export const FAMILIES = [
  { root: "heck", cents: 5, kind: "mild", words: ["heck", "heckin"] },
  { root: "frick", cents: 5, kind: "mild", words: ["frick", "fricks", "fricking", "frickin", "fricken", "fricked"] },
  { root: "darn", cents: 5, kind: "mild", words: ["darn", "darned", "darnit", "dang", "dangit", "dagnabbit"] },
  { root: "frak", cents: 5, kind: "mild", words: ["frak", "frakking", "frakkin"] },
  { root: "crap", cents: 10, words: ["crap", "craps", "crappy", "crapped", "crapping"] },
  { root: "damn", cents: 10, words: ["damn", "damned", "damnit", "dammit", "goddamn", "goddammit", "goddamnit", "damns"] },
  { root: "hell", cents: 10, words: ["hell", "hellish"] },
  { root: "piss", cents: 10, words: ["piss", "pissed", "pissing", "pisses", "pissy", "pisser"] },
  { root: "ass", cents: 10, words: ["ass", "asses", "asshole", "assholes", "jackass", "dumbass", "smartass", "badass", "asshat"] },
  { root: "bloody", cents: 10, kind: "british", words: ["bloody"] },
  { root: "bugger", cents: 10, kind: "british", words: ["bugger", "buggered", "buggering"] },
  { root: "arse", cents: 10, kind: "british", words: ["arse", "arses", "arsehole", "arseholes"] },
  { root: "shit", cents: 25, words: ["shit", "shits", "shitty", "shitting", "shitted", "bullshit", "horseshit", "shithead", "shitshow", "shite", "shites", "shitstorm", "dipshit", "shitfaced"] },
  { root: "bitch", cents: 25, words: ["bitch", "bitches", "bitching", "bitchy"] },
  { root: "bastard", cents: 25, words: ["bastard", "bastards"] },
  { root: "dick", cents: 25, words: ["dick", "dicks", "dickhead", "dickheads"] },
  { root: "cock", cents: 25, words: ["cock", "cocks", "cockup"] },
  { root: "prick", cents: 25, words: ["prick", "pricks"] },
  { root: "bollocks", cents: 25, kind: "british", words: ["bollocks", "bollocksed"] },
  { root: "wanker", cents: 25, kind: "british", words: ["wanker", "wankers", "wank", "wanking", "wankin"] },
  { root: "douche", cents: 10, words: ["douche", "douches", "douchebag", "douchebags"] },
  { root: "tosser", cents: 25, kind: "british", words: ["tosser", "tossers", "bellend", "bellends"] },
  { root: "cocksucker", cents: 50, words: ["cocksucker", "cocksuckers"] },
  { root: "twat", cents: 50, kind: "british", words: ["twat", "twats"] },
  { root: "fuck", cents: 50, words: ["fuck", "fucks", "fucked", "fucker", "fuckers", "fucking", "fuckin", "fuckery", "fuckwit", "clusterfuck", "fuckface", "fuckhead", "fuckoff"] },
  { root: "cunt", cents: 100, words: ["cunt", "cunts", "cunty", "cunting", "cuntface"] },
  { root: "motherfucker", cents: 100, words: ["motherfucker", "motherfuckers", "motherfucking", "motherfuckin"] },
];
// Elf swears ("elfing awesome", "elf you"): a festive nickel each, from December 1 to New Year's Day.
FAMILIES.push({ root: "elf", cents: 5, kind: "festive", words: ["elfing", "elfed", "elf you", "elf off", "what the elf", "holy elf", "motherelfer", "motherelfing"] });
const isYule = (ms) => { const d = new Date(ms); return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() === 1); };
const FAMILY_OF = new Map(FAMILIES.flatMap((f) => f.words.map((w) => [w, f])));
// ("the elf you made is cute" and "what the elf did" are about an elf)
const asPattern = (w) => (/^elf /.test(w) ? `(?<!\\b(?:the|an|that|this|which|my|your|his|her|their|our|little|[a-z]+y) )${w}` : w === "what the elf" ? `${w}(?=\\W*(?:$|[.!?,;:]))` : w);
const wordsRe = () => new RegExp(`(?<![\\w'])(?:${[...FAMILY_OF.keys()].sort((a, b) => b.length - a.length).map(asPattern).join("|")})(?![\\w'])`, "gi");
let RE = wordsRe();
// more words for the jar, from an add-on: [{ root, cents, words: [] }] (plain lowercase words); the same root again does nothing
export function addFamilies(list) {
  for (const f of list ?? []) {
    const words = (f.words ?? []).map((w) => String(w).toLowerCase()).filter((w) => /^[a-z][a-z' ]*$/.test(w) && !FAMILY_OF.has(w));
    if (!f.root || !(f.cents > 0) || !words.length || FAMILIES.some((x) => x.root === f.root)) continue;
    const fam = { root: f.root, cents: f.cents, words };
    FAMILIES.push(fam);
    for (const w of words) FAMILY_OF.set(w, fam);
  }
  RE = wordsRe();
}
export function dropFamily(root) {
  const i = FAMILIES.findIndex((x) => x.root === root);
  if (i < 0) return;
  for (const w of FAMILIES[i].words) FAMILY_OF.delete(w);
  FAMILIES.splice(i, 1);
  RE = wordsRe();
}
const MAX_PER_LINE = 5;

// What the jar could buy by now, for the ding and `jar (the biggest thing it can afford).
const BUYS = [
  [500, "a fancy coffee"], [1000, "a large pizza"], [1500, "a bucket of fried chicken"], [2000, "a round of milkshakes"],
  [2500, "a duck-shaped pool float"], [3000, "a very nice fishing lure"], [4000, "a karaoke night"], [5000, "a pizza party"],
  [7500, "a bouncy castle for an afternoon"], [10000, "a weekend cabin, if everyone chips in for snacks"], [20000, "a used kayak"],
  [50000, "a hot tub. Nobody's sure where it would go"],
];
// spending by vote, stealing, and clean streaks
const VOTES_NEEDED = 3;            // whoever asks, and two more
const VOTE_MS = 2 * 60_000;
const STEAL_EVERY = 60 * 60_000;   // one try an hour each
const STEAL_MIN = 50;              // not worth the risk under 50 cents
const STEAL_MAX = 150;
const STEAL_ODDS = 0.4;            // a clean getaway
const DUCK_GUARD = 0.25;           // someone around has duck friends keeping watch
const LOCK_MS = 30 * 60_000;       // padlocked after two caught in a row
const SAINT_LINES = 20;            // clean lines it takes, on top of a day
const HALO_CENTS = 50;             // a saint's next cuss is free up to this
const DAY = 24 * 60 * 60_000;
// Other things that might be guarding the jar, from add-ons: { chance, line: (nick) => "what happens",
// stat: "jarSprayed" (counted on the thief), caught: (nick) => {} (anything else it sets off) }.
// Each is tried before the ducks.
export const GUARDS = [];
const andList = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0] ?? "");
const sum = (xs) => xs.reduce((a, x) => a + (x.cents ?? 0), 0);
const ago = (ms) => {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 60) return m <= 1 ? "just now" : `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? "an hour ago" : `${h} hours ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
};
export const buys = (cents) => [...BUYS].reverse().find(([c]) => cents >= c)?.[1] ?? "";

export const cussesIn = (text, now = Date.now()) => (String(text ?? "").match(RE) ?? []).map(low)
  .filter((w) => FAMILY_OF.get(w)?.kind !== "festive" || isYule(now)).slice(0, MAX_PER_LINE);
export function countCusses(text) { return cussesIn(text).length; }

export class SwearJar {
  constructor({ file, now = () => Date.now(), every = 500, rand = Math.random } = {}) {
    Object.assign(this, { file, now, every, rand });
    this.votes = new Map(); // chan -> { by, item, yes: Set, until }
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.players ??= {}; // nick -> { nick, cusses, cents, words: { word: n }, roots: { root: n }, mild, british, biggest, firstAt, lastAt }
    this.state.total ??= 0;    // cents
    this.state.stolen ??= [];  // [{ cents, by, at }]: clean getaways
    // all-time totals (the lists keep only the last 50)
    this.state.spentCents ??= sum(this.state.spent ?? []);
    this.state.spentCount ??= (this.state.spent ?? []).length;
    this.state.stolenCents ??= sum(this.state.stolen);
    this.state.returnedCents ??= sum(this.state.returned ?? []);
    this.dirty = false;
    // jars from before families and the channel's own counts: worked out from each person's words
    if (!this.state.words) {
      this.state.words = {};
      for (const p of Object.values(this.state.players)) {
        p.roots ??= {}; p.mild ??= 0; p.british ??= 0; p.biggest ??= 0;
        for (const [w, n] of Object.entries(p.words ?? {})) {
          this.state.words[w] = (this.state.words[w] ?? 0) + n;
          const f = FAMILY_OF.get(w);
          if (!f) continue;
          p.roots[f.root] = (p.roots[f.root] ?? 0) + n;
          if (f.kind === "mild") p.mild += n;
          if (f.kind === "british") p.british += n;
        }
      }
      this.dirty = true;
    }
  }
  save() {
    if (!this.file || !this.dirty) return;
    this.dirty = false;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  #p(nick) {
    const k = low(nick);
    const p = (this.state.players[k] ??= { nick, cusses: 0, cents: 0, words: {} });
    p.nick = nick;
    p.roots ??= {};
    for (const k2 of ["mild", "british", "biggest"]) p[k2] ??= 0;
    return p;
  }
  // A channel line. Returns a line to announce when the jar passes a round number, else "".
  heard(nick, text) {
    // arguing about a word ("darn isn't a cuss word", "is shit even a swear?") isn't using it
    if (/\b(?:cuss|swear|curse)\s*-?\s*words?\b|\b(?:not|isn'?t|ain'?t|never)\s+(?:a\s+|even\s+a\s+)?(?:cuss|swear|curse)/i.test(String(text ?? ""))) return "";
    const words = cussesIn(text, this.now());
    if (!nick) return "";
    if (!words.length) return this.#clean(nick);
    const p = this.#p(nick);
    const before = this.state.total, mineBefore = p.cents;
    let cents = 0;
    for (const w of words) {
      const f = FAMILY_OF.get(w);
      cents += f.cents;
      p.words[w] = (p.words[w] ?? 0) + 1;
      p.roots[f.root] = (p.roots[f.root] ?? 0) + 1;
      if (f.kind === "mild") p.mild++;
      if (f.kind === "british") p.british++;
      this.state.words[w] = (this.state.words[w] ?? 0) + 1;
    }
    let halo = "";
    if (p.halo) {
      const free = Math.min(cents, HALO_CENTS);
      cents -= free;
      delete p.halo;
      halo = `😇 ${nick}'s halo slips! That one's on the house (${price(free)} off).`;
    }
    p.clean = 0;
    delete p.saint;
    p.cusses += words.length;
    p.cents += cents;
    p.biggest = Math.max(p.biggest, words.length);
    p.firstAt ??= this.now();
    p.lastAt = this.now();
    this.state.total += cents;
    this.dirty = true;
    const mark = Math.floor(this.state.total / this.every) * this.every;
    if (Math.floor(this.state.total / this.every) > Math.floor(before / this.every)) {
      const b = buys(mark);
      return `🔔 Ding! The swear jar just passed ${money(mark)}, thanks to ${nick}.${b ? ` That's enough for ${b}.` : ""}`;
    }
    if (Math.floor(p.cents / 1000) > Math.floor(mineBefore / 1000))
      return `🫙 ${nick} has now put ${money(Math.floor(p.cents / 1000) * 1000)} in the swear jar all by themself.`;
    return halo;
  }
  // the bot's own cusses: into the jar like everyone's, but on a tab of its own (never on the board)
  ownLine(text) {
    const words = cussesIn(text, this.now());
    if (!words.length) return 0;
    const b = (this.state.bot ??= { cusses: 0, cents: 0, words: {} });
    let cents = 0;
    for (const w of words) { cents += FAMILY_OF.get(w).cents; b.words[w] = (b.words[w] ?? 0) + 1; }
    b.cusses += words.length; b.cents += cents; b.lastAt = this.now(); b.firstAt ??= this.now();
    this.state.total += cents;
    this.dirty = true;
    return cents;
  }
  ownTab(name) {
    const b = this.state.bot;
    if (!b?.cusses) return { ok: true, message: `${name} hasn't put anything in the swear jar yet.` };
    const fav = Object.entries(b.words).sort((x, y) => y[1] - x[1])[0];
    return { ok: true, message: `${name}'s own swear jar tab: ${money(b.cents)} for ${plural(b.cusses, "cuss", "cusses")}, mostly ${fav[0]} (${plural(fav[1], "time")}).` };
  }
  // a clean line from someone who's cussed before: a day and 20 lines clean makes a saint, once a streak
  #clean(nick) {
    const p = this.state.players[low(nick)];
    if (!p?.lastAt) return "";
    p.clean = (p.clean ?? 0) + 1;
    this.dirty = true;
    if (p.clean < SAINT_LINES) return "";
    const days = (this.now() - p.lastAt) / DAY;
    p.bestClean = Math.max(p.bestClean ?? 0, Math.floor(days));
    if (days < 1 || p.saint) return "";
    p.saint = true;
    p.halo = true;
    p.saints = (p.saints ?? 0) + 1;
    return `😇 ${nick} hasn't cussed in a whole day (${plural(p.clean, "clean line")}). Saint! The next one's on the house, up to ${price(HALO_CENTS)}.`;
  }
  #fav(p) { return Object.entries(p.words ?? {}).sort((a, b) => b[1] - a[1])[0]; }
  #ranked() { return Object.values(this.state.players).filter((p) => p.cents > 0).sort((a, b) => b.cents - a.cents); }
  top(n = 3) {
    // everyone tied with the last place shown comes along, so nobody's cut off by a tie
    const all = this.#ranked();
    const ps = all.filter((p, i) => i < n || (n > 0 && all[n - 1] && p.cents === all[n - 1].cents));
    return ps.length ? `Biggest contributors: ${ps.map((p) => `${p.nick} ${money(p.cents)}`).join(", ")}.` : "";
  }
  // what's been spent from the jar, so the total adds up: "$5.85 has gone in and $5.00 has come out
  // (a fancy coffee for Jeremiah)". Only the last three purchases are named.
  #spentLine() {
    const sp = this.state.spent ?? [], st = this.state.stolen ?? [];
    if (!sp.length && !st.length) return "";
    const out = this.state.spentCents, gone = Math.max(0, this.state.stolenCents - this.state.returnedCents); // (what came back isn't gone)
    const named = sp.slice(-3).map((x) => `${x.what}${x.by ? ` for ${x.by}` : ""}`);
    const list = [named.length ? `${sp.length > 3 ? "most recently " : ""}${andList(named)}` : "", gone ? `${money(gone)} stolen` : ""].filter(Boolean).join(", plus ");
    return ` ${money(this.state.total + out + gone)} has gone in and ${money(out + gone)} has come out (${list}).`;
  }
  jar() {
    if (!this.state.total) return { ok: true, message: (this.state.spent ?? []).length && !((this.state.stolen ?? []).at(-1)?.at > this.state.spent.at(-1).at)
      ? `🫙 The swear jar is empty: it's all been spent.${this.#spentLine()}` : (this.state.stolen ?? []).length
      ? `🫙 The swear jar is empty: somebody cleaned it out.${this.#spentLine()}` : "🫙 The swear jar is empty. Everyone's been very polite." };
    const b = buys(this.state.total);
    const w = Object.entries(this.state.words).sort((a, c) => c[1] - a[1])[0];
    return { ok: true, message: `🫙 The swear jar has ${money(this.state.total)} in it${b ? `, enough for ${b}` : ""}.${this.#spentLine()} ${this.top()}${w ? ` The channel's favourite: ${w[0]} (${w[1] === 1 ? "once" : `${w[1]} times`}).` : ""}` };
  }
  #item() { return [...BUYS].reverse().find(([c]) => this.state.total >= c); }
  #tooLittle() { return { ok: false, quiet: true, message: `The jar has ${money(this.state.total)}: not enough to buy anything yet. It takes ${money(BUYS[0][0])}.` }; }
  // the jar (from $5) buys the biggest thing it can; it's kept, so `jar and `jar receipts can say so.
  // Owners spend it alone; anyone else's spend goes to a vote (propose), and backers are who said yes.
  // item: what a vote agreed on (it's still bought only if the jar can afford it)
  spend(by, { backers = [], item: agreed } = {}) {
    if (agreed && this.state.total < agreed[0]) return { ok: false, message: `🗳 The vote passed, but the jar's down to ${money(this.state.total)} now: not enough for ${agreed[1]} any more.` };
    const item = agreed ?? this.#item();
    if (!item) return this.#tooLittle();
    this.state.total -= item[0];
    (this.state.spent ??= []).push({ what: item[1], cents: item[0], by, at: this.now(), ...(backers.length ? { backers } : {}) });
    if (this.state.spent.length > 50) this.state.spent.shift();
    this.state.spentCents += item[0]; this.state.spentCount++;
    const p = this.#p(by);
    p.spends = (p.spends ?? 0) + 1;
    this.dirty = true;
    this.save();
    const n = this.state.spentCount;
    return { ok: true, message: `💸 ${backers.length ? "The jar votes yes! " : ""}${by} tips out ${money(item[0])} from the swear jar for ${item[1]}${backers.length ? `, backed by ${andList(backers)}` : ""}! ` +
      `${money(this.state.total)} left in it. That's ${n === 1 ? "the jar's first purchase" : `${n} things the jar has paid for`}.` };
  }
  // an add-on's shop: a set price for a set thing, straight from the jar (null: can't afford it)
  buy(by, cents, what) {
    cents = Math.round(Number(cents));
    if (!(cents > 0) || this.state.total < cents) return null;
    this.state.total -= cents;
    (this.state.spent ??= []).push({ what, cents, by, at: this.now(), shop: true });
    if (this.state.spent.length > 50) this.state.spent.shift();
    this.state.spentCents += cents; this.state.spentCount++;
    this.dirty = true;
    this.save();
    return { left: this.state.total };
  }
  // the whole jar, carried off (it may turn up again: put)
  takeAll(by) {
    const cents = this.state.total;
    if (!(cents > 0)) return 0;
    this.state.total = 0;
    this.state.stolen.push({ cents, by, at: this.now(), whole: true });
    if (this.state.stolen.length > 50) this.state.stolen.shift();
    this.state.stolenCents += cents;
    this.dirty = true;
    this.save();
    return cents;
  }
  // money coming back in that isn't a fine or a swear (a stolen jar turning up again, say)
  put(by, cents, what) {
    cents = Math.round(Number(cents));
    if (!(cents > 0)) return null;
    this.state.total += cents;
    (this.state.returned ??= []).push({ what, cents, by, at: this.now() });
    if (this.state.returned.length > 50) this.state.returned.shift();
    this.state.returnedCents += cents;
    this.dirty = true;
    this.save();
    return { total: this.state.total };
  }
  // anyone can put spending the jar to a vote: two more say yes within two minutes and it's spent
  propose(chan, by, { prefix = "`" } = {}) {
    const k = low(chan), v = this.votes.get(k);
    if (v && this.now() < v.until) {
      if (v.yes.has(low(by))) return { ok: false, quiet: true, message: `${by}, the vote's still open: ${plural(VOTES_NEEDED - v.yes.size, "more yes", "more yeses")} to go.` };
      return this.yes(chan, by);
    }
    const item = this.#item();
    if (!item) return this.#tooLittle();
    this.votes.set(k, { by, item, yes: new Set([low(by)]), names: [by], until: this.now() + VOTE_MS });
    return { ok: true, message: `🗳 ${by} wants to spend ${money(item[0])} from the swear jar on ${item[1]}. ` +
      `Two more people say ${prefix}jar yes in the next two minutes and it's done.` };
  }
  yes(chan, nick) {
    const k = low(chan), v = this.votes.get(k);
    if (!v || this.now() >= v.until) { this.votes.delete(k); return { ok: false, quiet: true, message: `${nick}, there's no swear jar vote going.` }; }
    if (v.yes.has(low(nick))) return { ok: false, quiet: true, message: `${nick}, you've already said yes.` };
    v.yes.add(low(nick));
    v.names.push(nick);
    const left = VOTES_NEEDED - v.yes.size;
    if (left > 0) return { ok: true, message: `🗳 ${nick} says yes to ${v.item[1]}. ${left === 1 ? "One more" : `${left} more`} and it's spent.` };
    this.votes.delete(k);
    return this.spend(v.by, { backers: v.names.slice(1), item: v.item }); // what people voted for, not whatever it'd buy now
  }

  // minutes left on the padlock, or 0
  lockedFor() { return Math.max(0, Math.ceil(((this.state.lockUntil ?? 0) - this.now()) / 60_000)); }

  // ---- stealing from the jar ----
  // ducks: people around (not the thief) who have duck friends, any of whom might be keeping watch
  steal(nick, { ducks = [] } = {}) {
    const now = this.now();
    const lock = (this.state.lockUntil ?? 0) - now;
    if (lock > 0) return { ok: false, quiet: true, message: `🔒 The swear jar's padlocked for another ${plural(Math.ceil(lock / 60_000), "minute")}.` };
    const q = this.state.players[low(nick)];
    const wait = (q?.lastSteal ?? 0) + STEAL_EVERY - now;
    if (wait > 0) return { ok: false, quiet: true, message: `${nick}, lie low for another ${plural(Math.ceil(wait / 60_000), "minute")}. The jar's watching you.` };
    if (this.state.total < STEAL_MIN) return { ok: false, quiet: true, message: `There's barely anything in the swear jar, ${nick}. Not worth the risk.` };
    const p = this.#p(nick);
    p.lastSteal = now;
    const take = Math.min(STEAL_MAX, this.state.total, Math.max(5, Math.round((this.state.total * (0.1 + this.rand() * 0.2)) / 5) * 5));
    for (const g of GUARDS) {
      if (this.rand() >= g.chance) continue;
      if (g.stat) p[g.stat] = (p[g.stat] ?? 0) + 1;
      try { g.caught?.(nick); } catch { /* an add-on's problem */ }
      return this.#caught(p, take, g.line(nick), { guard: g.id ?? true });
    }
    if (ducks.length && this.rand() < DUCK_GUARD) {
      const d = ducks[Math.floor(this.rand() * ducks.length)];
      p.pecked = (p.pecked ?? 0) + 1;
      return this.#caught(p, take, `🦆 ${d}'s duck friend was keeping watch, and it pecks ${nick}'s hand right out of the swear jar!`, { duck: d });
    }
    if (this.rand() >= STEAL_ODDS) return this.#caught(p, take, `🥷 ${nick} reaches into the swear jar, but the lid clinks and everyone turns around.`);
    this.state.total -= take;
    this.state.stolen.push({ cents: take, by: nick, at: now });
    if (this.state.stolen.length > 50) this.state.stolen.shift();
    this.state.stolenCents += take;
    this.state.caughtRun = 0;
    p.steals = (p.steals ?? 0) + 1;
    p.stolenCents = (p.stolenCents ?? 0) + take;
    this.dirty = true;
    this.save();
    return { ok: true, got: take, message: `💰🥷 ${nick} sneaks a hand into the swear jar and gets away with ${money(take)}! ${money(this.state.total)} left in it.` };
  }
  // caught: a fine of twice the take goes in the jar; two caught in a row and it's padlocked
  #caught(p, take, lead, extra = {}) {
    const fine = take * 2;
    this.state.total += fine;
    p.caught = (p.caught ?? 0) + 1;
    p.fined = (p.fined ?? 0) + fine;
    this.state.caughtRun = (this.state.caughtRun ?? 0) + 1;
    let lock = "";
    if (this.state.caughtRun >= 2) {
      this.state.lockUntil = this.now() + LOCK_MS;
      this.state.caughtRun = 0;
      lock = " 🔒 That's two caught in a row: the jar's padlocked for half an hour.";
    }
    this.dirty = true;
    this.save();
    return { ok: true, caught: true, ...extra, message: `${lead} 🚨 Caught red-handed! ${p.nick} pays a ${money(fine)} fine into the jar, which now has ${money(this.state.total)}.${lock}` };
  }
  // purchases and thefts, newest first
  receipts(n = 6) {
    const sp = (this.state.spent ?? []).map((x) => ({ at: x.at ?? 0, text: `${money(x.cents)} on ${x.what}${x.by ? ` (${x.by}${x.backers?.length ? `, backed by ${andList(x.backers)}` : ""})` : ""}` }));
    const st = (this.state.stolen ?? []).map((x) => ({ at: x.at ?? 0, text: `${money(x.cents)} swiped by ${x.by}` }));
    const all = [...sp, ...st].sort((a, b) => b.at - a.at);
    if (!all.length) return { ok: true, message: "🧾 No receipts yet: nothing's come out of the swear jar." };
    const fines = Object.values(this.state.players).reduce((a, p) => a + (p.fined ?? 0), 0);
    return { ok: true, message: `🧾 Swear jar receipts, newest first: ${all.slice(0, n).map((x) => `${x.text}, ${ago(this.now() - x.at)}`).join("; ")}. ` +
      `In all, ${money(this.state.spentCents)} spent and ${money(this.state.stolenCents)} stolen${fines ? `, with ${money(fines)} paid back in fines` : ""}.` };
  }
  // heists, fines, purchases and clean streaks, for `jar me
  #extras(p) {
    const parts = [p.steals ? `got away with ${money(p.stolenCents ?? 0)} in ${plural(p.steals, "heist")}` : "",
      p.caught ? `caught ${plural(p.caught, "time")} (${money(p.fined ?? 0)} in fines)` : "",
      p.spends ? `started ${plural(p.spends, "purchase")}` : "",
      p.bestClean ? `longest clean streak ${plural(p.bestClean, "day")}` : "",
      p.halo ? "wearing a halo" : ""].filter(Boolean);
    return parts.length ? ` Also: ${parts.join(", ")}.` : "";
  }
  board(n = 8) {
    // everyone tied with the last place shown comes along, so nobody's cut off by a tie
    const all = this.#ranked();
    const ps = all.filter((p, i) => i < n || (n > 0 && all[n - 1] && p.cents === all[n - 1].cents));
    return { ok: true, message: ps.length ? `Swear jar board: ${ps.map((p, i) => `${i + 1}. ${p.nick} ${money(p.cents)}`).join(", ")}.` : "Nobody's put anything in the swear jar yet." };
  }
  of(nick) {
    const p = this.state.players[low(String(nick ?? "").replace(/^@/, "").trim())];
    if (!p) return { ok: true, message: `${String(nick ?? "").trim()} hasn't put anything in the swear jar.` };
    if (!p.cusses) return { ok: true, message: `${p.nick} hasn't cussed once.${this.#extras(p)}` };
    const fav = this.#fav(p);
    const kinds = Object.keys(p.words ?? {}).length;
    const place = this.#ranked().indexOf(p) + 1;
    return { ok: true, message: `${p.nick} has put ${money(p.cents)} in the swear jar (${plural(p.cusses, "cuss", "cusses")}, ${plural(kinds, "different word")})` +
      `${fav ? `, mostly for saying ${fav[0]} (${plural(fav[1], "time")})` : ""}. Number ${place} on the board.${(p.biggest ?? 0) >= 3 ? ` Biggest outburst: ${p.biggest} in one line.` : ""}${this.#extras(p)}` };
  }
  // the channel's most-said words
  words(n = 8) {
    const ws = Object.entries(this.state.words).sort((a, b) => b[1] - a[1]).slice(0, n);
    return { ok: true, message: ws.length ? `The channel's favourite words: ${ws.map(([w, c]) => `${w} ${c}`).join(", ")}.` : "Nobody's said anything jar-worthy yet." };
  }
  // one word (or its family): how often, and who says it most
  word(raw) {
    const w = low(String(raw ?? "").trim());
    const f = FAMILY_OF.get(w) ?? FAMILIES.find((x) => x.root === w);
    if (!f) return { ok: true, message: `"${String(raw ?? "").trim()}" isn't in the swear jar's book. The prices list shows what is.` };
    const total = f.words.reduce((s, x) => s + (this.state.words[x] ?? 0), 0);
    const who = Object.values(this.state.players).map((p) => ({ nick: p.nick, n: p.roots?.[f.root] ?? 0 })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 3);
    return { ok: true, message: `"${f.root}" and its family cost ${price(f.cents)} each and have been said ${plural(total, "time")}.` +
      `${who.length ? ` Most often: ${who.map((x) => `${x.nick} (${x.n})`).join(", ")}.` : ""}` };
  }
  prices() {
    const by = new Map();
    for (const f of FAMILIES) if (f.kind !== "festive" || isYule(this.now())) by.set(f.cents, [...(by.get(f.cents) ?? []), f.root]);
    return { ok: true, message: `Swear jar prices: ${[...by].map(([c, rs]) => `${price(c)} for ${rs.join(", ")}`).join("; ")}. Five a line at most.` };
  }
  forget(nick) {
    // the money stays in the jar (some of it is spent already, and what's left isn't anyone's in particular)
    let named = false;
    for (const x of [...(this.state.spent ?? []), ...(this.state.stolen ?? []), ...(this.state.returned ?? [])]) {
      if (low(x.by) === low(nick)) { x.by = "someone"; named = true; }
      if (x.backers?.some((b) => low(b) === low(nick))) { x.backers = x.backers.map((b) => (low(b) === low(nick) ? "someone" : b)); named = true; }
    }
    const p = this.state.players[low(nick)];
    if (!p) { if (!named) return ""; this.dirty = true; this.save(); return "swear jar"; }
    for (const [w, n] of Object.entries(p.words ?? {})) { this.state.words[w] = Math.max(0, (this.state.words[w] ?? 0) - n); if (!this.state.words[w]) delete this.state.words[w]; }
    delete this.state.players[low(nick)];
    this.dirty = true;
    this.save();
    return "swear jar";
  }
}
