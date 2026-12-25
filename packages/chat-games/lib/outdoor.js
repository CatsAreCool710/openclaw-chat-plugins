// Outdoor games for a chat channel: snowball fights, duck hunt and fishing. Plain sentences only
// (no ASCII art), so they read well with a screen reader. Everything is per channel; stats are per
// nick and kept in one JSON file.
import fs from "node:fs";
import path from "node:path";
import { Fishing } from "./fishing.js";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const cleanNick = (s) => String(s ?? "").replace(/[\u0000-\u001f]/g, "").trim().replace(/[.!?,:;]+$/, "").slice(0, 30);
const pickOne = (list, rand) => list[Math.floor(rand() * list.length)];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// Monday-based week key, so "this week" boards reset on Monday (in UTC)
export function weekKey(ms) {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
  return monday.toISOString().slice(0, 10);
}

class Store {
  constructor(file) {
    this.file = file;
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.snow ??= {};
    this.state.ducks ??= { chans: {}, players: {} };
    this.state.fish ??= { players: {}, records: {} };
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
}

// ---------------- snowball fights ----------------
const HIT = [
  "{t} takes it square in the chest",
  "{t} gets it right on the shoulder",
  "it bursts all over {t}'s hat",
  "{t} turns around just in time to catch it in the face",
  "it smacks {t} right in the back",
];
const CRIT = [
  "CRITICAL HIT! It goes straight down the back of {t}'s collar",
  "CRITICAL HIT! It explodes on {t}'s head and leaves a little snow hat",
  "CRITICAL HIT! {t} gets it right in the ear and hears nothing but crunch for a minute",
];
const MISS = [
  "it sails right over {t}'s head",
  "{t} ducks and it hits a passing moose instead",
  "it falls apart in mid-air. Too much powder, not enough pack",
  "{t} catches it one-handed and looks smug about it",
  "it goes wide and lands in a snowbank with a sad little thump",
  "the wind takes it. Northeast wind, terrible aim",
];

export class Snowballs {
  constructor(store, { rand = Math.random, now = () => Date.now(), hitChance = 0.65, critChance = 0.08, cooldownMs = 8000, backMs = 60_000, backCooldownMs = 3000 } = {}) {
    Object.assign(this, { store, rand, now, hitChance, critChance, cooldownMs, backMs, backCooldownMs });
    this.last = new Map();
    this.hitBy = new Map(); // nick -> { from, at }: who hit them last, so they can throw it back
  }
  #p(nick) {
    const s = this.store.state.snow;
    const k = low(nick);
    s[k] ??= { nick, thrown: 0, hits: 0, crits: 0, taken: 0, week: "", wHits: 0 };
    s[k].nick = nick;
    return s[k];
  }
  // thing: something other than a snowball ("rocky rocks", from a /me); yellow: you know what it is.
  // back: returning fire at whoever just hit you (better odds, no cooldown).
  // curdled: a snowball with something nasty packed in (better odds of a crit); an add-on can pass
  // { what: "a snowball packed with ..." } to say what
  throw({ from, target, botNick, thing = "", yellow = false, back = false, curdled = false }) {
    let t = cleanNick(target);
    const now = this.now();
    const wait = this.cooldownMs - (now - (this.last.get(low(from)) ?? -Infinity));
    // throwing it back is quicker than packing a new one, but not instant (no ping-pong spam)
    const waitBack = this.backCooldownMs - (now - (this.last.get(low(from)) ?? -Infinity));
    if (back && waitBack > 0) return { ok: false, quiet: true, message: `${from}, you're still scooping it up. Give it ${Math.ceil(waitBack / 1000)} second${Math.ceil(waitBack / 1000) === 1 ? "" : "s"}.` };
    if (wait > 0 && !back) return { ok: false, quiet: true, message: `${from}, you're still packing your next one. Give it ${Math.ceil(wait / 1000)} second${Math.ceil(wait / 1000) === 1 ? "" : "s"}.` };
    if (!t) return { ok: false, quiet: true, message: `Throw it at whom? Say \`snowball and a nick.` };
    this.last.set(low(from), now);
    const sour = curdled && !thing && !yellow;
    const what = thing ? String(thing).replace(/[\u0000-\u001f]/g, "").trim().slice(0, 40) : yellow ? "a yellow snowball" : sour ? (curdled?.what ?? "a snowball packed with something curdled") : "a snowball";
    const me = this.#p(from);
    if (thing) me.things = (me.things ?? 0) + 1; else me.thrown++;
    if (low(t) === low(from) || /^(me|myself)$/i.test(t)) {
      this.store.save();
      return { ok: true, message: `${from} throws ${what} straight up and it lands right back on their own head. Bold strategy.` };
    }
    if (botNick && low(t) === low(botNick)) {
      me.taken++;
      this.store.save();
      return { ok: true, atBot: true, message: `${from} throws ${what} at ${botNick}, who catches it and sends it straight back. ${from} gets hit${yellow ? ", and it's still yellow" : ""}.` };
    }
    const r = this.rand();
    const wk = weekKey(now);
    if (me.week !== wk) { me.week = wk; me.wHits = 0; }
    const hitChance = back ? Math.max(this.hitChance, 0.85) : this.hitChance;
    const lead = back ? `${from} throws it right back at ${t}` : `${from} throws ${what} at ${t}`;
    let message, hit = false;
    if (r < (sour ? Math.max(this.critChance, 0.3) : this.critChance) || (r < hitChance && yellow)) {
      hit = true;
      if (thing) me.thingHits = (me.thingHits ?? 0) + 1; else { me.hits++; me.crits++; me.wHits++; }
      this.#p(t).taken++;
      if (yellow) { me.yellow = (me.yellow ?? 0) + 1; this.#p(t).yellowed = (this.#p(t).yellowed ?? 0) + 1; }
      message = yellow ? `${lead}. CRITICAL HIT! It's yellow, it's warm-ish, and it's all over ${t}. Nobody's touching ${t} for a while.`
        : thing ? `${lead}. CRITICAL HIT! Right on target, and ${t} will be feeling that one.` : `${lead}. ${pickOne(CRIT, this.rand).replaceAll("{t}", t)}.`;
    } else if (r < hitChance) {
      hit = true;
      if (thing) me.thingHits = (me.thingHits ?? 0) + 1; else { me.hits++; me.wHits++; }
      this.#p(t).taken++;
      message = thing ? `${lead}, and it bonks ${t} right on the head.` : `${lead}, and ${pickOne(HIT, this.rand).replaceAll("{t}", t)}.`;
    } else {
      message = thing ? `${lead}, but ${t} ducks and it sails off into a snowbank.` : `${lead}, but ${pickOne(MISS, this.rand).replaceAll("{t}", t)}.`;
    }
    // whoever just got hit can throw it back for a few seconds
    if (hit && !thing) this.hitBy.set(low(t), { from, at: now }); else if (back) this.hitBy.delete(low(from));
    if (back) { me.returns = (me.returns ?? 0) + 1; this.hitBy.delete(low(from)); }
    this.store.save();
    const tally = thing ? `${from} has hit ${plural(me.thingHits ?? 0, "target")} with things that aren't snowballs.` : `${from} has ${plural(me.hits, "hit")} from ${plural(me.thrown, "throw")}.`;
    if (sour && hit) message += ` It's curdled, and ${t} can smell it.`;
    return { ok: true, hit, curdled: sour, message: `${message} ${tally}${hit && !thing ? ` ${t}, you can throw it back!` : ""}` };
  }
  // throw it back at whoever just hit you (within backMs)
  canThrowBack(nick) { const h = this.hitBy.get(low(nick)); return Boolean(h && this.now() - h.at < this.backMs); }
  throwBack({ from, botNick, yellow = false, curdled = false }) {
    const h = this.hitBy.get(low(from));
    if (!h || this.now() - h.at >= this.backMs) return { ok: false, quiet: true, message: `Nobody's hit you lately, ${from}. Throw one with \`snowball and a nick.` };
    return this.throw({ from, target: h.from, botNick, yellow, back: true, curdled });
  }
  stats(nick) {
    const s = this.store.state.snow;
    if (nick) {
      const p = s[low(cleanNick(nick))];
      if (!p) return { ok: true, message: `${cleanNick(nick)} hasn't thrown a snowball yet.` };
      if (!p.thrown) return { ok: true, message: `${p.nick} hasn't thrown a snowball yet, but has been hit ${plural(p.taken, "time")}.` };
      const acc = p.thrown ? Math.round((p.hits / p.thrown) * 100) : 0;
      return { ok: true, message: `${p.nick}: ${plural(p.hits, "hit")} from ${plural(p.thrown, "throw")} (${acc} percent), ${plural(p.crits, "critical hit")}, hit ${plural(p.taken, "time")}.` };
    }
    const wk = weekKey(this.now());
    const week = Object.values(s).filter((p) => p.week === wk && p.wHits > 0).sort((a, b) => b.wHits - a.wHits).slice(0, 5);
    const all = Object.values(s).filter((p) => p.hits > 0).sort((a, b) => b.hits - a.hits).slice(0, 5);
    if (!all.length) return { ok: true, message: "Nobody has landed a snowball yet." };
    const list = (xs, f) => xs.map((p, i) => `${i + 1}. ${p.nick} ${f(p)}`).join(", ");
    return { ok: true, message: `Snowball hits this week: ${week.length ? list(week, (p) => p.wHits) : "none yet"}. All time: ${list(all, (p) => p.hits)}.` };
  }
}

// ---------------- duck hunt ----------------
const DUCK_IN = [
  "A duck waddles into the channel. Quack!",
  "A duck flies in and lands right in the middle of the channel. Quack quack!",
  "A small, suspicious duck wanders in, looking for bread. Quack?",
  "A mallard drops out of the snowy sky and shakes itself off. QUACK!",
  "A duck skids in across the ice, looking very pleased with itself. Quack!",
  "Somebody left the door open, and now there's a duck in here. Quack.",
];
const DUCK_OUT = [
  "The duck got bored and flew away.",
  "The duck waddled off to find someone with bread.",
  "Nobody did anything, so the duck left. Quack.",
];
// The classic duck-hunt art, only sent (as a private notice) to people who ask for it with `duckart on;
// the channel itself gets plain words plus a duck emoji, which screen readers say as "duck".
const ART_IN = ["・゜゜・。。・゜゜\\_o< QUACK!", "・゜゜・。。・゜゜\\_O< QUAAACK!", "・゜゜・。。・゜゜\\_ö< quack?", "・゜゜・。。・゜゜\\_o< 🦆"];
const ART_OUT = ["\\_o> ·°'`'°-.,¸¸.·°'` flap flap", "\\_o> ~~ waddles off ~~"];
const ART_SHOT = "💥 \\_X< *BANG*";
const ART_FRIEND = "🍞 \\_o< ♥";
export const ARRIVE_TAIL = "`bang to shoot it, `befriend to make friends.";
const SHOT = ["shot the duck", "bagged the duck", "got the duck"];
const MISSED = [
  "missed! The duck is still here, and now it's laughing.",
  "missed by a mile. The duck didn't even flinch.",
  "missed and hit a snowbank. The duck quacks rudely.",
];
const FRIEND = ["made friends with the duck", "won the duck over with some bread", "earned the duck's trust"];
const SNUB = [
  "tries to make friends, but the duck doesn't trust them yet.",
  "offers some bread, but the duck just stares.",
  "reaches out, and the duck nips their finger. Not yet.",
];

// Reindeer: from December 1 to New Year's Day some of the ducks are reindeer (config ducks.reindeer
// false to leave them out). Some are elfed up (on the eggnog: they wobble, so they're harder to hit
// and easier to befriend), and now and then one has a glowing nose, worth slots credits.
const DEER_CHANCE = 0.45, GLOW_CHANCE = 0.12, ELFED_CHANCE = 0.3, GLOW_CREDITS = 25, DEER_CREDITS = 5;
const DEER_IN = [
  "A reindeer trots into the channel, harness jingling and no sleigh in sight.",
  "A reindeer skids across the roof, misses the chimney and lands in here.",
  "A reindeer wanders in, looking for carrots and a bathroom.",
];
const DEER_ELFED = [
  "A reindeer staggers in, smelling of eggnog. It's completely elfed up and it can't fly straight.",
  "An elfed-up reindeer weaves through the door sideways, hiccuping bells.",
];
const DEER_GLOW = ["A reindeer with a glowing red nose drops out of the sky and lights up the whole channel. That's the famous one!"];
const DEER_OUT = ["The reindeer heard sleigh bells and flew off.", "The reindeer ate somebody's wreath and left.", "The reindeer went back to the North Pole to complain about this place."];
const DEER_SHOT = ["shot the reindeer, which keels over dramatically, winks and trots off to file a complaint", "bagged the reindeer"];
const DEER_MISS = ["missed! The reindeer jingles at them, slowly, on purpose.", "missed and took out a string of lights. The reindeer is still here."];
const DEER_FRIEND = ["made friends with the reindeer", "won the reindeer over with a carrot"];
const DEER_SNUB = ["offers a carrot, but the reindeer wants a union contract first.", "reaches out, and the reindeer sneezes on them. Not yet."];
// Other wild things, from add-ons: pushed here, and brought in by the `guest` hook (chan -> one of
// these, or null for the usual duck). { key, name, emoji, what?, hit, friend: chances, credits,
//   in: [lines], out: [lines], shot, miss, befriend, snub: [lines after the nick], hint?, gentle, likes?: /its favorite food/ }
// gentle: nobody gets to shoot it (every shot misses, on purpose).
export const VISITORS = [];
const LIKES = { duck: /bread|crumb|crust|toast|seed|corn|peas?\b|oat|lettuce|worm|cracker|quacker/i, reindeer: /carrot|lichen|moss|cookie|mushroom|eggnog|apple|cand(?:y|ies)|hay\b|sugar/i };
const GRUB_HELPS = "Feeding it something might help.";
// food that was never going to go well, and what comes of it: [how often, what happens, lines (IT: the visitor, ME: who fed it)]
const BAD_FOOD = [
  ["boom", /dynamite|\btnt\b|bombs?\b|grenade|fire\s?(?:cracker|work)|gun\s?powder|explosive|\bc-?4\b|nitro|landmine|missile|rocket|gasoline|petrol|propane/i],
  ["toxic", /poison|arsenic|cyanide|bleach|antifreeze|toxic|venom|ricin|drain cleaner|pesticide|uranium|plutonium|radioactive|nuclear|hemlock|nightshade|toadstool|\bacid\b/i],
  ["hot", /hot sauce|ghost pepper|reaper|habanero|jalape|chil[il]i? pepper|tabasco|wasabi|sriracha|\blava\b|\bcoals?\b/i],
  ["nasty", /soap|shampoo|detergent|tide pod|\brocks?\b|gravel|bricks?\b|boots?\b|\bsocks?\b|\btires?\b|plastic|batter(?:y|ies)|\bglue\b|toothpaste|cement|concrete|\bnails?\b|\bsand\b|glass|alka|seltzer|laxative|diaper|dog\s?food\s?lid|\bspam\b|\bpoop\b|\bshit\b/i],
];
const BAD_ENDS = {
  boom: ["boom", "boom", "boom", "boom", "boom", "angry", "angry", "burp", "burp", "love"],
  toxic: ["sick", "sick", "faint", "faint", "angry", "angry", "glow", "leave", "boom", "love"],
  hot: ["fire", "fire", "fire", "leave", "leave", "angry", "sick", "boom", "love", "love"],
  nasty: ["spit", "spit", "angry", "angry", "sick", "bubbles", "bubbles", "leave", "boom", "love"],
};
const BAD_LINES = {
  boom: ["IT hiccups, swells up like a balloon and explodes in a cartoon puff of smoke.", "There's a rumble, a very long pause, and IT explodes. Only a pair of smoking footprints is left.", "IT goes off like a firework, spells out a rude word in the sky and is gone."],
  angry: ["IT turns bright red, steam comes out of its ears, and it's furious with ME now.", "IT works out what that was, chases ME twice around the channel and bites ME on the backside.", "IT flips the table. It's furious, and it's writing ME's name on a list."],
  burp: ["IT swallows it whole. There's a muffled boom, and it burps one perfect smoke ring.", "It goes off inside IT, whose eyes spin like slot machines. It's fine, and it looks at ME differently."],
  sick: ["IT turns green and throws up all over ME's shoes.", "IT makes a noise like a blocked drain, and ME wears the result."],
  faint: ["IT clutches its chest, gives a long farewell speech and drops dead. Then it opens one eye to see if ME is crying.", "IT keels over with its tongue out, and gets up again when nobody claps."],
  glow: ["IT starts to glow green and hum. It's never felt better, and that worries everyone.", "IT grows an extra eye, blinks all of them at ME and carries on."],
  fire: ["IT breathes a jet of fire and singes ME's eyebrows clean off. It's furious.", "IT's tongue catches fire, and it puts it out on ME's shirt. It's furious."],
  spit: ["IT spits it back at high speed, right between ME's eyes.", "IT chews for ages, hands it back to ME and asks for the manager."],
  bubbles: ["IT burps bubbles every time it breathes, and is quite taken with them.", "IT rattles when it walks now, and seems proud of it."],
  leave: ["IT gives ME a look of pure betrayal, packs a tiny suitcase and leaves.", "IT runs off to find some water and doesn't come back."],
  love: ["IT was supposed to hate it. It licks the plate."],
};
// is this the visitor they mean? "it", "the reindeer", "that damn bin chicken", "chicken"
export function namesIt(raw, name) {
  const w = low(raw).replace(/^(?:at|to|with|for|on)\s+/, "").replace(/^(?:the|that|this|a|an|my|our)\s+/, "").replace(/[\s.!?,]+$/, "").trim(), n = low(name);
  return Boolean(w) && (/^(?:it|him|her|them)$/.test(w) || w === n || w === n.split(/\s+/).at(-1) || w === `undead ${n}` || w.endsWith(` ${n}`) && w.split(/\s+/).length <= n.split(/\s+/).length + 2);
}
// "the reindeer a carrot", "carrot to the reindeer", "it a carrot", "carrot": { food, named: whether they said who it's for }
export function feedParse(raw, name) {
  let t = String(raw ?? "").replace(/[\u0000-\u001f`]/g, " ").replace(/\s+/g, " ").trim().replace(/[.!?,;:]+$/, ""), named = false, m;
  if ((m = /^(.*?)\s*\bto\s+(.+)$/i.exec(t)) && namesIt(m[2], name)) { t = m[1]; named = !/^(?:it|him|her|them)$/i.test(m[2]); }
  else {
    const ws = t.split(" ");
    for (let i = Math.min(ws.length, 5); i > 0; i--) if (namesIt(ws.slice(0, i).join(" "), name)) { named = !/^(?:it|him|her|them)$/i.test(ws[0]); t = ws.slice(i).join(" "); break; }
  }
  return { food: t.replace(/^(?:with\s+)?(?:(?:some|a|an|the|more|my)\s+)?/i, "").trim().slice(0, 40), named };
}
const guestOf = (d) => (d?.guest ? VISITORS.find((v) => v.key === d.guest) ?? null : null);
const isYule = (ms) => { const d = new Date(ms); return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() === 1); };
// the hatchet: harder to land than a shot and worth more; a miss sticks in the dock or comes back
const HATCHET_CREDITS = 10;

export class Ducks {
  constructor(store, { rand = Math.random, now = () => Date.now(), minMinutes = 20, maxMinutes = 90, stayMinutes = 8, activeMinutes = 30, hitChance = 0.75, friendChance = 0.7, reloadMs = 7000, reindeer = false, hatchetChance = 0.45, guest = null } = {}) {
    Object.assign(this, { store, rand, now, minMinutes, maxMinutes, stayMinutes, activeMinutes, hitChance, friendChance, reloadMs, reindeer, hatchetChance, guest });
    this.reload = new Map(); // nick -> time they may try again
    this.activity = new Map(); // chan -> last time someone spoke
  }
  #c(chan) { const c = this.store.state.ducks.chans; c[low(chan)] ??= { chan, on: false, nextAt: 0, duck: null }; return c[low(chan)]; }
  #p(nick) { const p = this.store.state.ducks.players; p[low(nick)] ??= { nick, shot: 0, friends: 0, misses: 0, best: null }; p[low(nick)].nick = nick; return p[low(nick)]; }
  #schedule(c) {
    const mins = this.minMinutes + this.rand() * Math.max(0, this.maxMinutes - this.minMinutes);
    c.nextAt = this.now() + mins * 60_000;
  }
  // a new arrival: a duck, or in December maybe a reindeer. Returns its announcement.
  #arrive(c) {
    c.duck = { at: null, spotted: this.now() };
    let g = null; try { g = this.guest?.(c.chan) ?? null; } catch { /* the add-on's: a duck, then */ }
    if (g && VISITORS.includes(g)) { c.duck.guest = g.key; return { chan: c.chan, kind: "arrive", visitor: this.visitor(c.chan), text: `${g.emoji} ${pickOne(g.in, this.rand)} ${ARRIVE_TAIL}` }; }
    if (this.reindeer && isYule(this.now()) && this.rand() < DEER_CHANCE) {
      const r = this.rand();
      Object.assign(c.duck, { kind: "reindeer", ...(r < GLOW_CHANCE ? { glow: true } : r < GLOW_CHANCE + ELFED_CHANCE ? { elfed: true } : {}) });
      const line = pickOne(c.duck.glow ? DEER_GLOW : c.duck.elfed ? DEER_ELFED : DEER_IN, this.rand);
      return { chan: c.chan, kind: "arrive", visitor: this.visitor(c.chan), text: `🦌 ${line} ${ARRIVE_TAIL}` };
    }
    return { chan: c.chan, kind: "arrive", text: `🦆 ${pickOne(DUCK_IN, this.rand)} ${ARRIVE_TAIL}`, art: pickOne(ART_IN, this.rand) };
  }
  // what's here, in words: { name: "duck" | "reindeer", what: "a reindeer with a glowing red nose" }, or null
  visitor(chan) {
    const d = this.store.state.ducks.chans[low(chan)]?.duck;
    if (!d) return null;
    const g = guestOf(d);
    if (d.undead) { const name = g?.name ?? d.kind ?? "duck"; return { name, ...(g ? { emoji: g.emoji } : {}), what: `an undead ${name}${d.headless ? " with no head" : " with a pumpkin for a head"}` }; }
    if (g) return { name: g.name, what: g.what ?? `${/^[aeiou]/i.test(g.name) ? "an" : "a"} ${g.name}`, emoji: g.emoji, how: g.how ?? "" };
    if (d.kind !== "reindeer") return { name: "duck", what: "a duck" };
    return { name: "reindeer", emoji: "🦌", how: "It's a reindeer this time, not a duck: it's December.", what: d.glow ? "a reindeer with a glowing red nose (the famous one, worth extra)" : d.elfed ? "an elfed-up reindeer (far too much eggnog: it wobbles)" : "a reindeer" };
  }
  heard(chan) { this.activity.set(low(chan), this.now()); }
  // Opt in or out of the duck art (sent privately as a notice). want: "on", "off" or "" for status.
  duckArt(nick, want) {
    const fans = (this.store.state.ducks.artFans ??= {});
    const k = low(nick);
    if (want === "on") { fans[k] = nick; this.store.save(); return `${nick}: you'll get the duck art privately whenever a duck comes or goes. \`duckart off stops it.`; }
    if (want === "off") { delete fans[k]; this.store.save(); return `${nick}: no more duck art for you.`; }
    return fans[k] ? `${nick}: you get the duck art. \`duckart off stops it.` : `${nick}: you don't get the duck art. \`duckart on sends it to you privately.`;
  }
  // The fans' nicks (as last set), for sending them the art.
  artFans() { return Object.values(this.store.state.ducks.artFans ?? {}); }
  isOn(chan) { return Boolean(this.store.state.ducks.chans[low(chan)]?.on); }
  hasDuck(chan) { return Boolean(this.store.state.ducks.chans[low(chan)]?.duck); }
  toggle(chan, want, by) {
    const c = this.#c(chan);
    if (!want) {
      const here = c.duck ? `, and there's a ${this.visitor(chan)?.name ?? "duck"} here right now` : "";
      const status = c.on ? `Ducks are on in ${chan}${here}.` : `Ducks are off in ${chan}.`;
      return { ok: true, message: `${status} \`ducks on or \`ducks off to switch.` };
    }
    if (want === "on") {
      if (c.on) return { ok: true, message: `Ducks are already on in ${chan}.` };
      c.on = true; this.#schedule(c); this.store.save();
      return { ok: true, message: `Ducks are on in ${chan}${by ? `, thanks to ${by}` : ""}. Every so often one will show up: \`bang to shoot it, \`befriend to make friends.` };
    }
    if (!c.on && !c.duck) return { ok: true, message: `Ducks are already off in ${chan}.` };
    c.on = false; c.duck = null; this.store.save();
    return { ok: true, message: `Ducks are off in ${chan}. No more ducks until someone says \`ducks on.` };
  }
  // Called every few seconds: returns [{ chan, kind, text, art }] to announce: kind "arrive" (a duck
  // is spotted, but can't be shot or befriended until announced(chan) says the news is out) or
  // "leave". text is the plain fallback for when the bot can't say it in its own words.
  // busy(chan): another game is going on there; a duck that's due waits a few minutes
  tick({ busy } = {}) {
    const out = [];
    const now = this.now();
    for (const c of Object.values(this.store.state.ducks.chans)) {
      // never announced (the bot was down or busy): it slips away without a word
      if (c.duck && c.duck.at == null && now - (c.duck.spotted ?? 0) > this.stayMinutes * 60_000) {
        c.duck = null; this.#schedule(c); this.store.save();
        continue;
      }
      if (c.duck && c.duck.at != null && now - c.duck.at > this.stayMinutes * 60_000) {
        const g = guestOf(c.duck), deer = g || c.duck.kind === "reindeer" ? this.visitor(c.chan) : null;
        c.duck = null; this.#schedule(c);
        if (deer) { out.push({ chan: c.chan, kind: "leave", visitor: deer, text: pickOne(g ? g.out : DEER_OUT, this.rand) }); continue; }
        out.push({ chan: c.chan, kind: "leave", text: pickOne(DUCK_OUT, this.rand), art: pickOne(ART_OUT, this.rand) });
        continue;
      }
      if (!c.on || c.duck || now < c.nextAt) continue;
      // only while people are around: otherwise try again a little later
      if (now - (this.activity.get(low(c.chan)) ?? 0) > this.activeMinutes * 60_000) { c.nextAt = now + 5 * 60_000; continue; }
      if (busy?.(c.chan)) { c.nextAt = now + 3 * 60_000; continue; }
      out.push(this.#arrive(c));
    }
    if (out.length) this.store.save();
    return out;
  }
  // Release a duck right now (owners testing). Like tick's "arrive": live once announced.
  release(chan) {
    const c = this.#c(chan);
    if (c.duck) return { ok: false, message: "There's already a duck here." };
    const a = this.#arrive(c);
    this.store.save();
    return { ok: true, ...a, message: a.text };
  }
  // a hidden extra for add-ons: whatever was shot here in the last half hour (a duck, a reindeer, a
  // bear) gets back up, undead (once each)
  raise(chan) {
    const c = this.store.state.ducks.chans[low(chan)], now = this.now();
    if (!c?.on) return { ok: false, why: "off" };
    if (c.duck) return { ok: false, why: "here" };
    if (!c.fell || now - c.fell.at > 30 * 60_000) return { ok: false, why: "none" };
    const { nick: shotBy, at: _at, blown, ...was } = c.fell;
    delete c.fell;
    c.duck = { ...was, at: now, spotted: now, undead: true };
    this.store.save();
    const g = guestOf(c.duck);
    return { ok: true, shotBy, blown: Boolean(blown), name: this.visitor(chan).name, emoji: g?.emoji ?? (was.kind === "reindeer" ? "🦌" : "🦆") };
  }
  // for add-ons: one of the VISITORS, called in by name and here at once (the caller announces it)
  summon(chan, key) {
    const c = this.store.state.ducks.chans[low(chan)], now = this.now();
    if (!c?.on) return { ok: false, why: "off" };
    if (c.duck) return { ok: false, why: "here" };
    if (!VISITORS.some((v) => v.key === key)) return { ok: false, why: "none" };
    c.duck = { at: now, spotted: now, guest: key };
    this.store.save();
    return { ok: true };
  }
  // and hands off whatever's here, for a while: it can be befriended, not shot. False when nothing's here
  truce(chan, ms) {
    const c = this.store.state.ducks.chans[low(chan)];
    if (!c?.duck || c.duck.at == null) return false;
    c.duck.truce = this.now() + ms;
    this.store.save();
    return true;
  }
  // A spotted duck waiting for its announcement?
  here(chan) { return Boolean(this.store.state.ducks.chans[low(chan)]?.duck); }
  friendsOf(nick) { return this.store.state.ducks.players[low(nick)]?.friends ?? 0; }
  isWaiting(chan) { const d = this.store.state.ducks.chans[low(chan)]?.duck; return Boolean(d && d.at == null); }
  // The announcement is out on IRC: the clock starts now, and people can shoot or befriend it.
  announced(chan) {
    const d = this.store.state.ducks.chans[low(chan)]?.duck;
    if (!d || d.at != null) return false;
    d.at = this.now();
    this.store.save();
    return true;
  }
  #act(chan, nick, kind, left = Infinity) {
    const c = this.store.state.ducks.chans[low(chan)];
    const now = this.now();
    if (!c?.duck || c.duck.at == null) return { ok: false, quiet: true, message: kind === "hatchet" ? `There's nothing to throw a hatchet at, ${nick}. Put it down.` : kind === "bang" ? `There's no duck, ${nick}. You fired at an empty sky.` : `There's no duck to befriend right now, ${nick}.` };
    const wait = (this.reload.get(low(nick)) ?? 0) - now;
    if (wait > 0) return { ok: false, quiet: true, message: `${nick}, ${kind === "bang" ? "you're still reloading" : kind === "hatchet" ? "you're still fetching the hatchet" : `the ${this.visitor(chan)?.name ?? "duck"} needs a moment`}. Try again in ${Math.ceil(wait / 1000)} second${Math.ceil(wait / 1000) === 1 ? "" : "s"}.` };
    if (kind !== "befriend" && now < (c.duck.truce ?? 0)) return { ok: false, quiet: true, message: `Hands off the ${this.visitor(chan)?.name ?? "duck"}, ${nick}. It's protected for another ${plural(Math.ceil((c.duck.truce - now) / 1000), "second")}, and it knows.` };
    const p = this.#p(nick);
    const secs = Math.max(0.1, (now - c.duck.at) / 1000);
    if (kind === "hatchet") return this.#hatchet(c, p, nick, secs, left);
    const other = guestOf(c.duck)?.name ?? c.duck.kind; // (a duck's own turn at this is further down)
    if (other && kind === "bang" && c.duck.undead && !c.duck.headless) {
      const hit = this.rand() < this.hitChance;
      if (hit) c.duck.headless = true; else { p.misses++; this.reload.set(low(nick), now + this.reloadMs); }
      this.store.save();
      const facts = hit ? `${nick} shoots the pumpkin clean off the undead ${other}. It doesn't seem to need it: the ${other} is still here.` : `${nick} missed, and the undead ${other} is still here.`;
      return { ok: true, message: facts, facts, hint: "Tell it like a cheap horror movie, pumpkin everywhere, nothing gory." };
    }
    if (guestOf(c.duck)) return this.#guest(c, p, nick, kind, secs, left);
    if (c.duck.kind === "reindeer") return this.#deer(c, p, nick, kind, secs, left);
    const good = this.rand() < (kind === "bang" ? this.hitChance : this.friendChance + this.#trust(c, nick));
    if (!good) {
      p.misses++;
      this.reload.set(low(nick), now + this.reloadMs);
      this.store.save();
      return { ok: true, message: `${nick} ${pickOne(kind === "bang" ? MISSED : SNUB, this.rand)}`,
        facts: kind === "bang" ? `${nick} missed, and the duck is still here.` : `The duck won't trust ${nick} yet, and it's still here.${this.#trust(c, nick) ? "" : ` ${GRUB_HELPS}`}`,
        hint: kind === "bang" ? `${nick} shot at the duck and missed. Describe the miss your own way.` : `${nick} tried to make friends with the duck, and it snubbed them. Describe how, your own way.` };
    }
    // the undead kind takes two: the first shot only gets the pumpkin
    if (kind === "bang" && c.duck.undead && !c.duck.headless) {
      c.duck.headless = true;
      this.store.save();
      const facts = `${nick} shoots the pumpkin clean off the undead duck. It doesn't seem to need it: the duck is still here.`;
      return { ok: true, message: facts, facts, hint: "Tell it like a cheap horror movie, pumpkin everywhere, nothing gory." };
    }
    this.#fell(c, kind === "bang" && nick, nick);
    c.duck = null;
    this.#schedule(c);
    if (kind === "bang") p.shot++; else p.friends++;
    const fast = p.best == null || secs < p.best;
    if (fast) p.best = Math.round(secs * 10) / 10;
    this.store.save();
    const tally = kind === "bang" ? `That's ${plural(p.shot, "duck")} shot` : `That's ${plural(p.friends, "duck friend")}`;
    const best = fast && (p.shot + p.friends) > 1 ? " A new personal best!" : "";
    return { ok: true, message: `${nick} ${pickOne(kind === "bang" ? SHOT : FRIEND, this.rand)} in ${secs.toFixed(1)} seconds! ${tally}.${best}`,
      facts: `${nick}: ${secs.toFixed(1)} seconds. ${tally}.${best}`,
      hint: kind === "bang" ? `${nick} shot the duck. Describe it your own way (cartoonish, nothing gory).` : `${nick} made friends with the duck. Describe how, your own way.`,
      art: kind === "bang" ? ART_SHOT : ART_FRIEND };
  }
  // what was just shot, so it can be raised; not twice, and not once something's been befriended
  #fell(c, by, nick) {
    if (!by && nick) c.friended = { nick, name: guestOf(c.duck)?.name ?? c.duck.kind ?? "duck", at: this.now(), ...(c.duck.guest ? { guest: c.duck.guest } : {}), ...(c.duck.kind ? { kind: c.duck.kind } : {}) };
    const { guest, kind, glow, elfed, undead } = c.duck;
    if (by && !undead) c.fell = { nick: by, at: this.now(), ...(guest ? { guest } : {}), ...(kind ? { kind } : {}), ...(glow ? { glow } : {}), ...(elfed ? { elfed } : {}) };
    else delete c.fell;
  }
  // who just made friends with what ({ nick, name }), for anybody a second too late, or null
  friended(chan, ms = 90_000) { const f = this.store.state.ducks.chans[low(chan)]?.friended; return f && this.now() - f.at < ms ? { nick: f.nick, name: f.name } : null; }
  // a reindeer shot or befriended, counted apart from the ducks; coin: slots credits it's worth
  #deer(c, p, nick, kind, secs, left) {
    const d = c.duck, bang = kind === "bang";
    const good = this.rand() < (bang ? this.hitChance : this.friendChance + this.#trust(c, nick)) + (d.elfed ? (bang ? -0.25 : 0.15) : 0);
    if (!good) {
      p.misses++;
      this.reload.set(low(nick), this.now() + this.reloadMs);
      this.store.save();
      return { ok: true, message: `${nick} ${pickOne(bang ? DEER_MISS : DEER_SNUB, this.rand)}`,
        facts: bang ? `${nick} missed, and the reindeer is still here.` : `The reindeer isn't sure about ${nick} yet, and it's still here.${this.#trust(c, nick) ? "" : ` ${GRUB_HELPS}`}`,
        hint: `${bang ? `${nick} shot at the reindeer and missed` : `${nick} tried to befriend the reindeer and got snubbed`}.${d.elfed ? " The reindeer is very drunk on eggnog." : ""} Tell it your own way.` };
    }
    this.#fell(c, bang && nick, nick);
    c.duck = null;
    this.#schedule(c);
    if (bang) p.deerShot = (p.deerShot ?? 0) + 1; else p.deerFriends = (p.deerFriends ?? 0) + 1;
    if (d.glow) p.glowing = (p.glowing ?? 0) + 1;
    this.store.save();
    const coin = Math.min(left, d.glow ? GLOW_CREDITS : DEER_CREDITS);
    const facts = `${nick}: ${secs.toFixed(1)} seconds. That's ${plural(bang ? p.deerShot : p.deerFriends, bang ? "reindeer" : "reindeer friend", bang ? "reindeer" : "reindeer friends")}${bang ? " shot" : ""}${coin ? `, and ${coin} slots credits${d.glow ? " for the glowing nose" : ""}` : ""}.`;
    return { ok: true, coin, message: `${nick} ${pickOne(bang ? DEER_SHOT : DEER_FRIEND, this.rand)}! ${facts}`, facts,
      hint: bang ? `${nick} shot the reindeer${d.glow ? " with the glowing nose" : ""}. Pure cartoon: it dies like a ham actor, then gets up and storms off, nothing gory.` : `${nick} made friends with the reindeer${d.glow ? " with the glowing nose" : ""}. Describe how, your own way.` };
  }
  // one of the add-ons' wild things, counted by name
  #guest(c, p, nick, kind, secs, left) {
    const g = guestOf(c.duck), bang = kind === "bang";
    if (!(this.rand() < (bang ? (g.gentle ? 0 : g.hit ?? this.hitChance) : (g.friend ?? this.friendChance) + this.#trust(c, nick)))) {
      p.misses++;
      this.reload.set(low(nick), this.now() + this.reloadMs);
      this.store.save();
      return { ok: true, message: `${nick} ${pickOne(bang ? g.miss : g.snub, this.rand)} ${bang ? "Missed" : "No luck"}: the ${g.name} is still here.`,
        facts: bang ? `${nick} missed, and the ${g.name} is still here.` : `The ${g.name} isn't having it from ${nick} yet, and it's still here.${this.#trust(c, nick) ? "" : ` ${GRUB_HELPS}`}`,
        hint: `${bang ? `${nick} shot at the ${g.name} and missed` : `${nick} tried to befriend the ${g.name} and got snubbed`} (something like: ${pickOne(bang ? g.miss : g.snub, this.rand)}).${g.gentle && bang ? " Nobody gets to shoot this one: let them hear about it." : ""} Tell it your own way.` };
    }
    this.#fell(c, bang && nick, nick);
    c.duck = null;
    this.#schedule(c);
    const w = ((p.wild ??= {})[g.key] ??= { shot: 0, friends: 0 });
    if (bang) w.shot++; else w.friends++;
    this.store.save();
    const coin = Math.min(left, g.credits ?? DEER_CREDITS);
    const facts = `${nick}: ${secs.toFixed(1)} seconds. That's ${bang ? `${w.shot} ${g.name} shot` : `${w.friends} ${g.name} ${w.friends === 1 ? "friend" : "friends"}`}${coin ? `, and ${coin} slots credits` : ""}.`;
    return { ok: true, coin, message: `${nick} ${pickOne(bang ? g.shot : g.befriend, this.rand)}! ${facts}`, facts,
      hint: `${nick} ${pickOne(bang ? g.shot : g.befriend, this.rand)}: tell it your own way.${bang ? " Pure cartoon: it gets up and storms off afterwards, nothing gory." : ""}` };
  }
  #hatchet(c, p, nick, secs, left) {
    const g = guestOf(c.duck), name = g?.name ?? c.duck.kind ?? "duck", deer = name === "reindeer";
    if (!g?.gentle && this.rand() < this.hatchetChance - (c.duck.elfed ? 0.15 : 0)) {
      const glow = c.duck.glow;
      this.#fell(c, nick);
      c.duck = null;
      this.#schedule(c);
      if (g) ((p.wild ??= {})[g.key] ??= { shot: 0, friends: 0 }).shot++; else if (deer) p.deerShot = (p.deerShot ?? 0) + 1; else p.shot++;
      if (glow) p.glowing = (p.glowing ?? 0) + 1;
      p.hatchets = (p.hatchets ?? 0) + 1;
      this.store.save();
      const coin = Math.min(left, HATCHET_CREDITS + (glow ? GLOW_CREDITS : 0));
      const facts = `${nick} gets the ${name} with a hatchet in ${secs.toFixed(1)} seconds. That's ${plural(p.hatchets, "hatchet hit")}${coin ? `, and ${coin} slots credits` : ""}.`;
      return { ok: true, coin, facts, message: facts, hint: `${nick} threw a hatchet at the ${name} and it landed. Pure cartoon, nothing gory: pinned by the tail, or a very sudden haircut.` };
    }
    p.misses++;
    p.hatchetMisses = (p.hatchetMisses ?? 0) + 1;
    const back = this.rand() < 0.35;
    if (back) p.boomerangs = (p.boomerangs ?? 0) + 1;
    this.reload.set(low(nick), this.now() + (back ? 20_000 : 12_000));
    this.store.save();
    const facts = back ? `${nick}'s hatchet misses the ${name}, comes back like a boomerang and gives ${nick} a new parting. The ${name} is still here.`
      : `${nick}'s hatchet misses the ${name} and sticks in the wall. The ${name} is still here.`;
    return { ok: true, facts, message: facts, hint: `${nick} threw a hatchet at the ${name} and missed${back ? ", and it came back at them" : ""}. Make it ridiculous.` };
  }
  // left: how many slots credits they can still earn today (the caller pays r.coin)
  hatchet(chan, nick, left) { return this.#act(chan, nick, "hatchet", left); }
  // ---- getting on its good side: everybody has their own standing with whatever's here ----
  #trust(c, nick) { return c.duck?.fed?.[low(nick)]?.trust ?? 0; }
  // what's here and can be dealt with right now ({ name, what, ... }), or null
  out(chan) { return this.here(chan) && !this.isWaiting(chan) ? this.visitor(chan) : null; }
  // by: how much more (or, below 0, less) it likes them
  coax(chan, nick, by) {
    if (!this.out(chan)) return false;
    const f = ((this.#c(chan).duck.fed ??= {})[low(nick)] ??= { n: 0, trust: 0 });
    f.trust = Math.max(-0.3, Math.min(0.6, f.trust + by));
    this.store.save();
    return true;
  }
  // won over for certain (an add-on's doing), and counted like any other friend
  charm(chan, nick, left) {
    if (!this.out(chan)) return null;
    ((this.#c(chan).duck.fed ??= {})[low(nick)] ??= { n: 0, trust: 0 }).trust = 2;
    this.reload.delete(low(nick));
    return this.#act(chan, nick, "befriend", left);
  }
  // somebody else who had a hand in it, moments after: the same one is their friend too (counted, no credits). Null when it's too late
  charmToo(chan, nick, ms = 15_000) {
    const f = this.store.state.ducks.chans[low(chan)]?.friended;
    if (!f || this.now() - f.at > ms || low(f.nick) === low(nick) || f.too?.includes(low(nick))) return null;
    (f.too ??= []).push(low(nick));
    const p = this.#p(nick);
    if (f.guest) ((p.wild ??= {})[f.guest] ??= { shot: 0, friends: 0 }).friends++; else if (f.kind === "reindeer") p.deerFriends = (p.deerFriends ?? 0) + 1; else p.friends++;
    this.store.save();
    return { name: f.name };
  }
  // it leaves, and nobody gets it
  boot(chan) {
    if (!this.out(chan)) return false;
    const c = this.#c(chan); delete c.fell; c.duck = null; this.#schedule(c); this.store.save();
    return true;
  }
  // take(food): the real thing out of their pockets, by name ("a sockeye salmon"), or "" when they're only saying it
  feed(chan, nick, food, { left, take } = {}) {
    const v = this.out(chan); if (!v) return { ok: false, quiet: true, message: `There's nothing here to feed right now, ${nick}.` };
    if (!food) return { ok: false, quiet: true, message: `Feed it what, ${nick}? Say feed and a food, like feed carrot.` };
    const d = this.#c(chan).duck, f = ((d.fed ??= {})[low(nick)] ??= { n: 0, trust: 0 }), now = this.now(), wait = 6000 - (now - (f.at ?? -Infinity)), it = `the ${v.name}`;
    if (wait > 0) return { ok: false, quiet: true, message: `It's still chewing, ${nick}. Give it ${plural(Math.ceil(wait / 1000), "second")}.` };
    if (f.n >= 3) return { ok: false, quiet: true, message: `It's full, ${nick}. The rest is up to your charm: \`befriend.` };
    f.n++; f.at = now;
    const real = String(take?.(food) || ""), what = real || food, fav = (d.undead ? /brain|pumpkin/i : guestOf(d)?.likes ?? LIKES[v.name])?.test(what) ?? false, r = this.rand();
    const lead = `${nick} feeds ${it} ${what}.${fav ? " It's a favorite!" : ""}`, own = real ? ` The ${what.replace(/^(?:an?|the|some)\s+/i, "")} was really theirs, and it's gone now.` : "";
    const bad = fav ? "" : BAD_FOOD.find(([, re]) => re.test(what))?.[0] ?? "";
    if (bad) return this.#badFood(chan, nick, { end: d.undead && bad === "toxic" ? "undead" : pickOne(BAD_ENDS[bad], this.rand), it, lead, own, left });
    if (!fav && r < 0.12) { this.store.save(); return { ok: true, ownWords: true, message: `${lead} It spits it out, and ${it} is no friendlier.`, facts: `${lead} It spits it out, and ${it} is no friendlier.`, hint: `A terrible review from the diner. It's still here.${own}` }; }
    if (r > (fav ? 0.7 : 0.88)) { const w = this.charm(chan, nick, left); return { ...w, ownWords: true, message: `${lead} ${w.message}`, facts: `${lead} That does it: they're friends. ${w.facts}`, hint: `The food won it over on the spot. Tell it your own way.${own}` }; }
    this.coax(chan, nick, fav ? 0.35 : real ? 0.25 : 0.15);
    const facts = `${lead} It likes ${nick} better now, so making friends will be easier.`;
    return { ok: true, ownWords: true, message: facts, facts, hint: `How it eats, in your own words. They aren't friends yet and it's still here.${own}` };
  }
  #badFood(chan, nick, { end, it, lead, own, left }) {
    const cap = `${it[0].toUpperCase()}${it.slice(1)}`, line = end === "undead" ? `${cap} is already dead, so it can't do any harm. It asks for seconds.` : pickOne(BAD_LINES[end], this.rand).replace(/\bIT\b/g, (_m, i) => (i ? it : cap)).replace(/\bME\b/g, () => nick);
    const done = (more, hint) => { const facts = `${lead} ${line}${more}`; return { ok: true, ownWords: true, message: facts, facts, hint: `Bad food, cartoon rules: silly, never sad or gory. ${hint}${own}` }; };
    if (end === "love") { const w = this.charm(chan, nick, left), r = done(` That does it: they're friends. ${w.facts}`, "Against all sense, it won it over."); return { ...w, ...r }; }
    if (end === "boom") {
      const c = this.#c(chan); this.#fell(c, nick); if (c.fell) c.fell.blown = true; // (gnab still works)
      c.duck = null; this.#schedule(c); this.store.save();
      return done(" It's gone, and nobody gets the credit.", "It has left the channel in a puff.");
    }
    if (end === "leave") { this.boot(chan); return done(" It's gone, and nobody gets the credit.", "It walked out."); }
    if (end === "angry" || end === "fire") { this.coax(chan, nick, -0.3); return done(` It's still here, and ${nick} will find it harder to befriend.`, "It's angry, and it isn't leaving."); }
    if (end === "undead" || end === "burp" || end === "glow" || end === "bubbles") { this.coax(chan, nick, 0.15); return done(` It's still here, and likes ${nick} a little better.`, "It ought to be worse off, and it isn't."); }
    this.coax(chan, nick, -0.1); return done(` It's still here, and it trusts ${nick} a bit less.`, "They aren't friends.");
  }
  bang(chan, nick, left) { return this.#act(chan, nick, "bang", left); }
  befriend(chan, nick, left) { return this.#act(chan, nick, "befriend", left); }
  // ", 2 emu shot, 1 magpie friend"
  #wild(p) {
    const xs = Object.entries(p.wild ?? {}).flatMap(([k, w]) => { const n = VISITORS.find((v) => v.key === k)?.name ?? k; return [w.shot ? `${w.shot} ${n} shot` : "", w.friends ? `${w.friends} ${n} ${w.friends === 1 ? "friend" : "friends"}` : ""]; }).filter(Boolean);
    return xs.length ? `, ${xs.slice(0, 10).join(", ")}` : "";
  }
  stats(nick) {
    const ps = this.store.state.ducks.players;
    if (nick) {
      const p = ps[low(cleanNick(nick))];
      if (!p) return { ok: true, message: `${cleanNick(nick)} hasn't met a duck yet.` };
      return { ok: true, message: `${p.nick}: ${plural(p.shot, "duck")} shot, ${plural(p.friends, "duck friend")}, ${plural(p.misses, "miss", "misses")}${p.best != null ? `, fastest ${p.best} seconds` : ""}` +
        `${p.deerShot ? `, ${plural(p.deerShot, "reindeer", "reindeer")} shot` : ""}${p.deerFriends ? `, ${plural(p.deerFriends, "reindeer friend")}` : ""}${p.hatchets ? `, ${plural(p.hatchets, "hatchet hit")}` : ""}${this.#wild(p)}.` };
    }
    const all = Object.values(ps).filter((p) => p.shot + p.friends > 0);
    if (!all.length) return { ok: true, message: "Nobody has caught a duck yet." };
    const top = (k) => all.filter((p) => p[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 5).map((p, i) => `${i + 1}. ${p.nick} ${p[k]}`).join(", ") || "none yet";
    return { ok: true, message: `Ducks shot: ${top("shot")}. Duck friends: ${top("friends")}.` };
  }
}

// ---------------- fishing: lib/fishing.js ----------------
export { Fishing, CATCHES, SPECIES, BAITS } from "./fishing.js";

export function makeOutdoor({ file, rand, now, ducks = {}, snow = {}, fish = {} } = {}) {
  const store = new Store(file);
  const opts = (o) => ({ ...(rand ? { rand } : {}), ...(now ? { now } : {}), ...o });
  return {
    store,
    snow: new Snowballs(store, opts(snow)),
    ducks: new Ducks(store, opts(ducks)),
    fish: new Fishing(store, opts(fish)),
    forget(nick) {
      const k = low(nick), s = store.state, parts = [];
      if (s.snow[k]) { delete s.snow[k]; parts.push("snowball stats"); }
      if (s.ducks.players[k]) { delete s.ducks.players[k]; parts.push("duck stats"); }
      let fell = false; for (const c of Object.values(s.ducks.chans)) { if (c.fell && low(c.fell.nick) === k) { delete c.fell; fell = true; } if (c.friended && low(c.friended.nick) === k) { delete c.friended; fell = true; } }
      for (const c of Object.values(s.ducks.chans)) if (c.duck?.fed?.[k]) { delete c.duck.fed[k]; fell = true; }
      if (s.ducks.artFans?.[k]) { delete s.ducks.artFans[k]; parts.push("duck art setting"); }
      if (s.fish.players[k]) { delete s.fish.players[k]; parts.push("fishing stats"); }
      for (const [name, r] of Object.entries(s.fish.records)) if (low(r.nick) === k) delete s.fish.records[name];
      for (const [name, r] of Object.entries(s.fish.throws ?? {})) if (low(r.nick) === k) { delete s.fish.throws[name]; parts.includes("throwing records") || parts.push("throwing records"); }
      for (const n of Object.keys(s.fish.gullWar?.by ?? {})) if (low(n) === k) { delete s.fish.gullWar.by[n]; parts.includes("seagull war") || parts.push("seagull war"); }
      // their name on a released fish's tag, and on fish they gave away, becomes "someone"
      for (const t of s.fish.tagged ?? []) if (low(t.by) === k) { t.by = "someone"; parts.includes("fish tags") || parts.push("fish tags"); }
      for (const p of Object.values(s.fish.players)) for (const f of p.creel ?? []) if (f.from && low(f.from) === k) { f.from = "someone"; parts.includes("gifts") || parts.push("gifts"); }
      if (parts.length || fell) store.save();
      return parts.join(", ");
    },
  };
}
