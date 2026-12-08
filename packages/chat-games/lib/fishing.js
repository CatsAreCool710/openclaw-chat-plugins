// Fishing: cast a line and see what bites. Plain sentences only, for screen readers.
// By default a cast lands its catch at once. With timed casts (the plugin can post on its own, see
// tick), a fish has to be hooked when it nibbles (reel), big ones are fought (slack when it runs,
// reel when it tires), a thief can swoop on a fresh catch until someone shoos it, and casting at
// someone tangles your lines into a tug of war. Bait changes what bites. Every catch goes in your
// creel, to keep, release (tagged, it may be caught again bigger) or give away, and every species
// you land goes in your collection.

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
// text as it's compared on the way out: control codes (IRC colors) and runs of spaces don't matter
const norm = (s) => String(s ?? "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
const cleanNick = (s) => String(s ?? "").replace(/[\u0000-\u001f]/g, "").trim().replace(/^@/, "").replace(/[.!?,:;]+$/, "").slice(0, 30);
const pickOne = (list, rand) => list[Math.floor(rand() * list.length)];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const an = (w) => (/^[aeiou]/i.test(w) ? "an" : "a");
const r1 = (n) => Math.round(n * 10) / 10;

// Weight ranges in pounds: rough, for fun, loosely after a big northern river and its inlet.
export const CATCHES = [
  { name: "sockeye salmon", w: 22, min: 4, max: 12 },
  { name: "pink salmon", w: 14, min: 3, max: 6 },
  { name: "silver salmon", w: 12, min: 6, max: 16 },
  { name: "rainbow trout", w: 10, min: 2, max: 15 },
  { name: "Dolly Varden", w: 9, min: 1, max: 8 },
  { name: "Arctic grayling", w: 5, min: 1, max: 4 },
  { name: "burbot", w: 3, min: 2, max: 10 },
  { name: "king salmon", w: 4, min: 20, max: 90, big: true },
  { name: "Pacific halibut", w: 4, min: 10, max: 250, big: true },
  { name: "lingcod", w: 2, min: 8, max: 40 },
  { name: "old rubber boot", w: 4, junk: true },
  { name: "tangled ball of somebody else's fishing line", w: 3, junk: true },
  { name: "soggy fishing regulations booklet", w: 2, junk: true },
  { name: "pair of sunglasses someone lost last summer", w: 2, junk: true },
  { name: "moose antler", w: 1, junk: true, rare: true },
  { name: "USB stick labelled backup FINAL2", w: 1, junk: true },
  { name: "pair of earbuds still mumbling in eSpeak", w: 1, junk: true },
  // tech junk, each with its own line (quip)
  { name: "ESP32 dev board", w: 0.6, junk: true, quip: "Its blue LED is still blinking. It's trying to join the river's Wi-Fi." },
  { name: "braille display with one dot stuck up", w: 0.5, junk: true, quip: "Every line it shows ends in an accidental full stop." },
  { name: "Raspberry Pi in a sandwich bag", w: 0.5, junk: true, quip: "Somebody's home server. It's been down since Tuesday, and now we know why." },
  { name: "talking clock", w: 0.5, junk: true, quip: "It announces the time loudly and confidently, and it's wrong by three hours." },
  { name: "Bluetooth speaker", w: 0.5, junk: true, quip: "It announces, very loudly, that it's in pairing mode. It's been saying that underwater for weeks." },
  { name: "rubber duck from somebody's debugging session", w: 0.5, junk: true, quip: "It knows what the bug was. It won't say." },
  { name: "tangle of USB cables", w: 0.6, junk: true, quip: "None of them charge anything, and one of them is mysteriously still warm." },
  { name: "soldering iron", w: 0.4, junk: true, quip: "It's somehow still hot. Nobody asks how." },
  { name: "keyboard with the bumps worn off F and J", w: 0.4, junk: true, quip: "Whoever owned it has been typing by vibes alone." },
  { name: "audiobook cassette, only chapter 7", w: 0.4, junk: true, quip: "Now everyone wants to know what happened in chapters 1 to 6." },
  { name: "screen reader manual on a floppy disk", w: 0.3, junk: true, rare: true, quip: "Rare! It's in excellent condition, and nothing made this century can read it." },
  // oddballs: real catches (weighed, kept, records) with a joke, but not in the species collection
  { name: "catfish", w: 0.8, min: 2, max: 20, silly: true, quip: "It looks you dead in the eye and meows. Then it demands to be fed." },
  { name: "cuddlefish", w: 0.8, min: 1, max: 6, silly: true, quip: "It wraps all its arms around your wrist and refuses to let go. It just wants a hug." },
  { name: "codfather", w: 0.6, min: 10, max: 40, silly: true, quip: "It makes you an offer you can't refuse, so you can't really let it go now." },
  { name: "slightly out-of-tuna", w: 0.6, min: 5, max: 30, silly: true, quip: "It keeps humming, and it's flat. Very flat." },
  { name: "sole singer", w: 0.6, min: 1, max: 5, silly: true, quip: "It belts out a power ballad. Nobody asked it to." },
  { name: "ghoti", w: 0.6, min: 1, max: 12, silly: true, quip: "It insists that's how you spell fish: gh as in tough, o as in women, ti as in nation. Nobody can prove it wrong." },
  { name: "clownfish with a tiny bike horn", w: 0.6, min: 0.5, max: 2, silly: true, quip: "Honk honk." },
  { name: "legendary golden halibut", w: 0.4, min: 150, max: 400, big: true, legend: true },
];
// Things that start another game (only offered when that game can start here right now). Add-ons
// push their own: { name, w, special: "their key" }, and handle it when the cast comes back with that special.
export const SPECIALS = [
  { name: "waterlogged bomb", w: 1.2, special: "bomb" },
  { name: "message in a bottle", w: 1.5, special: "bottle" },
];
// Coins: now and then a cast brings one up, worth credits for the slots wallet (paid by the caller,
// which only offers coins someone still has room for today). About a fifth of a credit a cast, on average.
export const COINS = [
  { name: "muddy 5-credit coin", w: 1.5, coin: 5 },
  { name: "silver 10-credit coin", w: 0.8, coin: 10 },
  { name: "gold 25-credit coin", w: 0.3, coin: 25 },
  { name: "pirate doubloon, worth 50 credits", w: 0.08, coin: 50 },
];
// Giving a fish in plain words. "it", "this", "the fish" or "the catch" is the one they just
// landed (`give nick last); a named fish is that one. Returns { to, what } or null.
const GIVE_IT = /^(?:it|this|that|this\s+one|that\s+one|the\s+(?:fish|catch)|my\s+(?:fish|catch))$/i;
function plainGiveRaw(text) {
  const t = String(text ?? "").trim().replace(/^(?:i'?ll\s+|let\s+me\s+|i\s+)/i, "");
  let m = /^(?:gives?|hands?)\s+(?:(.+?)\s+)?(?:over\s+)?to\s+@?([^\s,.!?:;]+)[\s.!?]*$/i.exec(t);
  if (m) {
    const obj = (m[1] ?? "").trim();
    if (obj && !GIVE_IT.test(obj) && !/^(?:my|the|this|that|a|an)\s+[a-z][a-z ]{1,30}$/i.test(obj)) return null;
    return { to: m[2], what: !obj || GIVE_IT.test(obj) ? "last" : obj.replace(/^(?:my|the|this|that|a|an)\s+/i, "") };
  }
  m = /^(?:gives?|hands?)\s+@?([^\s,.!?:;]+)\s+(it|this|that|the\s+fish|my\s+fish|the\s+catch|this\s+one|that\s+one)[\s.!?]*$/i.exec(t);
  return m ? { to: m[1], what: "last" } : null;
}
// "give it to me", "give it to you": not a nick, so not a give
const NOT_A_NICK = /^(?:me|you|ya|him|her|them|us|everyone|everybody|someone|somebody|anyone|y'?all|it|this|that)$/i;
export function plainGive(text) {
  const r = plainGiveRaw(text);
  return r && !NOT_A_NICK.test(r.to) ? r : null;
}
export const SPECIES = CATCHES.filter((c) => !c.junk && !c.silly).map((c) => c.name);
// Bait: what it draws (weight multipliers), for a few casts; `what` is how the bait list describes it.
// Add-ons add their own to BAITS, with names people might say for it in BAIT_NAMES.
export const BAITS = {
  worms: { say: "worms", what: "trout, Dollies, grayling", boost: { "rainbow trout": 2, "Dolly Varden": 2, "Arctic grayling": 2.5, "pink salmon": 1.3 } },
  herring: { say: "herring", what: "kings, halibut, lingcod", boost: { "king salmon": 2, "Pacific halibut": 2.5, lingcod: 2.5, "silver salmon": 1.5 } },
  spinner: { say: "a glittery spinner", what: "silvers and kings", boost: { "silver salmon": 2, "king salmon": 1.5, "sockeye salmon": 1.3, "pair of sunglasses someone lost last summer": 2 } },
  cheese: { say: "cheese", what: "burbot, and junk", boost: { burbot: 4, "old rubber boot": 2, "soggy fishing regulations booklet": 2 } },
};
export const BAIT_NAMES = { worm: "worms", worms: "worms", nightcrawler: "worms", nightcrawlers: "worms", herring: "herring", fish: "herring", spinner: "spinner",
  lure: "spinner", glitter: "spinner", "glitter lure": "spinner", "glittery spinner": "spinner", cheese: "cheese" };
// the bait someone means, or null ("nightcrawlers" is worms)
export const baitKey = (what) => BAIT_NAMES[String(what ?? "").trim().toLowerCase()] ?? null;
const baitList = () => Object.entries(BAITS).map(([k, b]) => `${k}${b.what ? ` (${b.what})` : ""}`);
const orList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);
const NOTHING = [
  "The line goes slack. Nothing but cold water.",
  "Something nibbled, then thought better of it.",
  "A seagull eyes the bait, but nothing bites.",
];
// the first run and the first tire of a fight say the move (say slack, say reel); after that it's
// known, so the calls don't repeat it every time
const RUNS = ["It's running! The line's screaming off the reel.", "It's making a run for deep water!", "It's taking line, fast!"];
const TIRES = ["It's tiring: the line's gone slow and heavy.", "It's slowing down, rolling near the surface.", "It's worn out for a second!"];
// the shotgun doesn't always go well
const GULL_MISS_CHANCE = 0.35;
const BEAR_GRAB_CHANCE = 0.4;
const GULL_MISSES = [
  (n) => `BOOM! ${n} misses by a mile. The seagull doesn't even look up.`,
  (n) => `Click. ${n}'s shotgun jams, and the seagull stares at ${n} like it's personal.`,
  (n) => `BOOM! ${n} misses the seagull and blows a hole in the cooler. The drinks are fine. Mostly.`,
  (n) => `BOOM! ${n} misses, and every other gull on the dock shows up to watch.`,
  (n) => `${n} fires and hits a buoy. It sinks. The seagull is laughing.`,
  (n) => `${n} grabs the shotgun by the wrong end. The seagull waits politely.`,
];
const THIEVES = [{ name: "seagull", upTo: 10, verb: "flaps off" }, { name: "bald eagle", upTo: 40, verb: "flies off" }, { name: "brown bear", upTo: Infinity, verb: "lumbers off" }];

export class Fishing {
  constructor(store, { rand = Math.random, now = () => Date.now(), cooldownMs = 30_000, nothingChance = 0.15, biteChance = 0.5,
    nibbleMinMs = 8_000, nibbleMaxMs = 15_000, windowMs = 12_000, roundGapMinMs = 3_000, roundGapMaxMs = 6_000, roundMs = 14_000,
    thiefChance = 0.25, thiefMinLbs = 5, shooMs = 18_000, tangleMs = 15_000, releaseMs = 5 * 60_000, creelMax = 30, tagChance = 0.35, baitUses = 5, armWaitMs = 20_000, cmd = "`" } = {}) {
    Object.assign(this, { store, rand, now, cooldownMs, nothingChance, biteChance, nibbleMinMs, nibbleMaxMs, windowMs, roundGapMinMs, roundGapMaxMs, roundMs,
      thiefChance, thiefMinLbs, shooMs, tangleMs, releaseMs, creelMax, tagChance, baitUses, armWaitMs, cmd });
    this.store.state.fish ??= { players: {}, records: {} };
    this.store.state.fish.tagged ??= [];
    this.last = new Map();
    this.lines = new Map(); // "chan\nnick" -> a line in the water, waiting for a bite or in a fight
    this.thieves = new Map(); // chan -> { chan, nick, c, lbs, tag, thief, cue, cuedAt, armed, deadline }
    this.tangles = new Map(); // chan -> { chan, a, b, tugs, cue, cuedAt, armed, deadline }
    this.recent = new Map(); // nick -> { name, lbs, at } their last catch (to release)
    this.gulls = new Map(); // chan -> { nick, at } a seagull that eyed someone's bait and is hanging around
    this.grudges = new Set(); // "chan\nnick": a gull nobody dealt with, back for that person's next bait
  }
  // a gull left alone too long holds a grudge against whoever it was eyeing
  #gullGone(chan) {
    const g = this.gulls.get(low(chan));
    if (!g || this.now() - g.at <= 90_000) return;
    this.gulls.delete(low(chan));
    this.grudges.add(this.#key(chan, g.nick));
  }
  // cast recently (the plain "bait worms" counts as a fishing word then)
  castRecently(nick, ms = 10 * 60_000) { return this.now() - (this.last.get(low(nick)) ?? -Infinity) < ms; }
  get #s() { return this.store.state.fish; }
  #p(nick) {
    const ps = this.#s.players, k = low(nick);
    ps[k] ??= { nick, casts: 0, fish: 0, junk: 0, total: 0, best: null };
    const p = ps[k];
    p.nick = nick;
    if (!p.species) { p.species = {}; if (p.best) p.species[p.best.name] = 1; } // collected from now on; the best catch counts already
    p.creel ??= [];
    return p;
  }
  #key(chan, nick) { return `${low(chan)}\n${low(nick)}`; }
  #ready(nick) {
    const wait = this.cooldownMs - (this.now() - (this.last.get(low(nick)) ?? -Infinity));
    // the line is out of the water by now (a line still out says so in cast); this is only the wait between casts
    const s = Math.ceil(wait / 1000);
    return wait > 0 ? { ok: false, quiet: true, message: `${nick}, you only just cast. Untangle your line and try again in ${s} second${s === 1 ? "" : "s"}.` } : null;
  }
  // what's on the end of the line, with bait and any allowed specials
  #roll(p, specials = {}) {
    const bait = p.bait && BAITS[p.bait.kind];
    const coins = COINS.filter((x) => x.coin <= (Number(specials.coins) || 0));
    const list = [...CATCHES, ...coins, ...SPECIALS.filter((x) => specials[x.special])].map((c) => ({ c, w: c.w * (bait?.boost?.[c.name] ?? 1) }));
    const total = list.reduce((a, x) => a + x.w, 0);
    let r = this.rand() * total, c = list[0].c;
    for (const x of list) { if ((r -= x.w) < 0) { c = x.c; break; } }
    return c;
  }
  #weigh(c) { return r1(c.min + (c.max - c.min) * this.rand() ** 2); } // bigger fish are rarer
  // a tagged fish someone released, back and bigger
  #tagged(c) {
    const t = this.#s.tagged.filter((x) => x.name === c.name);
    if (!t.length || this.rand() >= this.tagChance) return null;
    const tag = t[0];
    this.#s.tagged = this.#s.tagged.filter((x) => x !== tag);
    return { by: tag.by, was: tag.lbs, lbs: r1(Math.min(c.max * 1.2, tag.lbs * (1.1 + this.rand() * 0.4))) };
  }
  #useBait(p) {
    if (!p.bait) return "";
    p.bait.left--;
    if (p.bait.left > 0) return "";
    const say = BAITS[p.bait.kind]?.say ?? p.bait.kind;
    delete p.bait;
    return ` That was the last of the ${say}.`;
  }

  // ---- casting ----
  // timed: bites, fights, thieves and tangles (the caller can post tick()'s lines);
  // specials: { bomb, bottle, ...an add-on's } that may come up; target: cast at someone to tangle lines
  cast(nick, { chan = "", target = "", timed = false, specials = {}, botNick = "", present } = {}) {
    const now = this.now();
    if (timed && chan && this.lines.has(this.#key(chan, nick))) return { ok: false, quiet: true, message: `${nick}, your line's already in the water.` };
    const busy = this.#ready(nick);
    if (busy) return busy;
    const t = cleanNick(target);
    if (t && timed && chan) return this.#tangle(nick, t, chan, { botNick, present });
    this.last.set(low(nick), now);
    const p = this.#p(nick);
    p.casts++;
    const baitSay = p.bait ? ` with ${BAITS[p.bait.kind]?.say ?? p.bait.kind}` : "";
    if (chan) this.#gullGone(chan);
    if (chan && this.grudges.delete(this.#key(chan, nick))) {
      // the gull nobody shooed: it's back, and it takes the bait before it hits the water
      const what = p.bait ? BAITS[p.bait.kind]?.say ?? p.bait.kind : "the bait";
      delete p.bait;
      p.gullTheft = (p.gullTheft ?? 0) + 1;
      this.store.save();
      return { ok: true, message: `${nick} casts, and that seagull from before swoops in and snatches ${what} right off the hook. It's been waiting. Nothing on the line this time.` };
    }
    if (this.rand() < this.nothingChance) {
      const out = this.#useBait(p);
      const what = pickOne(NOTHING, this.rand);
      if (/nibbled/.test(what)) p.teased = (p.teased ?? 0) + 1;
      if (chan && /seagull/.test(what)) this.gulls.set(low(chan), { nick, at: now }); // hanging around, for a while
      this.store.save();
      return { ok: true, message: `${nick} casts a line${baitSay}. ${what}${out}` };
    }
    const c = this.#roll(p, specials);
    const out = this.#useBait(p);
    if (c.special) {
      p.junk++;
      this.store.save();
      return { ok: true, special: c.special, message: `${nick} casts a line${baitSay} and reels in... ${an(c.name)} ${c.name}!${out}` };
    }
    if (c.coin) {
      // straight into the wallet (the caller pays it), not the creel
      p.coins = (p.coins ?? 0) + 1;
      p.coinCredits = (p.coinCredits ?? 0) + c.coin;
      if (c.coin >= 25) p.goldCoins = (p.goldCoins ?? 0) + 1;
      this.store.save();
      return { ok: true, coin: c.coin, message: `${nick} casts a line${baitSay} and reels in... ${an(c.name)} ${c.name}! That's ${c.coin} credits for the slots wallet.${out}` };
    }
    if (c.junk) {
      p.junk++;
      // junk goes in the creel too (no weight), to keep or hand to somebody
      p.creel.push({ name: c.name, lbs: 0, junk: true, at: now });
      if (p.creel.length > this.creelMax) p.creel.splice(p.creel.indexOf(p.creel.reduce((a, b) => (b.lbs < a.lbs ? b : a))), 1);
      this.store.save();
      return { ok: true, message: `${nick} casts a line${baitSay} and reels in... ${an(c.name)} ${c.name}.${c.quip ? ` ${c.quip}` : c.rare ? " Rare! Somebody frame that." : " Not exactly dinner."}${out}` };
    }
    let lbs = this.#weigh(c);
    const tag = this.#tagged(c);
    if (tag) lbs = tag.lbs;
    if (timed && chan && (c.big || this.rand() < this.biteChance)) {
      this.lines.set(this.#key(chan, nick), { chan, nick, c, lbs, tag, stage: "wait", nibbleAt: now + this.nibbleMinMs + this.rand() * (this.nibbleMaxMs - this.nibbleMinMs) });
      this.store.save();
      const first = !p.bites && !p.early ? " When it nibbles, say reel." : "";
      return { ok: true, waiting: true, message: `${nick} casts a line${baitSay} and waits for a bite.${first}${out}` };
    }
    this.store.save();
    return this.#landed(nick, chan, c, lbs, tag, { lead: `${nick} casts a line${baitSay} and lands`, timed, out });
  }

  // a fish is out of the water: it's theirs, unless a thief gets it first
  #landed(nick, chan, c, lbs, tag, { lead, timed = false, out = "" }) {
    if (timed && chan && lbs >= this.thiefMinLbs && !this.thieves.has(low(chan)) && this.rand() < this.thiefChance) {
      const thief = THIEVES.find((x) => lbs <= x.upTo);
      const message = `${lead} ${an(c.name)} ${c.name}, ${lbs} pounds! But ${an(thief.name)} ${thief.name} is going for it: anyone, shoo it off!${out}`;
      this.thieves.set(low(chan), { chan, nick, c, lbs, tag, thief, ...this.#cue(message) });
      return { ok: true, thief: thief.name, message };
    }
    return { ok: true, big: Boolean(c.big), legend: Boolean(c.legend), message: `${lead} ${an(c.name)} ${c.name}, ${lbs} pounds!${this.#credit(nick, c, lbs, tag)}${out}` };
  }
  // counts the catch; returns what's special about it
  #credit(nick, c, lbs, tag) {
    const now = this.now();
    const p = this.#p(nick);
    p.fish++;
    p.total = r1(p.total + lbs);
    const pb = !p.best || lbs > p.best.lbs;
    if (pb) p.best = { name: c.name, lbs };
    const newSpecies = !p.species[c.name];
    p.species[c.name] = (p.species[c.name] ?? 0) + 1;
    if (c.legend) p.legends = (p.legends ?? 0) + 1;
    if (c.silly) p.oddballs = (p.oddballs ?? 0) + 1;
    p.creel.push({ name: c.name, lbs, at: now });
    if (p.creel.length > this.creelMax) p.creel.splice(p.creel.indexOf(p.creel.reduce((a, b) => (b.lbs < a.lbs ? b : a))), 1);
    this.recent.set(low(nick), { name: c.name, lbs, at: now });
    const rec = this.#s.records;
    // the first of a species only sets the mark; a record has to beat someone's earlier catch
    const prev = rec[c.name];
    const first = !prev;
    const record = Boolean(prev) && lbs > prev.lbs;
    if (first || record) rec[c.name] = { nick, lbs, at: now };
    this.store.save();
    const beat = !record ? "" : low(prev.nick) === low(nick) ? `beating ${nick}'s own ${prev.lbs} pounds` : `beating ${prev.nick}'s ${prev.lbs} pounds`;
    const have = Object.keys(p.species).filter((n) => SPECIES.includes(n)).length;
    const extra = [
      c.legend ? "The legend is real!" : "",
      c.quip ?? "",
      tag ? `It has ${tag.by}'s tag on its fin: it's put on ${r1(lbs - tag.was)} pounds since it was let go.` : "",
      first ? `That's the first ${c.name} caught in here.` : "",
      record ? `That's a new channel record for ${c.name}, ${beat}!` : "",
      pb && !record && p.fish > 1 ? "A new personal best!" : "",
      newSpecies && !c.silly && p.fish > 1 ? `A new species for ${nick}: ${have} of ${SPECIES.length}.` : "",
    ].filter(Boolean).join(" ");
    return extra ? ` ${extra}` : "";
  }
  #lost(p, c, lbs) { p.lost = (p.lost ?? 0) + 1; if (lbs > (p.gotAway?.lbs ?? 0)) p.gotAway = { name: c.name, lbs }; this.store.save(); }

  // ---- the bite and the fight ----
  reel(chan, nick) { return this.#act(chan, nick, "reel"); }
  slack(chan, nick) { return this.#act(chan, nick, "slack"); }
  #act(chan, nick, how) {
    const k = this.#key(chan, nick);
    const l = this.lines.get(k);
    if (!l) return { ok: false, quiet: true, message: `${nick}, you don't have a line in the water.` };
    const p = this.#p(nick);
    if (l.stage === "wait") {
      if (how === "slack") return { ok: false, quiet: true, message: `Nothing's biting yet, ${nick}. Wait for it.` };
      this.lines.delete(k);
      this.#lost(p, l.c, l.lbs);
      p.early = (p.early ?? 0) + 1;
      return { ok: true, message: `${nick} yanks too soon, and whatever it was spits the hook. Patience!` };
    }
    if (l.stage === "nibble") {
      if (how === "slack") { this.lines.delete(k); this.#lost(p, l.c, l.lbs); p.missed = (p.missed ?? 0) + 1; return { ok: true, message: `${nick} gives it slack, and it swims off with the bait.` }; }
      p.hooked = (p.hooked ?? 0) + 1;
      if (!l.c.big) { this.lines.delete(k); return this.#landed(nick, chan, l.c, l.lbs, l.tag, { lead: `${nick} sets the hook and reels in`, timed: true }); }
      Object.assign(l, { stage: "fight", round: 0, rounds: l.c.legend ? 3 : 2, call: null, nextAt: this.now() + this.#gap() });
      return { ok: true, message: `Fish on, ${nick}! It's a big one. When it runs, give it slack; when it tires, reel.` };
    }
    // the fight
    // ("Hold on", not "Steady": people answered a tiring fish with "steady" and lost it)
    if (!l.call) return { ok: false, quiet: true, message: `Hold on, ${nick}: wait for it to move.` };
    // the fish's move hasn't been told yet, or was told a moment ago: nobody reacts in under a
    // second and a half, so a move now was meant for the round before and doesn't count
    if (!l.armed || this.now() - (l.armedAt ?? 0) < 1500) return { ok: false, quiet: true, silent: true, message: `Hold on, ${nick}: wait for it to move.` };
    const right = (l.call === "run" && how === "slack") || (l.call === "tire" && how === "reel");
    if (!right) { this.lines.delete(k); this.#lost(p, l.c, l.lbs); return { ok: true, message: this.#snap(l) }; }
    l.round++;
    l.call = null;
    if (l.round >= l.rounds) { this.lines.delete(k); return this.#landed(nick, chan, l.c, l.lbs, l.tag, { lead: `${nick} fights it all the way in and lands`, timed: true }); }
    l.nextAt = this.now() + this.#gap();
    return { ok: true, quiet: true, message: `Good ${how}, ${nick}!` };
  }
  #gap() { return this.roundGapMinMs + this.rand() * (this.roundGapMaxMs - this.roundGapMinMs); }
  #snap(l) { return `The line snaps! ${l.nick}'s fish is gone, and it felt like ${Math.max(1, Math.round(l.lbs))} pounds.`; }

  // ---- thieves ----
  shoo(chan, nick) {
    const t = this.thieves.get(low(chan));
    if (!t) {
      // the seagull eyeing someone's bait: shooed, it goes, and holds no grudge
      this.#gullGone(chan);
      const g = this.gulls.get(low(chan));
      if (!g) return { ok: false, quiet: true, message: "There's nothing to shoo." };
      this.gulls.delete(low(chan));
      return { ok: true, message: `${nick} shoos the seagull off. It flaps away over the water, squawking about it.` };
    }
    this.thieves.delete(low(chan));
    const self = low(nick) === low(t.nick);
    if (!self) { const s = this.#p(nick); s.saves = (s.saves ?? 0) + 1; }
    return { ok: true, message: `${self ? `${nick} shoos the ${t.thief.name} off and keeps` : `${nick} shoos the ${t.thief.name} off, and ${t.nick} keeps`} the ${t.c.name}, ${t.lbs} pounds!${this.#credit(t.nick, t.c, t.lbs, t.tag)}` };
  }

  // A hidden extra (not in the help): bang takes a shotgun to a seagull, one going for a catch or one
  // that's been eyeing the bait. Eagles and bears don't go down that way. null when there's nothing to shoot.
  gullHere(chan) {
    this.#gullGone(chan);
    return this.thieves.has(low(chan)) || this.gulls.has(low(chan));
  }
  bang(chan, nick) {
    const t = this.thieves.get(low(chan));
    if (t) {
      if (t.thief.name === "bald eagle") return { ok: true, message: `${nick} raises a shotgun at the bald eagle, then thinks better of it: you don't shoot a bald eagle. Shoo it off instead, quick!` };
      // one shot each per thief
      t.shotBy ??= new Set();
      if (t.shotBy.has(low(nick))) return { ok: true, message: `${nick} is out of shells. Shoo it, quick!` };
      t.shotBy.add(low(nick));
      if (t.thief.name === "brown bear") {
        // a shotgun only makes a bear angry, and sometimes it takes the fish and goes
        if (this.rand() < BEAR_GRAB_CHANCE) {
          this.thieves.delete(low(chan));
          const p = this.#p(t.nick);
          p.stolen = (p.stolen ?? 0) + 1;
          this.store.save();
          return { ok: true, message: `${nick} blasts a shotgun at the brown bear. Bad idea: it roars, swats ${t.nick}'s ${t.c.name} off the dock and lumbers off with it.` };
        }
        return { ok: true, message: `${nick} blasts a shotgun at the brown bear. It barely flinches, and now it's annoyed. Shoo it, fast!` };
      }
      if (this.rand() < GULL_MISS_CHANCE) {
        const s_ = this.#p(nick);
        s_.gullMisses = (s_.gullMisses ?? 0) + 1;
        this.store.save();
        return { ok: true, missed: true, message: `${pickOne(GULL_MISSES, this.rand)(nick)} It's still going for the ${t.c.name}: shoo it!` };
      }
      this.thieves.delete(low(chan));
      const s = this.#p(nick);
      s.gullsShot = (s.gullsShot ?? 0) + 1;
      if (low(nick) !== low(t.nick)) s.saves = (s.saves ?? 0) + 1;
      return { ok: true, message: `BOOM! ${nick} takes a shotgun to the seagull, and it's nothing but drifting feathers. ${low(nick) === low(t.nick) ? `${nick} keeps` : `${t.nick} keeps`} the ${t.c.name}, ${t.lbs} pounds!${this.#credit(t.nick, t.c, t.lbs, t.tag)}` };
    }
    if (!this.gullHere(chan)) return null;
    const g = this.gulls.get(low(chan));
    g.shotBy ??= new Set();
    if (g.shotBy.has(low(nick))) return { ok: true, message: `${nick} is out of shells. Maybe just shoo it.` };
    g.shotBy.add(low(nick));
    const s = this.#p(nick);
    if (this.rand() < GULL_MISS_CHANCE) {
      s.gullMisses = (s.gullMisses ?? 0) + 1;
      this.store.save();
      return { ok: true, missed: true, message: `${pickOne(GULL_MISSES, this.rand)(nick)} It's still eyeing the bait.` };
    }
    this.gulls.delete(low(chan));
    s.gullsShot = (s.gullsShot ?? 0) + 1;
    this.store.save();
    return { ok: true, message: `BOOM! ${nick} grabs a shotgun and blasts the seagull that was eyeing the bait. A few feathers drift down onto the water.` };
  }

  // ---- tangled lines ----
  #tangle(nick, t, chan, { botNick, present }) {
    if (/^(me|myself)$/i.test(t) || low(t) === low(nick)) return { ok: false, quiet: true, message: `You can't tangle your own line, ${nick}. Well, you can, but nobody wins.` };
    if (botNick && low(t) === low(botNick)) return { ok: false, quiet: true, message: "I'm not fishing right now." };
    if (present && !present(t)) return { ok: false, quiet: true, message: `${t} hasn't said anything here lately.` };
    if (this.tangles.has(low(chan))) return { ok: false, quiet: true, message: "There's already a tangle to sort out here." };
    this.last.set(low(nick), this.now());
    this.#p(nick).casts++;
    this.#p(t);
    const message = `${nick} casts right across ${t}'s line, and they tangle! Tug of war: ${nick} and ${t}, say tug as many times as you can. Whoever tugs most in ${Math.round(this.tangleMs / 1000)} seconds lands the catch.`;
    this.tangles.set(low(chan), { chan, a: nick, b: t, tugs: { [low(nick)]: 0, [low(t)]: 0 }, ...this.#cue(message) });
    this.store.save();
    return { ok: true, tangle: true, message };
  }
  tug(chan, nick) {
    const g = this.tangles.get(low(chan));
    if (!g || !(low(nick) in g.tugs)) return null;
    g.tugs[low(nick)]++;
    return { ok: true, silent: true };
  }

  // ---- clocks that start when they're announced ----
  // A bite, a fight call, a thief or a tangle is announced first (in the bot's voice, which takes a
  // few seconds); its clock starts once a message carrying its text goes out (arm), or after armWaitMs
  // without one, when tick hands the text back to post plainly. People may still act on it early.
  #cue(text) { return { cue: text, cuedAt: this.now(), armed: false, deadline: null }; }
  #timed() {
    const out = [];
    for (const l of this.lines.values()) if (!l.armed && (l.stage === "nibble" || (l.stage === "fight" && l.call))) out.push({ o: l, chan: l.chan, ms: l.stage === "nibble" ? this.windowMs : this.roundMs });
    for (const t of this.thieves.values()) if (!t.armed) out.push({ o: t, chan: t.chan, ms: this.shooMs });
    for (const g of this.tangles.values()) if (!g.armed) out.push({ o: g, chan: g.chan, ms: this.tangleMs });
    return out;
  }
  #start(x) { x.o.armed = true; x.o.armedAt = this.now(); x.o.deadline = this.now() + x.ms; }
  // a message just went out in chan: start the clocks whose announcement it carries; returns them
  arm(chan, text) {
    const said = norm(text);
    const got = [];
    for (const x of this.#timed()) if (low(x.chan) === low(chan) && x.o.cue && said.includes(norm(x.o.cue))) { this.#start(x); got.push(x.o.cue); }
    return got;
  }
  // something waiting for its announcement in chan (other things that turn up on their own wait)
  waiting(chan) { return this.#timed().some((x) => low(x.chan) === low(chan)); }

  // ---- the clock: call this every second; returns lines to post [{ chan, text, cue?, fallback? }]:
  // cue: an announcement whose clock waits for it; fallback: one that waited too long, so post it
  // plainly (its clock has started); neither: an ending ----
  tick() {
    const now = this.now();
    const posts = [];
    for (const x of this.#timed()) if (now - x.o.cuedAt >= this.armWaitMs) { this.#start(x); posts.push({ chan: x.chan, text: x.o.cue, fallback: true }); }
    for (const [k, l] of this.lines) {
      if (l.stage === "wait" && now >= l.nibbleAt) {
        const text = `${l.nick}, something's nibbling at your line... reel!`;
        Object.assign(l, { stage: "nibble", ...this.#cue(text) });
        const bp = this.#p(l.nick);
        bp.bites = (bp.bites ?? 0) + 1;
        this.store.save();
        posts.push({ chan: l.chan, text, cue: true, nick: l.nick });
      } else if (l.stage === "nibble" && l.armed && now > l.deadline) {
        this.lines.delete(k);
        const mp = this.#p(l.nick);
        mp.missed = (mp.missed ?? 0) + 1;
        this.#lost(mp, l.c, l.lbs);
        posts.push({ chan: l.chan, text: `Too slow, ${l.nick}: it stole the bait and swam off.` });
      } else if (l.stage === "fight" && !l.call && now >= l.nextAt) {
        l.call = this.rand() < 0.5 ? "run" : "tire";
        l.told ??= {};
        const say = l.told[l.call] ? "" : ` Say ${l.call === "run" ? "slack" : "reel"}!`;
        l.told[l.call] = true;
        const text = `${l.nick}: ${pickOne(l.call === "run" ? RUNS : TIRES, this.rand)}${say}`;
        Object.assign(l, this.#cue(text));
        posts.push({ chan: l.chan, text, cue: true, nick: l.nick });
      } else if (l.stage === "fight" && l.call && l.armed && now > l.deadline) {
        this.lines.delete(k);
        this.#lost(this.#p(l.nick), l.c, l.lbs);
        posts.push({ chan: l.chan, text: this.#snap(l) });
      }
    }
    for (const [ch, t] of this.thieves) {
      if (!t.armed || now <= t.deadline) continue;
      this.thieves.delete(ch);
      const p = this.#p(t.nick);
      p.stolen = (p.stolen ?? 0) + 1;
      this.store.save();
      posts.push({ chan: ch, text: `Nobody shooed it: the ${t.thief.name} ${t.thief.verb} with ${t.nick}'s ${t.c.name}.` });
    }
    for (const [ch, g] of this.tangles) {
      if (!g.armed || now <= g.deadline) continue;
      this.tangles.delete(ch);
      const ta = g.tugs[low(g.a)], tb = g.tugs[low(g.b)];
      if (ta === tb) { posts.push({ chan: ch, text: `${g.a} and ${g.b} tug to a draw (${ta} each), and both lines snap.` }); continue; }
      const [win, lose] = ta > tb ? [g.a, g.b] : [g.b, g.a];
      const w = this.#p(win);
      w.tugWins = (w.tugWins ?? 0) + 1;
      let c = this.#roll(w);
      for (let i = 0; i < 5 && c.junk; i++) c = this.#roll(w);
      const score = `${Math.max(ta, tb)} tugs to ${Math.min(ta, tb)}`;
      if (c.junk) { w.junk++; this.store.save(); posts.push({ chan: ch, text: `${win} wins the tug of war against ${lose}, ${score}, and lands... ${an(c.name)} ${c.name}.` }); continue; }
      const lbs = this.#weigh(c);
      posts.push({ chan: ch, text: `${win} wins the tug of war against ${lose}, ${score}, and lands ${an(c.name)} ${c.name}, ${lbs} pounds!${this.#credit(win, c, lbs)}` });
    }
    return posts;
  }
  // a line for the plain words someone just said ("reel", "slack", "tug", "shoo"), or null
  expects(chan, nick) {
    const l = this.lines.get(this.#key(chan, nick));
    return { line: Boolean(l && l.stage !== "wait"), call: l?.stage === "fight" ? l.call : null, tangle: Boolean(this.tangles.get(low(chan))?.tugs?.[low(nick)] != null),
      thief: this.thieves.has(low(chan)) || this.gullHere(chan) };
  }

  // reeling in a line nothing has bitten yet; a fish on the line has to be fought
  stopLine(chan, nick) {
    const k = this.#key(chan, nick), l = this.lines.get(k);
    if (!l) return null;
    if (l.stage !== "wait") return { ok: false, quiet: true, message: `Something's on your line, ${nick}: reel or slack, no walking away now.` };
    this.lines.delete(k);
    return { ok: true, message: `${nick} reels in an empty line and calls it a day.` };
  }
  // what's going on at the water in chan, for a status line ("" when nothing)
  status(chan) {
    const ls = [...this.lines.values()].filter((l) => low(l.chan) === low(chan));
    const parts = [];
    if (ls.length) parts.push(`Lines in the water: ${ls.map((l) => `${l.nick} (${l.stage === "wait" ? "waiting for a bite" : l.stage === "nibble" ? "a nibble" : "fighting a big one"})`).join(", ")}.`);
    const t = this.thieves.get(low(chan));
    if (t) parts.push(`A ${t.thief.name} is going for ${t.nick}'s ${t.c.name}.`);
    const g = this.tangles.get(low(chan));
    if (g) parts.push(`${g.a} and ${g.b} are in a tug of war.`);
    if (!t && this.gullHere(chan)) parts.push("A seagull is hanging around the fishing.");
    return parts.join(" ");
  }
  // the one that got away, a little bigger every time it's told
  tale(nick) {
    const p = this.#s.players[low(cleanNick(nick))];
    if (!p?.gotAway) return { ok: true, message: `${cleanNick(nick)} hasn't lost a fish yet, so there's no story to tell. Give it time.` };
    const was = p.taleLbs ?? p.gotAway.lbs;
    const now_ = Math.round(was * (1.1 + this.rand() * 0.25)) + 1;
    p.taleLbs = now_;
    p.tales = (p.tales ?? 0) + 1;
    this.store.save();
    const lines = [
      `${p.nick}'s ${p.gotAway.name} that got away? It was ${now_} pounds, easy. Pulled the boat halfway across the inlet.`,
      `The way ${p.nick} tells it now, that ${p.gotAway.name} was ${now_} pounds, and it looked right at them before it snapped the line.`,
      `${p.nick} holds their arms out wider than last time: the ${p.gotAway.name} was ${now_} pounds. Ask anyone. Well, nobody saw it.`,
    ];
    return { ok: true, message: `${pickOne(lines, this.rand)}${p.tales > 1 ? ` (Last time it was ${Math.round(was)}. It really was about ${Math.round(p.gotAway.lbs)}.)` : ""}` };
  }

  // ---- bait, the creel, releasing, giving, the collection ----
  bait(nick, what) {
    const p = this.#p(nick);
    const k = BAIT_NAMES[low(String(what ?? "").trim())];
    if (!String(what ?? "").trim()) {
      const now = p.bait ? `${nick} has ${BAITS[p.bait.kind]?.say ?? p.bait.kind} on, good for ${plural(p.bait.left, "more cast")}. ` : "";
      return { ok: true, quiet: !now, message: `${now}Bait: ${baitList().join(", ")}. Say ${this.cmd}bait and one.` };
    }
    if (!k) return { ok: false, quiet: true, message: `There's no bait called "${String(what).slice(0, 30)}". Try ${orList(Object.keys(BAITS))}.` };
    p.bait = { kind: k, left: this.baitUses };
    this.store.save();
    return { ok: true, message: `${nick} baits up with ${BAITS[k].say}, good for ${this.baitUses} casts.` };
  }
  creel(nick) {
    const p = this.#s.players[low(cleanNick(nick))];
    if (!p?.creel?.length) return { ok: true, message: `${cleanNick(nick)}'s creel is empty.` };
    const list = [...p.creel].sort((a, b) => b.lbs - a.lbs).slice(0, 10).map((f) => `${f.junk ? `${an(f.name)} ${f.name}` : `${f.name} ${f.lbs}`}${f.from ? ` (from ${f.from})` : ""}`);
    const nf = p.creel.filter((f) => !f.junk).length, nj = p.creel.length - nf;
    const count = [nf ? plural(nf, "fish", "fish") : "", nj ? plural(nj, "piece") + " of junk" : ""].filter(Boolean).join(" and ");
    return { ok: true, message: `${p.nick}'s creel (${count}): ${list.join(", ")}${p.creel.length > 10 ? ", and more" : ""}.` };
  }
  release(nick) {
    const p = this.#p(nick);
    const r = this.recent.get(low(nick));
    if (!r || this.now() - r.at > this.releaseMs) return { ok: false, quiet: true, message: `You can only release your last catch, within ${Math.round(this.releaseMs / 60_000)} minutes of landing it.` };
    const i = p.creel.findIndex((f) => f.name === r.name && f.lbs === r.lbs && f.at === r.at);
    if (i < 0) return { ok: false, quiet: true, message: "That fish isn't in your creel any more." };
    p.creel.splice(i, 1);
    this.recent.delete(low(nick));
    p.total = r1(p.total - r.lbs);
    p.released = (p.released ?? 0) + 1;
    this.#s.tagged.push({ name: r.name, lbs: r.lbs, by: nick, at: this.now() });
    if (this.#s.tagged.length > 40) this.#s.tagged.shift();
    this.store.save();
    return { ok: true, message: `${nick} lets the ${r.name} go. It swims off with ${nick}'s tag on its fin: whoever catches it again will find it bigger.` };
  }
  give(from, to, what = "", { present, botNick } = {}) {
    const t = cleanNick(to);
    if (!t) return { ok: false, quiet: true, message: `Give a fish to whom? Say ${this.cmd}give, a nick and a fish.` };
    if (low(t) === low(from)) return { ok: false, quiet: true, message: "It's already yours." };
    if (botNick && low(t) === low(botNick)) return { ok: false, quiet: true, message: "Thanks, but I'd only let it go." };
    if (present && !present(t)) return { ok: false, quiet: true, message: `${t} hasn't said anything here lately.` };
    const p = this.#p(from);
    const w = low(String(what).replace(/^(?:a|an|the|my)\s+/i, "").trim());
    // "last": the catch they just landed, exactly that one (not a bigger one of the same kind)
    if (w === "last") {
      const r = this.recent.get(low(from));
      const f = r && p.creel.find((x) => x.name === r.name && x.lbs === r.lbs && x.at === r.at);
      if (!f) return { ok: false, quiet: true, message: `Your last catch isn't in your creel any more. Say ${this.cmd}give, a nick and a fish.` };
      this.recent.delete(low(from)); // given away: it can't be released now
      return this.#hand(p, f, from, t);
    }
    const junkWord = /^(?:junk|trash|garbage|rubbish)$/.test(w);
    const pool = p.creel.filter((f) => !w || w === "biggest" || (junkWord && f.junk) || low(f.name).includes(w) || (!f.junk && w.includes(low(f.name).split(" ")[0])) ||
      (f.junk && low(f.name).split(/\s+/).some((x) => x.length >= 4 && w.includes(x))));
    if (!pool.length) return { ok: false, quiet: true, message: w ? `There's no ${w} in your creel. ${this.creel(from).message}` : "Your creel is empty." };
    const f = pool.reduce((a, b) => (b.lbs > a.lbs ? b : a));
    return this.#hand(p, f, from, t);
  }
  #hand(p, f, from, t) {
    if (f.junk) {
      p.creel.splice(p.creel.indexOf(f), 1);
      const q = this.#p(t);
      q.creel.push({ ...f, from });
      if (q.creel.length > this.creelMax) q.creel.splice(q.creel.indexOf(q.creel.reduce((a, b) => (b.lbs < a.lbs ? b : a))), 1);
      p.junkGiven = (p.junkGiven ?? 0) + 1;
      this.store.save();
      return { ok: true, message: `${from} hands ${t} ${an(f.name)} ${f.name}. How thoughtful.` };
    }
    p.creel.splice(p.creel.indexOf(f), 1);
    const q = this.#p(t);
    q.creel.push({ ...f, from });
    if (q.creel.length > this.creelMax) q.creel.splice(q.creel.indexOf(q.creel.reduce((a, b) => (b.lbs < a.lbs ? b : a))), 1);
    p.given = (p.given ?? 0) + 1;
    q.received = (q.received ?? 0) + 1;
    this.store.save();
    return { ok: true, message: `${from} gives ${t} ${an(f.name)} ${f.name}, ${f.lbs} pounds.` };
  }
  collection(nick) {
    const p = this.#s.players[low(cleanNick(nick))];
    const have = SPECIES.filter((n) => p?.species?.[n]);
    if (!have.length) return { ok: true, message: `${cleanNick(nick)} hasn't landed a fish yet.` };
    const missing = SPECIES.length - have.length;
    return { ok: true, message: `${p.nick} has landed ${have.length} of ${SPECIES.length} species: ${have.join(", ")}.${missing ? ` ${missing} still to find.` : " Every one of them!"}` };
  }

  stats(nick) {
    const p = this.#s.players[low(cleanNick(nick))];
    if (!p) return { ok: true, message: `${cleanNick(nick)} hasn't been fishing yet.` };
    const have = SPECIES.filter((n) => p.species?.[n]).length;
    const more = [p.bites ? `${plural(p.bites, "bite")} (${p.hooked ?? 0} hooked, ${p.missed ?? 0} missed)` : "",
      p.early ? `yanked too soon ${plural(p.early, "time")}` : "", p.teased ? `${plural(p.teased, "nibble")} that thought better of it` : "",
      p.lost ? `${plural(p.lost, "fish", "fish")} got away${p.gotAway ? ` (the biggest about ${Math.round(p.gotAway.lbs)} pounds)` : ""}` : "",
      p.stolen ? `${p.stolen} stolen` : "", p.saves ? `saved ${plural(p.saves, "catch", "catches")} from thieves` : "", p.released ? `released ${p.released}` : "",
      p.tugWins ? `won ${plural(p.tugWins, "tug of war", "tugs of war")}` : ""].filter(Boolean);
    return { ok: true, message: `${p.nick}: ${plural(p.fish, "fish", "fish")} from ${plural(p.casts, "cast")}, ${p.total} pounds kept, ${plural(p.junk, "piece")} of junk` +
      `${p.best ? `, biggest a ${p.best.lbs} pound ${p.best.name}` : ""}, ${have} of ${SPECIES.length} species${more.length ? `; ${more.join(", ")}` : ""}.` };
  }
  board() {
    const all = Object.values(this.#s.players);
    const ps = all.filter((p) => p.best);
    if (!ps.length) return { ok: true, message: "Nobody has caught a fish yet." };
    const big = [...ps].sort((a, b) => b.best.lbs - a.best.lbs).slice(0, 5).map((p, i) => `${i + 1}. ${p.nick}, ${p.best.lbs} pound ${p.best.name}`).join("; ");
    const most = all.filter((p) => p.total > 0).sort((a, b) => b.total - a.total).slice(0, 3).map((p) => `${p.nick} ${p.total} pounds`).join(", ");
    // (everything released: nobody has pounds to their name, so that part is left out)
    return { ok: true, message: `Biggest catches: ${big}.${most ? ` Most pounds caught: ${most}.` : ""}` };
  }
}
