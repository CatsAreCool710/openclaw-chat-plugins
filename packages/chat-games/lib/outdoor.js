// Outdoor games for a chat channel: snowball fights, duck hunt and fishing. Plain sentences only
// (no ASCII art), so they read well with a screen reader. Everything is per channel; stats are per
// nick and kept in one JSON file.
import fs from "node:fs";
import path from "node:path";

const low = (s) => String(s ?? "").toLowerCase();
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
  constructor(store, { rand = Math.random, now = () => Date.now(), hitChance = 0.65, critChance = 0.08, cooldownMs = 8000 } = {}) {
    Object.assign(this, { store, rand, now, hitChance, critChance, cooldownMs });
    this.last = new Map();
  }
  #p(nick) {
    const s = this.store.state.snow;
    const k = low(nick);
    s[k] ??= { nick, thrown: 0, hits: 0, crits: 0, taken: 0, week: "", wHits: 0 };
    s[k].nick = nick;
    return s[k];
  }
  throw({ from, target, botNick }) {
    let t = cleanNick(target);
    const now = this.now();
    const wait = this.cooldownMs - (now - (this.last.get(low(from)) ?? -Infinity));
    if (wait > 0) return { ok: false, quiet: true, message: `${from}, you're still packing your next one. Give it ${Math.ceil(wait / 1000)} seconds.` };
    if (!t) return { ok: false, quiet: true, message: `Throw it at whom? Say \`snowball and a nick.` };
    this.last.set(low(from), now);
    const me = this.#p(from);
    me.thrown++;
    if (low(t) === low(from) || /^(me|myself)$/i.test(t)) {
      this.store.save();
      return { ok: true, message: `${from} throws a snowball straight up and it lands right back on their own head. Bold strategy.` };
    }
    if (botNick && low(t) === low(botNick)) {
      const them = this.#p(from);
      them.taken++;
      this.store.save();
      return { ok: true, atBot: true, message: `${from} throws a snowball at ${botNick}, who catches it, packs it tighter and sends it straight back. ${from} gets hit.` };
    }
    const r = this.rand();
    const wk = weekKey(now);
    if (me.week !== wk) { me.week = wk; me.wHits = 0; }
    let message;
    if (r < this.critChance) {
      me.hits++; me.crits++; me.wHits++;
      this.#p(t).taken++;
      message = `${from} throws a snowball at ${t}. ${pickOne(CRIT, this.rand).replaceAll("{t}", t)}.`;
    } else if (r < this.hitChance) {
      me.hits++; me.wHits++;
      this.#p(t).taken++;
      message = `${from} throws a snowball at ${t}, and ${pickOne(HIT, this.rand).replaceAll("{t}", t)}.`;
    } else {
      message = `${from} throws a snowball at ${t}, but ${pickOne(MISS, this.rand).replaceAll("{t}", t)}.`;
    }
    this.store.save();
    return { ok: true, message: `${message} ${from} has ${plural(me.hits, "hit")} from ${plural(me.thrown, "throw")}.` };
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
export const ARRIVE_TAIL = "Say `bang to shoot it, or `befriend (or `bef) to make friends.";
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

export class Ducks {
  constructor(store, { rand = Math.random, now = () => Date.now(), minMinutes = 20, maxMinutes = 90, stayMinutes = 8, activeMinutes = 30, hitChance = 0.75, friendChance = 0.7, reloadMs = 7000 } = {}) {
    Object.assign(this, { store, rand, now, minMinutes, maxMinutes, stayMinutes, activeMinutes, hitChance, friendChance, reloadMs });
    this.reload = new Map(); // nick -> time they may try again
    this.activity = new Map(); // chan -> last time someone spoke
  }
  #c(chan) { const c = this.store.state.ducks.chans; c[low(chan)] ??= { chan, on: false, nextAt: 0, duck: null }; return c[low(chan)]; }
  #p(nick) { const p = this.store.state.ducks.players; p[low(nick)] ??= { nick, shot: 0, friends: 0, misses: 0, best: null }; p[low(nick)].nick = nick; return p[low(nick)]; }
  #schedule(c) {
    const mins = this.minMinutes + this.rand() * Math.max(0, this.maxMinutes - this.minMinutes);
    c.nextAt = this.now() + mins * 60_000;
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
      const status = c.on ? `Ducks are on in ${chan}${c.duck ? ", and there's a duck here right now" : ""}.` : `Ducks are off in ${chan}.`;
      return { ok: true, message: `${status} \`ducks on or \`ducks off to switch.` };
    }
    if (want === "on") {
      if (c.on) return { ok: true, message: `Ducks are already on in ${chan}.` };
      c.on = true; this.#schedule(c); this.store.save();
      return { ok: true, message: `Ducks are on in ${chan}${by ? `, thanks to ${by}` : ""}. Every so often one will show up. Say \`bang to shoot it, or \`befriend (or \`bef) to make friends.` };
    }
    if (!c.on && !c.duck) return { ok: true, message: `Ducks are already off in ${chan}.` };
    c.on = false; c.duck = null; this.store.save();
    return { ok: true, message: `Ducks are off in ${chan}. No more ducks until someone says \`ducks on.` };
  }
  // Called every few seconds: returns [{ chan, kind, text, art }] to announce: kind "arrive" (a duck
  // is spotted, but can't be shot or befriended until announced(chan) says the news is out) or
  // "leave". text is the plain fallback for when the bot can't say it in its own words.
  tick() {
    const out = [];
    const now = this.now();
    for (const c of Object.values(this.store.state.ducks.chans)) {
      // never announced (the bot was down or busy): it slips away without a word
      if (c.duck && c.duck.at == null && now - (c.duck.spotted ?? 0) > this.stayMinutes * 60_000) {
        c.duck = null; this.#schedule(c); this.store.save();
        continue;
      }
      if (c.duck && c.duck.at != null && now - c.duck.at > this.stayMinutes * 60_000) {
        c.duck = null; this.#schedule(c);
        out.push({ chan: c.chan, kind: "leave", text: pickOne(DUCK_OUT, this.rand), art: pickOne(ART_OUT, this.rand) });
        continue;
      }
      if (!c.on || c.duck || now < c.nextAt) continue;
      // only while people are around: otherwise try again a little later
      if (now - (this.activity.get(low(c.chan)) ?? 0) > this.activeMinutes * 60_000) { c.nextAt = now + 5 * 60_000; continue; }
      c.duck = { at: null, spotted: now };
      out.push({ chan: c.chan, kind: "arrive", text: `🦆 ${pickOne(DUCK_IN, this.rand)} ${ARRIVE_TAIL}`, art: pickOne(ART_IN, this.rand) });
    }
    if (out.length) this.store.save();
    return out;
  }
  // Release a duck right now (owners testing). Like tick's "arrive": live once announced.
  release(chan) {
    const c = this.#c(chan);
    if (c.duck) return { ok: false, message: "There's already a duck here." };
    c.duck = { at: null, spotted: this.now() };
    this.store.save();
    const text = `🦆 ${pickOne(DUCK_IN, this.rand)} ${ARRIVE_TAIL}`;
    return { ok: true, kind: "arrive", chan: c.chan, text, message: text, art: pickOne(ART_IN, this.rand) };
  }
  // A spotted duck waiting for its announcement?
  isWaiting(chan) { const d = this.store.state.ducks.chans[low(chan)]?.duck; return Boolean(d && d.at == null); }
  // The announcement is out on IRC: the clock starts now, and people can shoot or befriend it.
  announced(chan) {
    const d = this.store.state.ducks.chans[low(chan)]?.duck;
    if (!d || d.at != null) return false;
    d.at = this.now();
    this.store.save();
    return true;
  }
  #act(chan, nick, kind) {
    const c = this.store.state.ducks.chans[low(chan)];
    const now = this.now();
    if (!c?.duck || c.duck.at == null) return { ok: false, quiet: true, message: kind === "bang" ? `There's no duck, ${nick}. You fired at an empty sky.` : `There's no duck to befriend right now, ${nick}.` };
    const wait = (this.reload.get(low(nick)) ?? 0) - now;
    if (wait > 0) return { ok: false, quiet: true, message: `${nick}, ${kind === "bang" ? "you're still reloading" : "the duck needs a moment"}. Try again in ${Math.ceil(wait / 1000)} seconds.` };
    const p = this.#p(nick);
    const secs = Math.max(0.1, (now - c.duck.at) / 1000);
    const good = this.rand() < (kind === "bang" ? this.hitChance : this.friendChance);
    if (!good) {
      p.misses++;
      this.reload.set(low(nick), now + this.reloadMs);
      this.store.save();
      return { ok: true, message: `${nick} ${pickOne(kind === "bang" ? MISSED : SNUB, this.rand)}`,
        facts: kind === "bang" ? `${nick} missed, and the duck is still here.` : `The duck won't trust ${nick} yet, and it's still here.`,
        hint: kind === "bang" ? `${nick} shot at the duck and missed. Describe the miss your own way.` : `${nick} tried to make friends with the duck, and it snubbed them. Describe how, your own way.` };
    }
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
  bang(chan, nick) { return this.#act(chan, nick, "bang"); }
  befriend(chan, nick) { return this.#act(chan, nick, "befriend"); }
  stats(nick) {
    const ps = this.store.state.ducks.players;
    if (nick) {
      const p = ps[low(cleanNick(nick))];
      if (!p) return { ok: true, message: `${cleanNick(nick)} hasn't met a duck yet.` };
      return { ok: true, message: `${p.nick}: ${plural(p.shot, "duck")} shot, ${plural(p.friends, "duck friend")}, ${plural(p.misses, "miss", "misses")}${p.best != null ? `, fastest ${p.best} seconds` : ""}.` };
    }
    const all = Object.values(ps).filter((p) => p.shot + p.friends > 0);
    if (!all.length) return { ok: true, message: "Nobody has caught a duck yet." };
    const top = (k) => all.filter((p) => p[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 5).map((p, i) => `${i + 1}. ${p.nick} ${p[k]}`).join(", ") || "none yet";
    return { ok: true, message: `Ducks shot: ${top("shot")}. Duck friends: ${top("friends")}.` };
  }
}

// ---------------- fishing ----------------
// Weight ranges in pounds. Weights are rough, for fun, loosely after a big northern river and its inlet.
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
  { name: "legendary golden halibut", w: 0.4, min: 150, max: 400, big: true, legend: true },
];
const NOTHING = [
  "The line goes slack. Nothing but cold water.",
  "Something nibbled, then thought better of it.",
  "A seagull eyes the bait, but nothing bites.",
];

export class Fishing {
  constructor(store, { rand = Math.random, now = () => Date.now(), cooldownMs = 30_000, nothingChance = 0.15 } = {}) {
    Object.assign(this, { store, rand, now, cooldownMs, nothingChance });
    this.last = new Map();
  }
  #p(nick) { const p = this.store.state.fish.players; p[low(nick)] ??= { nick, casts: 0, fish: 0, junk: 0, total: 0, best: null }; p[low(nick)].nick = nick; return p[low(nick)]; }
  cast(nick) {
    const now = this.now();
    const wait = this.cooldownMs - (now - (this.last.get(low(nick)) ?? -Infinity));
    if (wait > 0) return { ok: false, quiet: true, message: `${nick}, your line is still in the water. Give it ${Math.ceil(wait / 1000)} seconds.` };
    this.last.set(low(nick), now);
    const p = this.#p(nick);
    p.casts++;
    if (this.rand() < this.nothingChance) { this.store.save(); return { ok: true, message: `${nick} casts a line. ${pickOne(NOTHING, this.rand)}` }; }
    const total = CATCHES.reduce((a, c) => a + c.w, 0);
    let r = this.rand() * total, c = CATCHES[0];
    for (const x of CATCHES) { if ((r -= x.w) < 0) { c = x; break; } }
    if (c.junk) {
      p.junk++;
      this.store.save();
      return { ok: true, message: `${nick} casts a line and reels in... a ${c.name}.${c.rare ? " Rare! Somebody frame that." : " Not exactly dinner."}` };
    }
    // bigger fish are rarer: skew the weight toward the low end
    const lbs = Math.round((c.min + (c.max - c.min) * this.rand() ** 2) * 10) / 10;
    p.fish++;
    p.total = Math.round((p.total + lbs) * 10) / 10;
    const pb = !p.best || lbs > p.best.lbs;
    if (pb) p.best = { name: c.name, lbs };
    const rec = this.store.state.fish.records;
    // the first of a species only sets the mark; a record has to beat someone's earlier catch
    const prev = rec[c.name];
    const first = !prev;
    const record = Boolean(prev) && lbs > prev.lbs;
    if (first || record) rec[c.name] = { nick, lbs, at: now };
    this.store.save();
    const beat = !record ? "" : low(prev.nick) === low(nick) ? `beating ${nick}'s own ${prev.lbs} pounds` : `beating ${prev.nick}'s ${prev.lbs} pounds`;
    const extra = [
      first ? `That's the first ${c.name} caught in here.` : "",
      record ? `That's a new channel record for ${c.name}, ${beat}!` : "",
      pb && !record && p.fish > 1 ? "A new personal best!" : "",
    ].filter(Boolean).join(" ");
    const a = /^[aeiou]/i.test(c.name) ? "an" : "a";
    return { ok: true, big: Boolean(c.big), legend: Boolean(c.legend), message: `${nick} casts a line and lands ${a} ${c.name}, ${lbs} pounds!${c.legend ? " The legend is real!" : ""}${extra ? ` ${extra}` : ""}` };
  }
  stats(nick) {
    const p = this.store.state.fish.players[low(cleanNick(nick))];
    if (!p) return { ok: true, message: `${cleanNick(nick)} hasn't been fishing yet.` };
    return { ok: true, message: `${p.nick}: ${plural(p.fish, "fish", "fish")} from ${plural(p.casts, "cast")}, ${p.total} pounds in all, ${plural(p.junk, "piece")} of junk${p.best ? `, biggest a ${p.best.lbs} pound ${p.best.name}` : ""}.` };
  }
  board() {
    const ps = Object.values(this.store.state.fish.players).filter((p) => p.best);
    if (!ps.length) return { ok: true, message: "Nobody has caught a fish yet." };
    const big = ps.sort((a, b) => b.best.lbs - a.best.lbs).slice(0, 5).map((p, i) => `${i + 1}. ${p.nick}, ${p.best.lbs} pound ${p.best.name}`).join("; ");
    const most = Object.values(this.store.state.fish.players).filter((p) => p.total > 0).sort((a, b) => b.total - a.total).slice(0, 3).map((p) => `${p.nick} ${p.total} pounds`).join(", ");
    return { ok: true, message: `Biggest catches: ${big}. Most pounds caught: ${most}.` };
  }
}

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
      if (s.ducks.artFans?.[k]) { delete s.ducks.artFans[k]; parts.push("duck art setting"); }
      if (s.fish.players[k]) { delete s.fish.players[k]; parts.push("fishing stats"); }
      for (const [name, r] of Object.entries(s.fish.records)) if (low(r.nick) === k) delete s.fish.records[name];
      if (parts.length) store.save();
      return parts.join(", ");
    },
  };
}
