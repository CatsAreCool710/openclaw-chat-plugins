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
const an = (w) => (/^[aeiou]/i.test(w) && !/^(?:usb|uni|eu|one\b)/i.test(w) ? "an" : "a");
const bare = (s) => String(s ?? "").trim().replace(/^(?:a|an|the|my|that|this|some)\s+/i, "");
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
  // fish spelled wrong on purpose, and other puns
  { name: "fsh", w: 0.6, min: 1, max: 9, silly: true, quip: "It's a fish with no I's, so it never saw the hook coming.", dish: "fsh and chps" },
  { name: "fiiish", w: 0.5, min: 1, max: 9, silly: true, quip: "It's a fish with three I's. It watched you the whole way up, and it blinks them one at a time.", dish: "fiiish and chiiips" },
  { name: "hsif", w: 0.3, min: 1, max: 8, silly: true, quip: "It's a fish backwards. It came up tail first and it's saying goodbye instead of hello.", dish: "spihc and hsif" },
  { name: "phish", w: 0.4, min: 1, max: 6, silly: true, quip: "It says your account has been suspended, and it needs your password to fix that.", dish: "phish and chips" },
  { name: "suspiciously red herring", w: 0.3, min: 1, max: 3, silly: true, quip: "It has nothing to do with anything. Forget you caught it." },
  { name: "holy mackerel", w: 0.3, min: 1, max: 6, silly: true, quip: "It has a tiny halo, and there's a choir somewhere under the dock." },
  { name: "sole mate", w: 0.3, min: 1, max: 5, silly: true, quip: "It's been waiting its whole life for you. It's already picked out curtains." },
  { name: "smelt that dealt it", w: 0.3, min: 0.2, max: 1, silly: true, quip: "Whoever smelt it caught it." },
  { name: "carp diem", w: 0.3, min: 3, max: 25, silly: true, quip: "It seized the day. Then it seized your bait." },
  { name: "god-complex cod", w: 0.3, min: 5, max: 40, silly: true, quip: "It made this lake, apparently, and it's disappointed in what you've done with the place." },
  { name: "loan shark", w: 0.25, min: 40, max: 200, silly: true, quip: "You owe it a fish now. By Friday. With interest." },
  { name: "just-for-the-halibut", w: 0.25, min: 20, max: 150, silly: true, quip: "Why did you catch it? Exactly." },
  { name: "minnow-taur", w: 0.3, min: 0.2, max: 2, silly: true, quip: "Half bull, all minnow. It got lost in its own maze." },
  { name: "swordfish with a butter knife", w: 0.25, min: 30, max: 200, silly: true, quip: "Budget cuts. It'll still spread you." },
  { name: "pike-a-boo", w: 0.3, min: 3, max: 20, silly: true, quip: "Now you see it. Now you don't. Now you see it." },
  { name: "monkfish on a vow of silence", w: 0.3, min: 3, max: 30, silly: true, quip: "It broke the vow to complain about the hook." },
  { name: "gillty bystander", w: 0.3, min: 1, max: 8, silly: true, quip: "It saw nothing, and it isn't saying another word without a lawyer." },
  { name: "roe-bot", w: 0.3, min: 1, max: 7, silly: true, quip: "Beep. Blub. Its eggs need a firmware update." },
  { name: "legendary golden halibut", w: 0.4, min: 150, max: 400, big: true, legend: true },
];
// Things that start another game (only offered when that game can start here right now). Add-ons
// push their own: { name, w, special: "their key", rider: "what it says when it comes up attached to some junk" }, and handle it when the cast comes back with that special.
export const SPECIALS = [
  { name: "waterlogged bomb", w: 1.2, special: "bomb", rider: "there's a bomb tied to it" },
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
// "12.5 pounds (5.7 kg)"
export const weight = (lbs) => `${lbs} pound${lbs === 1 ? "" : "s"} (${Math.round(lbs * 4.5359237) / 10} kg)`;
// Fish and junk from somewhere in particular ({ region: ["AU"] }, pushed by add-ons): mostly for people
// who are there (cast's `region`), and a rare stray for everyone else. Together the locals come up about
// four times in ten; a stray about once in forty.
const LOCAL_SHARE = 0.65, STRAY_SHARE = 0.025;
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
// Music for the fish (`tunes, or "/me puts on ... to attract more fish"): what's playing changes the
// next cast. Loud brings up bigger and stranger things, mellow keeps the junk away and always gets
// something, and anything else is a party (coins and oddballs).
const LOUD_MUSIC = /\b(?:metal|punk|hardcore|grindcore|thrash|doom|djent|gwar|slayer|metallica|megadeth|pantera|motorhead|mot\u00f6rhead|misfits|danzig|samhain|maiden|sabbath|slipknot|cannibal|anthrax|ramones|rammstein|ministry|manson|zombie|murderland|diemonsterdie|steel\s*panther|ac\/?dc|judas\s+priest|dio|sepultura|venom|mayhem)\b/i;
const MELLOW_MUSIC = /\b(?:country|folk|jazz|classical|ambient|lullab\w*|acoustic|blues|bluegrass|gospel|lo-?fi|piano|enya|whale\s*song|mozart|bach|chopin|cash|parton|nelson|denver|taylor|simon|norah|easy\s+listening)\b/i;
const TUNES = {
  loud: { line: "The water starts to shake. Something big down there is headbanging.", w: (c) => (c.big || c.legend ? 2.5 : c.silly ? 3 : 1) },
  mellow: { line: "The lake goes still. Something down there is swaying.", w: (c) => (c.junk ? 0.25 : 1) },
  party: { line: "Something under the surface is dancing, badly.", w: (c) => (c.coin || c.silly ? 3 : 1) },
};
const TUNE_MS = 10 * 60_000, TUNE_EVERY = 3 * 60_000;
export const musicKind = (title) => (LOUD_MUSIC.test(title) ? "loud" : MELLOW_MUSIC.test(title) ? "mellow" : "party");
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
// The seagull war: the Boss Gull turns up when the gulls are winning (or now and then), doesn't shoo,
// and takes two shotgun hits; a cannon, Alka-Seltzer or a bribe works on it like on any gull
const BOSS_GULL = "Boss Gull";
const BOSS_CHANCE = 0.08;
const CANNON_HIT = 0.75;
const SELTZER_WORKS = 0.7;
// eating, cooking and throwing what's in the creel (a catch can bring its own lines: eat, dish)
const GROSS = [
  (n, w) => `${n} eats the ${w}. Crunchy.`,
  (n, w) => `${n} eats the ${w}. Nobody stops them. Nobody could have.`,
  (n, w) => `${n} chews on the ${w} for a long, thoughtful minute, then swallows. That's going to come out later.`,
  (n, w) => `${n} takes a bite of the ${w}, and it fights back a little.`,
  (n, w) => `${n} eats the ${w} like it's a granola bar. The dock goes quiet.`,
];
const RAW = [
  (n, w) => `${n} bites straight into the raw ${w}. Sushi, technically.`,
  (n, w) => `${n} eats the ${w} raw, scales and all, like a bear. The bears are impressed.`,
];
const MEAL = [
  (n, w) => `${n} digs into the ${w}. Honestly? Delicious.`,
  (n, w) => `${n} eats the ${w} right off the dock. Chef's kiss.`,
  (n, w) => `${n} polishes off the ${w} and licks the plate.`,
];
const GULL_DISHES = ["seagull roast", "beach chicken", "seagull wings, extra hot", "seagull pot pie"];
const DISHES = ["pan-fried {f}", "{f} chowder", "smoked {f}", "beer-battered {f}", "{f} tacos", "grilled {f}", "{f} on a stick, campfire style"];
const BODY = ["chest", "back", "forehead", "lap", "elbow", "shin"];

// Weights that mean something, from add-ons: { lbs, within, chance, landed: (nick, name) => "", eat: (nick, name) => "", lucky }.
// A catch within that much of one may weigh exactly that; landed is said then, eat when it's eaten, and
// lucky means their next cast can't come up empty.
export const LUCKY = [];
const oddOne = (lbs) => LUCKY.find((x) => x.lbs === lbs);
const BLAST_EVERY = 60 * 60_000;

export class Fishing {
  constructor(store, { rand = Math.random, now = () => Date.now(), cooldownMs = 30_000, nothingChance = 0.15, riderChance = 0.1, biteChance = 0.5,
    nibbleMinMs = 8_000, nibbleMaxMs = 15_000, windowMs = 12_000, roundGapMinMs = 3_000, roundGapMaxMs = 6_000, roundMs = 14_000,
    thiefChance = 0.25, thiefMinLbs = 5, shooMs = 18_000, tangleMs = 15_000, releaseMs = 5 * 60_000, creelMax = 30, tagChance = 0.35, baitUses = 5, armWaitMs = 20_000, cmd = "`" } = {}) {
    Object.assign(this, { store, rand, now, cooldownMs, nothingChance, riderChance, biteChance, nibbleMinMs, nibbleMaxMs, windowMs, roundGapMinMs, roundGapMaxMs, roundMs,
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
  #roll(p, specials = {}, tune = null, region = []) {
    const at = new Set([region].flat().filter(Boolean)), isLocal = (c) => c.region.some((r) => at.has(r));
    const sum = (xs) => xs.reduce((a, c) => a + c.w, 0), placed = CATCHES.filter((c) => c.region?.length);
    const base = sum(CATCHES.filter((c) => !c.region?.length)), locals = sum(placed.filter(isLocal)), strays = sum(placed) - locals;
    const from = (c) => (!c.region?.length ? 1 : isLocal(c) ? (base * LOCAL_SHARE) / locals : (base * STRAY_SHARE) / strays);
    const bait = p.bait && BAITS[p.bait.kind];
    const coins = COINS.filter((x) => x.coin <= (Number(specials.coins) || 0));
    const list = [...CATCHES, ...coins, ...SPECIALS.filter((x) => specials[x.special])].map((c) => ({ c, w: c.w * (bait ? bait.boost?.[c.name] ?? 1 : p.bait?.odd ? (c.silly || c.odd ? 5 : c.junk || c.rare ? 1.5 : 1) : 1) * (tune?.w(c) ?? 1) * from(c) }));
    const total = list.reduce((a, x) => a + x.w, 0);
    let r = this.rand() * total, c = list[0].c;
    for (const x of list) { if ((r -= x.w) < 0) { c = x.c; break; } }
    return c;
  }
  #weigh(c) { // bigger fish are rarer
    const w = r1(c.min + (c.max - c.min) * this.rand() ** 2);
    return LUCKY.find((x) => x.lbs >= c.min && x.lbs <= c.max && Math.abs(w - x.lbs) <= x.within && this.rand() < x.chance)?.lbs ?? w;
  }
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
    const odd = p.bait.odd;
    delete p.bait;
    return odd ? " That was the last of the bait." : ` That was the last of the ${say}.`;
  }

  // ---- casting ----
  // timed: bites, fights, thieves and tangles (the caller can post tick()'s lines);
  // specials: { bomb, bottle, ...an add-on's } that may come up; target: cast at someone to tangle lines
  cast(nick, { chan = "", target = "", timed = false, specials = {}, botNick = "", present, region = [] } = {}) {
    const now = this.now();
    if (timed && chan && this.lines.has(this.#key(chan, nick))) return { ok: false, quiet: true, message: `${nick}, your line's already in the water.` };
    const busy = this.#ready(nick);
    if (busy) return busy;
    const t = cleanNick(target);
    if (t && timed && chan) return this.#tangle(nick, t, chan, { botNick, present });
    this.last.set(low(nick), now);
    const p = this.#p(nick);
    p.casts++;
    // music lasts for one cast
    const song = p.music && now - p.music.at < TUNE_MS ? p.music : null, tune = song ? TUNES[song.kind] : null;
    if (p.music) { if (!p.music.gift) p.musicAt = p.music.at; delete p.music; }
    const baitSay = `${p.bait ? ` with ${BAITS[p.bait.kind]?.say ?? p.bait.kind}` : ""}${song ? ` to the sound of ${song.title}` : ""}`;
    if (chan) this.#gullGone(chan);
    if (chan && !p.lucky && this.grudges.delete(this.#key(chan, nick))) { // (a lucky cast comes first)
      // the gull nobody shooed: it's back, and it takes the bait before it hits the water
      const what = p.bait ? BAITS[p.bait.kind]?.say ?? p.bait.kind : "the bait";
      delete p.bait;
      p.gullTheft = (p.gullTheft ?? 0) + 1;
      this.store.save();
      return { ok: true, message: `${nick} casts, and that seagull from before swoops in and snatches ${what} right off the hook. It's been waiting. Nothing on the line this time.` };
    }
    const lucky = p.lucky;
    delete p.lucky;
    if (song?.kind !== "mellow" && !lucky && this.rand() < this.nothingChance) {
      const out = this.#useBait(p);
      const what = pickOne(NOTHING, this.rand);
      if (/nibbled/.test(what)) p.teased = (p.teased ?? 0) + 1;
      this.last.set(low(nick), Math.min(this.now(), this.now() - this.cooldownMs + 6_000)); // nothing on the line: no long wait before the next try
      if (chan && /seagull/.test(what)) this.gulls.set(low(chan), { nick, at: now }); // hanging around, for a while
      this.store.save();
      return { ok: true, message: `${nick} casts a line${baitSay}. ${what}${out}` };
    }
    const c = this.#roll(p, specials, tune, region);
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
      this.#trim(p);
      // now and then the junk isn't alone: a special (a bomb, an add-on's) is attached to it. They keep the junk.
      const riders = this.riderChance > 0 ? SPECIALS.filter((x) => x.rider && specials[x.special]) : [];
      if (riders.length && this.rand() < this.riderChance) {
        const x = pickOne(riders, this.rand), junk = `${an(c.name)} ${c.name}`;
        p.riders = (p.riders ?? 0) + 1;
        this.store.save();
        return { ok: true, special: x.special, junk, message: `${nick} casts a line${baitSay} and reels in... ${junk}, and ${x.rider}!${out}` };
      }
      this.store.save();
      return { ok: true, message: `${nick} casts a line${baitSay} and reels in... ${an(c.name)} ${c.name}.${c.quip ? ` ${c.quip}` : c.rare ? " Rare! Somebody frame that." : " Not exactly dinner."}${out}` };
    }
    let lbs = this.#weigh(c);
    const tag = this.#tagged(c);
    if (tag) lbs = tag.lbs;
    if (timed && chan && (c.big || this.rand() < this.biteChance)) {
      this.lines.set(this.#key(chan, nick), { chan, nick, c, lbs, tag, stage: "wait", castAt: now, wait: this.nibbleMinMs + this.rand() * (this.nibbleMaxMs - this.nibbleMinMs) });
      this.store.save();
      const first = !p.bites && !p.early ? " When it nibbles, say reel." : "";
      return { ok: true, waiting: true, message: `${nick} casts a line${baitSay} and waits for a bite.${first}${out}` };
    }
    this.store.save();
    return this.#landed(nick, chan, c, lbs, tag, { lead: `${nick} casts a line${baitSay} and lands`, timed, out });
  }

  // put some music on for the fish: it goes with the next cast
  music(nick, title) {
    const t = String(title ?? "").replace(/[\u0000-\u001f`]/g, "").replace(/\s+/g, " ").trim().replace(/[.!,;:]+$/, "").slice(0, 70);
    if (!t) return { ok: false, quiet: true, message: `Put what on, ${nick}? ${this.cmd}tunes and a song, a band or a style: loud brings up bigger, stranger things, mellow keeps the junk away.` };
    const p = this.#p(nick), now = this.now();
    if (p.music && now - p.music.at < TUNE_MS) return { ok: false, quiet: true, message: `${p.music.title} is already playing, ${nick}. Cast!` };
    const wait = TUNE_EVERY - (now - (p.musicAt ?? -Infinity));
    if (wait > 0) return { ok: false, quiet: true, message: `The fish are still humming your last one, ${nick}. Give them ${Math.ceil(wait / 60_000)} more minute${Math.ceil(wait / 60_000) === 1 ? "" : "s"}.` };
    const kind = musicKind(t);
    p.music = { title: t, kind, at: now };
    p.tunes = (p.tunes ?? 0) + 1;
    this.store.save();
    return { ok: true, kind, message: `${nick} puts on ${t} for the fish. ${TUNES[kind].line} Now cast!` };
  }

  // for add-ons: their next cast can't come up empty; tune: something's stirring, so it runs big and strange too
  luck(nick, { tune = "" } = {}) {
    const p = this.#p(nick);
    p.lucky = true;
    if (tune) p.music = { title: tune, kind: "loud", at: this.now(), gift: true };
    this.store.save();
    return true;
  }

  // a fish is out of the water: it's theirs, unless a thief gets it first
  #landed(nick, chan, c, lbs, tag, { lead, timed = false, out = "" }) {
    if (timed && chan && lbs >= this.thiefMinLbs && !this.thieves.has(low(chan)) && this.rand() < this.thiefChance) {
      const thief = THIEVES.find((x) => lbs <= x.upTo);
      const w = this.#war, me = w.by[low(nick)];
      const boss = thief.name === "seagull" && (w.gulls - w.people >= 3 || this.rand() < BOSS_CHANCE);
      // a gull that remembers: whoever has shot a lot of them gets told it's personal
      const grudge = thief.name === "seagull" && (me?.shot ?? 0) >= 3 ? ` It recognizes ${nick}. This one's personal.` : "";
      const message = boss
        ? `${lead} ${an(c.name)} ${c.name}, ${weight(lbs)}! But the ${BOSS_GULL} is going for it: twice the size of any seagull, and it doesn't shoo. Shoot it twice, cannon it, feed it Alka-Seltzer, or bribe it!${out}`
        : `${lead} ${an(c.name)} ${c.name}, ${weight(lbs)}! But ${an(thief.name)} ${thief.name} is going for it: anyone, shoo it off!${grudge}${out}`;
      this.thieves.set(low(chan), { chan, nick, c, lbs, tag, thief, boss, ...this.#cue(message) });
      return { ok: true, thief: thief.name, message };
    }
    return { ok: true, big: Boolean(c.big), legend: Boolean(c.legend), message: `${lead} ${an(c.name)} ${c.name}, ${weight(lbs)}!${this.#credit(nick, c, lbs, tag)}${out}` };
  }
  // counts the catch; returns what's special about it
  #credit(nick, c, lbs, tag) {
    const said = this.#count(nick, c, lbs, tag), x = oddOne(lbs);
    if (x?.lucky) { this.#p(nick).lucky = true; this.store.save(); }
    return said + (x?.landed ? ` ${x.landed(nick, c.name)}` : "");
  }
  #count(nick, c, lbs, tag) {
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
    this.#trim(p);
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
      newSpecies && SPECIES.includes(c.name) && p.fish > 1 ? `A new species for ${nick}: ${have} of ${SPECIES.length}.` : "",
    ].filter(Boolean).join(" ");
    return extra ? ` ${extra}` : "";
  }
  #lost(p, c, lbs) { p.lost = (p.lost ?? 0) + 1; if (lbs > (p.gotAway?.lbs ?? 0)) { p.gotAway = { name: c.name, lbs }; delete p.taleLbs; p.tales = 0; } this.store.save(); }

  // ---- the bite and the fight ----
  reel(chan, nick) { return (!this.lines.has(this.#key(chan, nick)) && this.#reelGull(chan, nick)) || this.#act(chan, nick, "reel"); }
  // a hidden extra: the gull has your catch by the tail and your line's still on it. Reel, and you may land both.
  #reelGull(chan, nick) {
    const t = this.thieves.get(low(chan));
    if (!t || low(t.nick) !== low(nick) || t.thief.name !== "seagull") return null;
    if (t.reeled) return { ok: true, message: `${nick}'s line is already wrapped around its wings. ${t.boss ? "It's enjoying it." : "Shoo it!"}` };
    t.reeled = true;
    if (t.boss || this.rand() >= 0.4) return { ok: true, missed: true, message: `${nick} reels. The ${t.boss ? BOSS_GULL : "seagull"} reels back. The line goes slack, and it's still after the ${t.c.name}: ${t.boss ? "get it!" : "shoo it!"}` };
    const lbs = r1(1.5 + this.rand() * 2.5), p = this.#p(nick);
    p.creel.push({ name: "seagull", lbs, at: this.now() });
    this.#trim(p);
    p.fishAndChicken = (p.fishAndChicken ?? 0) + 1;
    this.#won(nick, "fishing line");
    return { ok: true, message: `${nick} reels in the ${t.c.name} AND the seagull holding it! Fish and chicken: ${lbs} pounds of furious bird goes in the creel too.${this.#kept(nick, t, "reel")}` };
  }
  // fishing with dynamite: a blast an hour each. What floats up goes in the creel, but it isn't fishing, so it
  // never counts for stats or records.
  dynamite(chan, nick) {
    const p = this.#p(nick), now = this.now();
    if (chan && this.lines.has(this.#key(chan, nick))) return { ok: false, quiet: true, message: `Your own line's in that water, ${nick}. Reel in first.` };
    const wait = BLAST_EVERY - (now - (p.blastAt ?? -Infinity));
    if (wait > 0) return { ok: false, quiet: true, message: `You're out of dynamite, ${nick}, and your ears are still ringing. ${Math.ceil(wait / 60_000)} more minute${wait > 60_000 ? "s" : ""}.` };
    p.blastAt = now;
    p.blasts = (p.blasts ?? 0) + 1;
    this.last.set(low(nick), now);
    const r = this.rand();
    let message;
    if (r < 0.15) message = `${nick} lights the dynamite and throws it in. Fsst. The fuse was wet. A trout spits it back onto the dock.`;
    else if (r < 0.35) message = `KABOOM! ${nick} was still holding the boat's anchor rope. No fish, no boat, and a very wet ${nick}.`;
    else if (r < 0.5) {
      p.creel.push({ name: "old rubber boot", lbs: 0, junk: true, at: now });
      this.#trim(p);
      message = `KABOOM! It rains boots. Just boots. One lands in ${nick}'s creel.`;
    } else {
      const small = CATCHES.filter((c) => !c.junk && !c.big && !c.legend && c.max > 0), got = [];
      for (let i = 2 + Math.floor(this.rand() * 3); i > 0 && small.length; i--) {
        const c = pickOne(small, this.rand), lbs = r1(c.min + (c.max - c.min) * this.rand() * 0.4);
        p.creel.push({ name: c.name, lbs, blast: true, at: now });
        this.#trim(p);
        got.push(`${an(c.name)} ${c.name} (${lbs})`);
      }
      message = `KABOOM! Up floats ${got.length > 1 ? `${got.slice(0, -1).join(", ")} and ${got.at(-1)}` : got[0]}, very surprised. Into ${nick}'s creel. That's not fishing, so it doesn't count for any records.`;
    }
    this.store.save();
    return { ok: true, message };
  }
  // an add-on's own weapon against the gull here: { weapon, chance, hit: (who) => "", miss: (who) => "" }. null with no gull about.
  smack(chan, nick, { weapon, chance = 0.5, hit, miss }) {
    const x = this.#gullTarget(chan);
    if (!x) return null;
    const { t, g } = x;
    if (t && t.thief.name !== "seagull") return { ok: true, message: `${nick} raises the ${weapon} at the ${t.thief.name}, and thinks better of it. Shoo it instead!` };
    const o = t ?? g, who = t?.boss ? `the ${BOSS_GULL}` : "the seagull";
    o.smackBy ??= new Set();
    if (o.smackBy.has(low(nick))) return { ok: true, message: `${nick} already threw the ${weapon}. Try something else!` };
    o.smackBy.add(low(nick));
    if (this.rand() >= (t?.boss ? chance * 0.6 : chance)) return { ok: true, missed: true, message: miss(who) };
    this.#won(nick, weapon, t?.boss);
    if (g) { this.gulls.delete(low(chan)); return { ok: true, message: hit(who) }; }
    return { ok: true, message: `${hit(who)}${this.#kept(nick, t, weapon)}` };
  }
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
      Object.assign(l, { stage: "fight", round: 0, rounds: l.c.legend ? 3 : 2, call: null, nextAt: this.now() + 30_000 + this.#gap(), heard: false }); // (sooner once "Fish on" is out: arm)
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
    if (t.boss) return { ok: true, message: `${nick} waves their arms at the ${BOSS_GULL}. It doesn't shoo. It looks at ${nick} like ${nick} is the one who should leave.` };
    this.thieves.delete(low(chan));
    const self = low(nick) === low(t.nick);
    if (!self) { const s = this.#p(nick); s.saves = (s.saves ?? 0) + 1; }
    if (t.thief.name === "seagull") this.#won(nick, "shoo");
    return { ok: true, message: `${self ? `${nick} shoos the ${t.thief.name} off and keeps` : `${nick} shoos the ${t.thief.name} off, and ${t.nick} keeps`} the ${t.c.name}, ${weight(t.lbs)}!${this.#credit(t.nick, t.c, t.lbs, t.tag)}` };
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
      // one shell each, except at the boss: it takes two hits, and one person may land both
      if (t.shotBy.has(low(nick)) && !(t.boss && t.hit && t.hitBy === low(nick))) return { ok: true, message: t.boss ? `${nick} is out of shells. Somebody else, or the cannon, or some Alka-Seltzer!` : `${nick} is out of shells. Shoo it, quick!` };
      if (t.boss) t.hitBy = null;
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
        const message = `${pickOne(GULL_MISSES, this.rand)(nick)} It's still going for the ${t.c.name}: ${t.boss ? "get it!" : "shoo it!"}`;
        Object.assign(t, this.#cue(message));
        return { ok: true, missed: true, message };
      }
      if (t.boss && !t.hit) {
        t.hit = true;
        t.hitBy = low(nick);
        const message = `BOOM! ${nick} hits the ${BOSS_GULL}. It loses a few feathers and gets angrier. One more hit!`;
        Object.assign(t, this.#cue(message));
        return { ok: true, message };
      }
      this.thieves.delete(low(chan));
      this.#won(nick, "shotgun", t.boss);
      const s = this.#p(nick);
      s.gullsShot = (s.gullsShot ?? 0) + 1;
      if (low(nick) !== low(t.nick)) s.saves = (s.saves ?? 0) + 1;
      return { ok: true, message: `BOOM! ${nick} takes a shotgun to the ${t.boss ? BOSS_GULL : "seagull"}, and it's nothing but drifting feathers. ${low(nick) === low(t.nick) ? `${nick} keeps` : `${t.nick} keeps`} the ${t.c.name}, ${weight(t.lbs)}!${this.#credit(t.nick, t.c, t.lbs, t.tag)}` };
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
    this.#won(nick, "shotgun");
    return { ok: true, message: `BOOM! ${nick} grabs a shotgun and blasts the seagull that was eyeing the bait. A few feathers drift down onto the water.` };
  }

  // ---- tangled lines ----
  #tangle(nick, t, chan, { botNick, present }) {
    if (/^(me|myself)$/i.test(t) || low(t) === low(nick)) return { ok: false, quiet: true, message: `You can't tangle your own line, ${nick}. Well, you can, but nobody wins.` };
    // the bot's line: it tugs back by itself (tick), at its own pace for this round
    const vsBot = Boolean(botNick && low(t) === low(botNick));
    if (vsBot) t = botNick;
    if (!vsBot && present && !present(t)) return { ok: false, quiet: true, message: `${t} hasn't said anything here lately.` };
    if (this.tangles.has(low(chan))) return { ok: false, quiet: true, message: "There's already a tangle to sort out here." };
    this.last.set(low(nick), this.now());
    this.#p(nick).casts++;
    if (!vsBot) this.#p(t);
    const message = `${nick} casts right across ${t}'s line, and they tangle! Tug of war: ${nick} and ${t}, say tug as many times as you can. Whoever tugs most in ${Math.round(this.tangleMs / 1000)} seconds lands the catch.`;
    this.tangles.set(low(chan), { chan, a: nick, b: t, tugs: { [low(nick)]: 0, [low(t)]: 0 }, ...this.#cue(message),
      ...(vsBot ? { bot: botNick, botRate: 0.3 + this.rand() * 0.3 } : {}) });
    this.store.save();
    return { ok: true, tangle: true, message };
  }
  tug(chan, nick) {
    const g = this.tangles.get(low(chan));
    if (!g) {
      // a tug just after the whistle: nothing to say, the result is on its way or already out
      const e = this.tangleEnded?.get(low(chan));
      if (e && this.now() - e.at < 10_000 && e.who.includes(low(nick))) return { ok: true, silent: true, late: true };
      return null;
    }
    if (!(low(nick) in g.tugs)) return null;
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
    // a cast that's been told: only now does the wait for a bite begin, so the bite can't come first
    for (const l of this.lines.values()) if (l.stage === "wait" && !l.nibbleAt && low(l.chan) === low(chan) && said.includes(norm(`${l.nick} casts a line`)) && said.includes("waits for a bite")) l.nibbleAt = this.now() + l.wait;
    for (const l of this.lines.values()) if (l.stage === "fight" && l.heard === false && low(l.chan) === low(chan) && said.includes(norm(`Fish on, ${l.nick}!`))) { l.heard = true; l.nextAt = this.now() + this.#gap(); }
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
      // (never seen going out: 30 seconds after the cast at the latest)
      if (l.stage === "wait" && !l.nibbleAt && now - l.castAt >= 30_000) l.nibbleAt = now;
      if (l.stage === "wait" && l.nibbleAt && now >= l.nibbleAt) {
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
      if (t.thief.name === "seagull") { this.#war.gulls++; if (t.boss) this.#war.bossWins = (this.#war.bossWins ?? 0) + 1; }
      this.store.save();
      posts.push({ chan: ch, text: t.boss ? `Nobody stopped it: the ${BOSS_GULL} flaps off with ${t.nick}'s ${t.c.name}, slowly, so everyone can watch.`
        : `Nobody shooed it: the ${t.thief.name} ${t.thief.verb} with ${t.nick}'s ${t.c.name}.` });
    }
    for (const [ch, g] of this.tangles) {
      if (g.bot && g.armed && now <= g.deadline && this.rand() < g.botRate) g.tugs[low(g.bot)]++;
      if (!g.armed || now <= g.deadline) continue;
      this.tangles.delete(ch);
      (this.tangleEnded ??= new Map()).set(ch, { at: now, who: [low(g.a), low(g.b)] });
      const ta = g.tugs[low(g.a)], tb = g.tugs[low(g.b)];
      // the other one never tugged back (away, or busy): no fight, so no free fish
      if (!ta || !tb) {
        const [did, didnt] = ta ? [g.a, g.b] : [g.b, g.a];
        posts.push({ chan: ch, text: ta || tb
          ? `${didnt} never tugged back, so there's no fight: the lines just come apart, and ${did} reels in nothing.`
          : `Nobody tugged, so the lines just come apart.` });
        continue;
      }
      if (ta === tb) { posts.push({ chan: ch, text: `${g.a} and ${g.b} tug to a draw (${ta} each), and both lines snap.` }); continue; }
      const [win, lose] = ta > tb ? [g.a, g.b] : [g.b, g.a];
      // the bot doesn't keep fish: it wins the pull and lets the catch go
      if (g.bot && low(win) === low(g.bot)) { posts.push({ chan: ch, text: `${win} wins the tug of war against ${lose}, ${Math.max(ta, tb)} tugs to ${Math.min(ta, tb)}, and lets the catch go.` }); continue; }
      const w = this.#p(win);
      w.tugWins = (w.tugWins ?? 0) + 1;
      let c = this.#roll(w);
      for (let i = 0; i < 5 && c.junk; i++) c = this.#roll(w);
      const score = `${Math.max(ta, tb)} tugs to ${Math.min(ta, tb)}`;
      if (c.junk) { w.junk++; this.store.save(); posts.push({ chan: ch, text: `${win} wins the tug of war against ${lose}, ${score}, and lands... ${an(c.name)} ${c.name}.` }); continue; }
      const lbs = this.#weigh(c);
      posts.push({ chan: ch, text: `${win} wins the tug of war against ${lose}, ${score}, and lands ${an(c.name)} ${c.name}, ${weight(lbs)}!${this.#credit(win, c, lbs)}` });
    }
    return posts;
  }
  // a line for the plain words someone just said ("reel", "slack", "tug", "shoo"), or null
  expects(chan, nick) {
    const l = this.lines.get(this.#key(chan, nick));
    return { line: Boolean(l && l.stage !== "wait"), call: l?.stage === "fight" ? l.call : null, tangle: Boolean(this.tangles.get(low(chan))?.tugs?.[low(nick)] != null),
      thief: this.thieves.has(low(chan)) || this.gullHere(chan),
      gull: low(this.thieves.get(low(chan))?.nick) === low(nick) && this.thieves.get(low(chan)).thief.name === "seagull" };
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
    const k = BAIT_NAMES[low(String(what ?? "").trim().replace(/[.!?]+$/, ""))];
    if (!String(what ?? "").trim()) {
      const now = p.bait ? `${nick} has ${BAITS[p.bait.kind]?.say ?? p.bait.kind} on, good for ${plural(p.bait.left, "more cast")}. ` : "";
      return { ok: true, quiet: !now, message: `${now}Bait: ${baitList().join(", ")}. Say ${this.cmd}bait and one. Anything in your creel works too: odd bait, odd catches.` };
    }
    // anything else out of their own creel, junk included: strange bait, strange catches
    const own = k ? null : this.find(nick, what);
    if (own) { this.#out(p, own); return this.oddBait(nick, `${/^(?:\d|some\b)/.test(own.name) ? "" : `${an(own.name)} `}${own.name}`); }
    if (!k) return { ok: false, quiet: true, message: `There's no bait called "${String(what).slice(0, 30)}". Try ${orList(Object.keys(BAITS))}.` };
    p.bait = { kind: k, left: this.baitUses };
    this.store.save();
    return { ok: true, message: `${nick} baits up with ${BAITS[k].say}, good for ${this.baitUses} casts.` };
  }
  // something that was never meant to be bait (the caller has already taken it off them): good for 2 casts
  oddBait(nick, name) {
    this.#p(nick).bait = { kind: name, left: 2, odd: true };
    this.store.save();
    return { ok: true, message: `${nick} baits the hook with ${name}, good for 2 casts. Odd bait, odd catches.` };
  }
  creel(nick) {
    const p = this.#s.players[low(cleanNick(nick))];
    if (!p?.creel?.length) return { ok: true, message: `${cleanNick(nick)}'s creel is empty.` };
    const nd = p.creel.filter((f) => f.dish).length, nf = p.creel.filter((f) => !f.junk && !f.dish).length, nj = p.creel.length - nf - nd;
    const count = [nf ? plural(nf, "fish", "fish") : "", nj ? plural(nj, "piece") + " of junk" : "", nd ? plural(nd, "dish", "dishes") : ""].filter(Boolean).join(", ");
    return { ok: true, message: `${p.nick}'s creel (${count}): ${this.inventory(p.nick)}.` };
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
    let w = low(String(what).replace(/^(?:a|an|the|my)\s+/i, "").replace(/[.!?]+$/, "").trim());
    if (/^(?:it|that|this|that one|this one|newest)$/.test(w)) w = "last";
    if (!w && p.creel?.length > 1) return { ok: false, quiet: true, message: `Give ${t} what? Say ${this.cmd}give ${t} and a fish, or "last" for the newest.` }; // (never their best one by surprise)
    // "last": the catch they just landed, exactly that one (not a bigger one of the same kind)
    if (w === "last") {
      const r = this.recent.get(low(from));
      const f = r && p.creel.find((x) => x.name === r.name && x.lbs === r.lbs && x.at === r.at);
      if (!f) return { ok: false, quiet: true, message: `Your last catch isn't in your creel any more. Say ${this.cmd}give, a nick and a fish.` };
      this.recent.delete(low(from)); // given away: it can't be released now
      return this.#hand(p, f, from, t);
    }
    const junkWord = /^(?:junk|trash|garbage|rubbish)$/.test(w), fishWord = /^(?:fish|catch)$/.test(w);
    const named = p.creel.filter((f) => low(f.name) === w), pool = named.length ? named : p.creel.filter((f) => fishWord ? !f.junk && !f.dish : !w || w === "biggest" || (junkWord && f.junk) || low(f.name).includes(w) || (!f.junk && w.includes(low(f.name).split(" ")[0])) ||
      (f.junk && low(f.name).split(/\s+/).some((x) => x.length >= 4 && w.includes(x))));
    if (!pool.length) return { ok: false, quiet: true, message: w ? `There's no ${w} in your creel. ${this.creel(from).message}` : "Your creel is empty." };
    const f = pool.reduce((a, b) => (b.lbs > a.lbs ? b : a));
    return this.#hand(p, f, from, t);
  }
  #hand(p, f, from, t) {
    if (f.junk || f.dish) {
      p.creel.splice(p.creel.indexOf(f), 1);
      const q = this.#p(t);
      q.creel.push({ ...f, from });
      if (q.creel.length > this.creelMax) q.creel.splice(q.creel.indexOf(q.creel.reduce((a, b) => (b.lbs < a.lbs ? b : a))), 1);
      p.junkGiven = (p.junkGiven ?? 0) + 1;
      this.store.save();
      return { ok: true, junk: true, message: f.dish ? `${from} hands ${t} a plate of ${f.name}. Dinner's served.` : `${from} hands ${t} ${an(f.name)} ${f.name}. How thoughtful.` };
    }
    p.creel.splice(p.creel.indexOf(f), 1);
    const q = this.#p(t);
    q.creel.push({ ...f, from });
    if (q.creel.length > this.creelMax) q.creel.splice(q.creel.indexOf(q.creel.reduce((a, b) => (b.lbs < a.lbs ? b : a))), 1);
    if (!f.from) p.given = (p.given ?? 0) + 1; // (passing on a gift isn't another gift)
    q.received = (q.received ?? 0) + 1;
    this.store.save();
    return { ok: true, message: `${from} gives ${t} ${an(f.name)} ${f.name}, ${weight(f.lbs)}.` };
  }
  // ---- what's in the creel: find, eat, cook, throw ----
  // the creel item someone means ("boot", "the sockeye", "junk", "biggest"), or null
  // (eat, cook and throw take the newest match, so "cook salmon" doesn't cook someone's record king;
  // "biggest" or "smallest" picks by weight)
  find(nick, what, pick = "newest") {
    const p = this.#s.players[low(cleanNick(nick))];
    if (!p?.creel?.length) return null;
    let w = low(String(what ?? "").replace(/^(?:a|an|the|my|that|this|some)\s+/i, "").replace(/^plate of\s+/i, "").replace(/[.!?]+$/, "").trim());
    if (/^(?:it|that|this|that one|this one)$/.test(w)) w = "newest";
    if (!w) return null;
    const junkWord = /^(?:junk|trash|garbage|rubbish)$/.test(w), fishWord = /^(?:fish|catch)$/.test(w);
    const by = w === "biggest" ? "biggest" : w === "smallest" ? "smallest" : pick;
    const named = p.creel.filter((f) => low(f.name) === w); // its whole name beats a word in common ("sole mate", "sole singer")
    const pool = named.length ? named : p.creel.filter((f) => fishWord ? !f.junk && !f.dish : w === "biggest" || w === "smallest" || w === "last" || w === "newest" || (junkWord && f.junk) || low(f.name).includes(w) ||
      (!f.junk && !f.dish && w.includes(low(f.name).split(" ")[0])) || low(f.name).split(/\s+/).some((x) => x.length >= 4 && w.split(/\s+/).includes(x)));
    if (!pool.length) return null;
    if (by === "biggest") return pool.reduce((a, b) => (b.lbs > a.lbs ? b : a));
    if (by === "smallest") return pool.reduce((a, b) => (b.lbs < a.lbs ? b : a));
    return pool.reduce((a, b) => ((b.at ?? 0) >= (a.at ?? 0) ? b : a));
  }
  // a full creel loses its smallest, but never what just went in
  #trim(p) {
    if (p.creel.length > this.creelMax) p.creel.splice(p.creel.indexOf(p.creel.slice(0, -1).reduce((a, b) => (b.lbs < a.lbs ? b : a))), 1);
  }
  #out(p, f) {
    p.creel.splice(p.creel.indexOf(f), 1);
    if (!f.junk && !f.dish && !f.from && !f.blast && f.name !== "seagull") p.total = Math.max(0, r1(p.total - f.lbs)); // (a gift was never in their total)
    const r = this.recent.get(low(p.nick));
    if (r && r.name === f.name && r.lbs === f.lbs && r.at === f.at) this.recent.delete(low(p.nick));
  }
  // one exact thing from find() changing hands: out of a creel (their totals stay: they did catch it)
  take(nick, item) {
    const p = this.#s.players[low(cleanNick(nick))];
    const i = p?.creel?.findIndex((f) => f.name === item?.name && f.lbs === item.lbs && f.at === item.at) ?? -1;
    if (i < 0) return null;
    const [f] = p.creel.splice(i, 1);
    this.recent.delete(low(p.nick)); // (it can't be released from somebody else's creel)
    this.store.save();
    return f;
  }
  put(nick, item, from) {
    const p = this.#p(nick);
    p.creel.push({ ...item, from });
    if (p.creel.length > this.creelMax) { const rest = p.creel.slice(0, -1); p.creel.splice(p.creel.indexOf(rest.reduce((a, b) => (b.lbs < a.lbs ? b : a))), 1); }
    this.store.save();
  }
  // something gone for good (used up by another game): what it was, or null
  lose(nick, what) {
    const f = this.find(nick, what);
    if (!f) return null;
    this.#out(this.#p(nick), f);
    this.store.save();
    return f;
  }
  #catchOf(name) { return CATCHES.find((c) => c.name === name); }
  eat(nick, what) {
    const p = this.#p(nick);
    const f = this.find(nick, what || "last");
    if (!f) return { ok: false, quiet: true, message: what && !/^(?:it|that|this|them|one|last|newest)$/i.test(String(what).trim()) ? `There's no ${bare(what)} in your creel, ${nick}.` : `Your creel is empty, ${nick}.` };
    this.#out(p, f);
    const c = this.#catchOf(f.dish ? f.of : f.name);
    let message;
    if (f.dish) { p.meals = (p.meals ?? 0) + 1; message = oddOne(f.odd)?.eat?.(nick, f.name) ?? pickOne(MEAL, this.rand)(nick, f.name); }
    else if (f.junk) { p.junkEaten = (p.junkEaten ?? 0) + 1; message = c?.eat ? `${nick} eats the ${f.name}. ${c.eat}` : pickOne(GROSS, this.rand)(nick, f.name); }
    else { p.rawEaten = (p.rawEaten ?? 0) + 1; message = oddOne(f.lbs)?.eat?.(nick, f.name) ?? pickOne(RAW, this.rand)(nick, `${f.lbs} pound ${f.name}`); }
    this.store.save();
    return { ok: true, message, ate: f.name };
  }
  cook(nick, what) {
    const p = this.#p(nick);
    const f = this.find(nick, what || "fish");
    // (with nothing named: the newest fish, not a dish or junk)
    if (!f) return { ok: false, quiet: true, message: what && !/^(?:it|that|this|them|one|last|newest)$/i.test(String(what).trim()) ? `There's no ${bare(what)} in your creel, ${nick}.` : `You haven't got a fish to cook, ${nick}.` };
    if (f.dish) return { ok: false, quiet: true, message: `The ${f.name} is already cooked, ${nick}. Eat it!` };
    if (f.junk) return { ok: true, message: `${nick} tries to cook the ${f.name}. It doesn't get any more edible, just hotter.` };
    this.#out(p, f);
    if (this.rand() < 0.15) {
      p.burnt = (p.burnt ?? 0) + 1;
      const name = `charcoal lump that used to be ${an(f.name)} ${f.name}`;
      p.creel.push({ name, lbs: 0, junk: true, at: this.now() });
      this.store.save();
      return { ok: true, message: `${nick} cooks the ${f.name}, looks away for one second, and now it's ${an(name)} ${name}. It goes back in the creel, out of respect.` };
    }
    const c = this.#catchOf(f.name);
    const dish = c?.dish ?? (f.name === "seagull" ? pickOne(GULL_DISHES, this.rand) : pickOne(DISHES, this.rand).replace("{f}", f.name));
    p.cooked = (p.cooked ?? 0) + 1;
    p.creel.push({ name: dish, lbs: 0, dish: true, of: f.name, ...(oddOne(f.lbs) ? { odd: f.lbs } : {}), at: this.now() });
    this.store.save();
    return { ok: true, message: `${nick} cooks the ${f.lbs} pound ${f.name} into ${dish}. It's in the creel, still warm: eat it, or give it to somebody.` };
  }
  // throw a creel item: at someone here (it may land in their creel) or out into the water, measured in feet
  throwIt(nick, what, at = "", { present, botNick } = {}) {
    const p = this.#p(nick);
    const f = this.find(nick, what);
    if (!f) return { ok: false, quiet: true, message: `There's no ${bare(what) || "anything"} in your creel to throw, ${nick}.` };
    const t = cleanNick(at);
    if (t && low(t) === low(nick)) return { ok: false, quiet: true, message: `You can't throw it at yourself, ${nick}. Well. You can. But no.` };
    if (t && botNick && low(t) === low(botNick)) return { ok: false, quiet: true, message: "I'm not in range. Lucky me." };
    if (t && present && !present(t)) return { ok: false, quiet: true, message: `${t} hasn't said anything here lately.` };
    this.#out(p, f);
    const c = this.#catchOf(f.dish ? f.of : f.name);
    // a light thing flies further; a big fish barely leaves the dock
    const heavy = !f.junk && !f.dish ? Math.min(0.8, f.lbs / 120) : 0;
    const ft = Math.max(3, Math.round((15 + this.rand() * 75) * (1 - heavy) * (c?.throwBoost ?? 1)));
    p.thrown = (p.thrown ?? 0) + 1;
    const kind = f.dish ? "plate of food" : f.name;
    const rec = (this.#s.throws ??= {});
    const prev = rec[kind];
    const record = !prev || ft > prev.ft;
    if (record) rec[kind] = { nick, ft, at: this.now() };
    const recNote = !prev ? ` That sets the mark for throwing ${an(kind)} ${kind}.` : record ? ` A new channel record for throwing ${an(kind)} ${kind}, beating ${prev.nick}'s ${prev.ft} feet!` : "";
    const thing = f.dish ? `plate of ${f.name}` : f.name;
    let message;
    if (t && this.rand() < 0.55) {
      const q = this.#p(t);
      q.hitBy = (q.hitBy ?? 0) + 1;
      p.hits = (p.hits ?? 0) + 1;
      const keep = this.rand() < 0.5;
      if (keep) q.creel.push({ ...f, from: nick });
      if (q.creel.length > this.creelMax) q.creel.splice(q.creel.indexOf(q.creel.reduce((a, b) => (b.lbs < a.lbs ? b : a))), 1);
      message = `${nick} throws the ${thing} ${ft} feet and hits ${t} square in the ${pickOne(BODY, this.rand)}!${keep ? ` It drops into ${t}'s creel. Finders keepers.` : " It bounces off into the water."}${recNote}`;
    } else if (t) message = `${nick} throws the ${thing} at ${t}. It sails ${ft} feet, misses by a mile, and plops into the water.${recNote}`;
    else message = `${nick} hurls the ${thing} out over the water: ${ft} feet!${recNote}`;
    this.store.save();
    return { ok: true, message };
  }
  throwBoard() {
    const rec = Object.entries(this.#s.throws ?? {}).sort((a, b) => b[1].ft - a[1].ft).slice(0, 6);
    if (!rec.length) return { ok: true, message: "Nobody has thrown anything out of their creel yet." };
    return { ok: true, message: `Longest throws: ${rec.map(([k, r]) => `${an(k)} ${k}, ${r.ft} feet by ${r.nick}`).join("; ")}.` };
  }

  // ---- the seagull war ----
  get #war() {
    const w = (this.#s.gullWar ??= { gulls: 0, people: 0, bosses: 0, weapons: {}, by: {} });
    w.weapons ??= {}; w.by ??= {};
    return w;
  }
  // a gull beaten, by whom and with what
  #won(nick, weapon, boss = false) {
    const w = this.#war;
    w.people++;
    w.weapons[weapon] = (w.weapons[weapon] ?? 0) + 1;
    const b = (w.by[low(nick)] ??= { nick, shot: 0 });
    b.nick = nick;
    if (weapon !== "shoo") b.shot++;
    b[weapon] = (b[weapon] ?? 0) + 1;
    if (boss) { w.bosses++; b.bosses = (b.bosses ?? 0) + 1; const p = this.#p(nick); p.bossGulls = (p.bossGulls ?? 0) + 1; }
    this.store.save();
  }
  // the gull someone's after here: a seagull thief, or one eyeing the bait ({ t } or { g }), or null
  #gullTarget(chan) {
    const t = this.thieves.get(low(chan));
    if (t) return { t };
    this.#gullGone(chan);
    const g = this.gulls.get(low(chan));
    return g ? { g } : null;
  }
  #kept(nick, t, how) {
    this.thieves.delete(low(t.chan));
    if (low(nick) !== low(t.nick)) { const s = this.#p(nick); s.saves = (s.saves ?? 0) + 1; }
    return ` ${low(nick) === low(t.nick) ? `${nick} keeps` : `${t.nick} keeps`} the ${t.c.name}, ${weight(t.lbs)}!${this.#credit(t.nick, t.c, t.lbs, t.tag)}`;
  }
  // a hatchet at the gull: even odds, one throw each per gull
  hatchet(chan, nick) {
    const x = this.#gullTarget(chan);
    if (!x) return null;
    const { t, g } = x;
    if (t && t.thief.name !== "seagull") return { ok: true, message: `${nick} weighs the hatchet, looks at the ${t.thief.name}, and puts the hatchet down. Shoo it instead!` };
    const o = t ?? g;
    o.hatchetBy ??= new Set();
    if (o.hatchetBy.has(low(nick))) return { ok: true, message: `${nick}'s hatchet is still stuck in the dock. Try something else!` };
    o.hatchetBy.add(low(nick));
    const who = t?.boss ? `the ${BOSS_GULL}` : "the seagull";
    if (this.rand() >= 0.5) return { ok: true, missed: true, message: this.rand() < 0.35 ? `${nick} throws a hatchet at ${who}. It ducks, and the hatchet comes right back and trims ${nick}'s eyebrows.`
      : `${nick} throws a hatchet at ${who} and it sticks in the dock, wobbling. ${who[0].toUpperCase() + who.slice(1)} perches on the handle.` };
    this.#won(nick, "hatchet", t?.boss);
    if (g) { this.gulls.delete(low(chan)); return { ok: true, message: `THUNK! ${nick}'s hatchet pins the seagull to a piling by one tail feather. It leaves the feather, and its dignity.` }; }
    return { ok: true, message: `THUNK! ${nick}'s hatchet gives ${who} a brand new haircut, and it flees, bald and screaming.${this.#kept(nick, t, "hatchet")}` };
  }
  cannon(chan, nick) {
    const x = this.#gullTarget(chan);
    if (!x) return null;
    const { t, g } = x;
    if (t && t.thief.name === "bald eagle") return { ok: true, message: `${nick} wheels the cannon around at the bald eagle, and everyone in the channel tackles ${nick}. Shoo it instead!` };
    if (t && t.thief.name === "brown bear") return { ok: true, message: `${nick} fires grapeshot at the brown bear. It catches the cannonball in its mouth, chews, and swallows. Now it wants dessert. Shoo it!` };
    const o = t ?? g;
    o.cannonBy ??= new Set();
    if (o.cannonBy.has(low(nick))) return { ok: true, message: `${nick}'s cannon is still reloading. Try something else!` };
    o.cannonBy.add(low(nick));
    const who = t?.boss ? `the ${BOSS_GULL}` : "the seagull";
    if (this.rand() >= CANNON_HIT) return { ok: true, missed: true, message: `KABOOM! ${nick} fires grapeshot at ${who} and sinks a passing canoe instead. ${who[0].toUpperCase() + who.slice(1)} didn't even flinch.` };
    if (g) { this.gulls.delete(low(chan)); this.#won(nick, "cannon"); return { ok: true, message: `KABOOM! ${nick} loads the cannon with grapeshot and fires. Where the seagull was, there's now a small cloud of feathers. Overkill? Never.` }; }
    this.#won(nick, "cannon", t.boss);
    // grapeshot isn't gentle: now and then the catch goes too
    if (this.rand() < 0.25) {
      this.thieves.delete(low(chan));
      const p = this.#p(t.nick);
      p.stolen = (p.stolen ?? 0) + 1;
      this.store.save();
      return { ok: true, message: `KABOOM! ${nick} fires grapeshot and takes out ${who}. Also the ${t.c.name}. It's fish paste now. Victory?` };
    }
    return { ok: true, message: `KABOOM! ${nick} fires grapeshot and ${who} is gone in a burst of feathers.${this.#kept(nick, t, "cannon")}` };
  }
  seltzer(chan, nick) {
    const x = this.#gullTarget(chan);
    if (!x) return null;
    const { t, g } = x;
    if (t && t.thief.name !== "seagull") return { ok: true, message: `The ${t.thief.name} sniffs ${nick}'s Alka-Seltzer and ignores it. Shoo it!` };
    const o = t ?? g;
    o.seltzerBy ??= new Set();
    if (o.seltzerBy.has(low(nick))) return { ok: true, message: `${nick} is out of Alka-Seltzer.` };
    o.seltzerBy.add(low(nick));
    const who = t?.boss ? `the ${BOSS_GULL}` : "the seagull";
    if (this.rand() >= SELTZER_WORKS) return { ok: true, missed: true, message: `${nick} tosses ${who} an Alka-Seltzer. It sniffs it, and spits it back at ${nick}. Fizzing.` };
    if (g) { this.gulls.delete(low(chan)); this.#won(nick, "Alka-Seltzer"); return { ok: true, message: `${nick} tosses the seagull an Alka-Seltzer. It gulps it down, flaps off over the water, and goes pop. Plop, plop, fizz, fizz.` }; }
    this.#won(nick, "Alka-Seltzer", t.boss);
    return { ok: true, message: `${nick} tosses ${who} an Alka-Seltzer. It gulps it down, takes off, and explodes over the water. Plop, plop, fizz, fizz.${this.#kept(nick, t, "Alka-Seltzer")}` };
  }
  // give the gull something else from your creel, so it leaves the catch alone
  bribe(chan, nick, what = "") {
    const x = this.#gullTarget(chan);
    if (!x) return null;
    const { t, g } = x;
    if (t && t.thief.name !== "seagull") return { ok: true, message: `The ${t.thief.name} can't be bought. Shoo it!` };
    const p = this.#p(nick);
    const f = this.find(nick, what || "junk", "smallest") ?? (!what ? this.find(nick, "smallest", "smallest") : null);
    if (!f) return { ok: true, message: `${nick} pats their pockets: nothing in the creel to bribe it with${what ? ` called ${what}` : ""}.` };
    this.#out(p, f);
    const thing = f.dish ? `plate of ${f.name}` : f.name;
    if (g) { this.gulls.delete(low(chan)); this.#won(nick, "bribe"); return { ok: true, message: `${nick} tosses the seagull the ${thing}. It grabs it and flaps off, satisfied. For now.` }; }
    this.#won(nick, "bribe", t.boss);
    const who = t.boss ? `The ${BOSS_GULL}` : "The seagull";
    return { ok: true, message: `${nick} offers the ${thing}. ${who} considers it, takes it, and leaves.${this.#kept(nick, t, "bribe")}` };
  }
  // grab the gull with your bare hands: it goes in the creel, to cook (a seagull isn't a species)
  grab(chan, nick) {
    const x = this.#gullTarget(chan);
    if (!x) return null;
    const { t, g } = x;
    if (t && t.thief.name !== "seagull") return { ok: true, message: `${nick} lunges at the ${t.thief.name}. Bad idea. Very bad idea. Shoo it!` };
    const o = t ?? g;
    o.grabBy ??= new Set();
    if (o.grabBy.has(low(nick))) return { ok: true, message: `${nick} already tried. The gull is keeping its distance from ${nick} now.` };
    o.grabBy.add(low(nick));
    if (t?.boss || this.rand() >= 0.4) return { ok: true, missed: true, message: `${nick} dives for the ${t?.boss ? BOSS_GULL : "seagull"} and gets a face full of feathers and a peck on the nose. It's still there.` };
    const lbs = r1(1.5 + this.rand() * 2.5);
    const p = this.#p(nick);
    p.creel.push({ name: "seagull", lbs, at: this.now() });
    this.#trim(p);
    p.gullsGrabbed = (p.gullsGrabbed ?? 0) + 1;
    if (g) { this.gulls.delete(low(chan)); this.#won(nick, "bare hands"); return { ok: true, message: `${nick} snatches the seagull right out of the air! ${lbs} pounds of angry bird, into the creel. Cook it, if you dare.` }; }
    this.#won(nick, "bare hands");
    return { ok: true, message: `${nick} grabs the seagull mid-heist! ${lbs} pounds of angry bird, into the creel.${this.#kept(nick, t, "grab")}` };
  }
  warStatus() {
    const w = this.#war;
    if (!w.gulls && !w.people) return { ok: true, message: "The seagull war hasn't started yet. Give it time." };
    const lead = w.gulls > w.people ? "The seagulls are winning." : w.people > w.gulls ? "The channel is winning." : "It's a dead heat.";
    const weapons = Object.entries(w.weapons).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ");
    const top = Object.values(w.by).sort((a, b) => b.shot - a.shot).filter((b) => b.shot).slice(0, 3).map((b) => `${b.nick} ${b.shot}`).join(", ");
    return { ok: true, message: `The seagull war: gulls ${w.gulls}, channel ${w.people}. ${lead}${w.bosses ? ` The ${BOSS_GULL} has been beaten ${plural(w.bosses, "time")}.` : ""}` +
      `${w.bossWins ? ` It has won ${plural(w.bossWins, "time")}.` : ""}${weapons ? ` Weapons: ${weapons}.` : ""}${top ? ` Most gulls downed: ${top}.` : ""}` };
  }
  // for a player's inventory: what's in their creel, grouped
  inventory(nick) {
    const p = this.#s.players[low(cleanNick(nick))];
    if (!p?.creel?.length) return "";
    const groups = new Map();
    for (const f of p.creel) {
      const k = f.dish ? `plate of ${f.name}` : f.name;
      const g = groups.get(k) ?? { n: 0, lbs: 0, fish: !f.junk && !f.dish, from: f.from };
      g.n++; g.lbs = Math.max(g.lbs, f.lbs);
      if (g.from !== f.from) g.from = null; // "(from someone)" only when they all came from the same person
      groups.set(k, g);
    }
    const all = [...groups.entries()].sort((a, b) => b[1].lbs - a[1].lbs);
    const more = all.length > 12 ? `, and ${all.length - 12} more kinds` : "";
    const from = (g) => (g.from ? ` (from ${g.from})` : "");
    return all.slice(0, 12).map(([k, g]) => (g.fish ? (g.n > 1 ? `${g.n} ${k} (biggest ${g.lbs})` : `${k} ${g.lbs}`) : `${g.n > 1 ? `${g.n}× ` : ""}${k}`) + from(g)).join(", ") + more;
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
    return { ok: true, message: `${p.nick}: ${plural(p.fish, "fish", "fish")} from ${plural(p.casts, "cast")}, ${weight(p.total)} kept, ${plural(p.junk, "piece")} of junk` +
      `${p.best ? `, biggest a ${p.best.lbs} pound (${Math.round(p.best.lbs * 4.5359237) / 10} kg) ${p.best.name}` : ""}, ${have} of ${SPECIES.length} species${more.length ? `; ${more.join(", ")}` : ""}.` };
  }
  board() {
    const all = Object.values(this.#s.players);
    const ps = all.filter((p) => p.best);
    if (!ps.length) return { ok: true, message: "Nobody has caught a fish yet." };
    const big = [...ps].sort((a, b) => b.best.lbs - a.best.lbs).slice(0, 5).map((p, i) => `${i + 1}. ${p.nick}, ${p.best.lbs} pound (${Math.round(p.best.lbs * 4.5359237) / 10} kg) ${p.best.name}`).join("; ");
    const most = all.filter((p) => p.total > 0).sort((a, b) => b.total - a.total).slice(0, 3).map((p) => `${p.nick} ${weight(p.total)}`).join(", ");
    // (everything released: nobody has pounds to their name, so that part is left out)
    return { ok: true, message: `Biggest catches: ${big}.${most ? ` Most pounds caught: ${most}.` : ""}` };
  }
}
