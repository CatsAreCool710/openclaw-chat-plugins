// Parlor games for a chat channel: the bomb (cut the right wire in time), Russian roulette and
// 20 Questions. The game holds every secret (the live wire, the loaded chamber, the thing being
// guessed), so the bot can host and tease but never fudge a result. Plain sentences only, so they
// read well with a screen reader. Games are per channel and live in memory; stats are per nick and
// kept in one JSON file.
import fs from "node:fs";
import path from "node:path";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const cleanNick = (s) => String(s ?? "").replace(/[\u0000-\u001f]/g, "").trim().replace(/[.!?,:;]+$/, "").slice(0, 30);
const pickOne = (list, rand) => list[Math.floor(rand() * list.length)];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

class Store {
  constructor(file) {
    this.file = file;
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.bomb ??= {};
    this.state.roulette ??= {};
    this.state.twentyq ??= {};
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
}

// ---------------- hardcore kicks ----------------
// Two locks, both off by default: an owner turns hardcore on for a channel, and each player turns
// kicks on for themself. Nobody else can opt someone in, and the bot has no tool for any of this.
export function kickSwitches(store, key, { cmd, game, what, plural: name }) {
  const st = () => (store.state[key] ??= { chans: {}, players: {} });
  return {
    hardcore(chan, want, by) {
      const k = st(), c = low(chan);
      if (!want) return { ok: true, message: `${name} are ${k.chans[c] ? "on" : "off"} in ${chan}. When they're on, anyone who has said ${cmd}${game} kick on gets kicked by ${what}.` };
      // the state is kept, so say whether this changed anything (like ducks on: "already on")
      if (Boolean(k.chans[c]) === (want === "on")) return { ok: true, message: `${name} are already ${want} in ${chan}. Nothing changed.` };
      if (want === "on") k.chans[c] = { by, at: Date.now() }; else delete k.chans[c];
      store.save();
      return { ok: true, message: want === "on" ? `${name} were off in ${chan}; now they're on. Only people who say ${cmd}${game} kick on get kicked by ${what}.` : `${name} were on in ${chan}; now they're off. Nobody gets kicked.` };
    },
    kickMe(nick, want) {
      const k = st(), n = low(nick);
      if (!want) return { ok: true, message: `${nick}: ${game} kicks are ${k.players[n] ? "on" : "off"} for you. ${cmd}${game} kick ${k.players[n] ? "off" : "on"} to switch.` };
      if (Boolean(k.players[n]) === (want === "on")) return { ok: true, message: `${nick}: your ${game} kicks are already ${want}. Nothing changed.` };
      if (want === "on") k.players[n] = { nick, at: Date.now() }; else delete k.players[n];
      store.save();
      return { ok: true, message: want === "on" ? `${nick}: your ${game} kicks were off; now they're on. Where ${name.toLowerCase()} are on, ${what} kicks you out. ${cmd}${game} kick off to stop.` : `${nick}: your ${game} kicks were on; now they're off. Nobody will kick you for a ${game}.` };
    },
    shouldKick(chan, nick) { const k = st(); return Boolean(k.chans[low(chan)] && k.players[low(nick)]); },
    forget(nick) { const k = st(); if (!k.players[low(nick)]) return false; delete k.players[low(nick)]; return true; },
  };
}

// ---------------- the bomb ----------------
// Someone hands a bomb to someone who's around. It starts ticking when the bot's announcement is
// actually sent (armed), with a random 20 seconds to 2 minutes on the clock. One wire defuses it and one
// sets it off; any others are tricks: a dud, one that speeds the clock up, one that knocks time off, one that puts time back
// (or another live one). After a trick the bomb keeps ticking and the holder cuts again.
export const WIRES = ["red", "blue", "green", "yellow", "white", "black", "orange", "purple"];
const TRICKS = ["dud", "faster", "lose", "boom", "more", "more"];
export class Bombs {
  constructor(store, { rand = Math.random, now = () => Date.now(), minSeconds = 20, maxSeconds = 120, minWires = 3, maxWires = 5, cooldownMs = 60_000, unannouncedMs = 120_000, cmd = "`" } = {}) {
    if (maxSeconds < minSeconds) maxSeconds = minSeconds;
    Object.assign(this, { store, rand, now, minSeconds, maxSeconds, minWires, maxWires, cooldownMs, unannouncedMs, cmd });
    this.live = new Map(); // chan -> { from, target, wires, roles, good, seconds, cut, planted, at, deadline }
    this.last = new Map();
    this.kicks = kickSwitches(store, "bombKick", { cmd, game: "bomb", what: "a bomb going off on you", plural: "Hardcore bombs" });
  }
  #p(nick) {
    const s = this.store.state.bomb;
    const k = low(nick);
    s[k] ??= { nick, sent: 0, defused: 0, boom: 0 };
    s[k].nick = nick;
    return s[k];
  }
  get(chan) { return this.live.get(low(chan)) ?? null; }
  isWaiting(chan) { const b = this.get(chan); return Boolean(b && b.at == null); }
  isArmed(chan) { const b = this.get(chan); return Boolean(b && b.at != null); }
  // the clock stands still while the bot is telling a move (shift pushes the deadline on)
  shift(chan, ms) { const b = this.get(chan); if (b?.deadline != null && ms > 0) { b.deadline += ms; if (b.botAt) b.botAt += ms; } }
  // the wires still uncut
  left(chan) { const b = this.get(chan); return b ? b.wires.filter((w) => !b.cut.includes(w)) : []; }
  plant({ chan, from, target, botNick, present }) {
    const now = this.now();
    const old = this.get(chan);
    if (old && (old.at != null || now - old.planted < this.unannouncedMs))
      return { ok: false, quiet: true, message: `There's already a bomb ticking here, in ${old.target}'s hands.` };
    const wait = this.cooldownMs - (now - (this.last.get(low(from)) ?? -Infinity));
    if (wait > 0) return { ok: false, quiet: true, message: `${from}, you're still building the next one. Give it ${plural(Math.ceil(wait / 1000), "second")}.` };
    let t = cleanNick(target), back = false;
    if (!t) return { ok: false, quiet: true, message: `Hand it to whom? Say ${this.cmd}bomb and a nick.` };
    if (/^(me|myself)$/i.test(t)) t = from;
    // handed to the bot: it holds the bomb and cuts wires itself (botMoves)
    const toBot = Boolean(botNick && low(t) === low(botNick));
    if (toBot) t = botNick;
    else if (low(t) !== low(from) && present && !present(t))
      return { ok: false, quiet: true, message: `${t} hasn't said anything here lately, so there's nobody to hand it to.` };
    this.last.set(low(from), now);
    this.#p(from).sent++;
    const r = this.#build(chan, from, t);
    if (toBot) this.get(chan).bot = botNick;
    return { ...r, back, toBot, self: low(t) === low(from) && !back };
  }
  // A bomb nobody sent (reeled up out of the river): it's in the target's hands, and nobody's sent count goes up.
  washUp({ chan, target }) {
    const old = this.get(chan);
    if (old && (old.at != null || this.now() - old.planted < this.unannouncedMs)) return { ok: false, quiet: true, message: `There's already a bomb ticking here, in ${old.target}'s hands.` };
    return { ...this.#build(chan, "", cleanNick(target)), back: false, self: false, washedUp: true };
  }
  #build(chan, from, t) {
    const now = this.now();
    const n = this.minWires + Math.floor(this.rand() * (this.maxWires - this.minWires + 1));
    const wires = shuffle(WIRES, this.rand).slice(0, n);
    const order = shuffle(wires, this.rand);
    const roles = { [order[0]]: "defuse", [order[1]]: "boom" };
    for (const w of order.slice(2)) roles[w] = pickOne(TRICKS, this.rand);
    const seconds = this.minSeconds + Math.floor(this.rand() * (this.maxSeconds - this.minSeconds + 1));
    this.live.set(low(chan), { from, target: t, wires, roles, good: order[0], seconds, cut: [], planted: now, at: null, deadline: null });
    this.store.save();
    // someone who's never had a bomb gets told how, in so many words
    const was = this.store.state.bomb[low(t)];
    const first = !was || !((was.defused ?? 0) + (was.boom ?? 0));
    const facts = `The wires are ${andList(wires)}. ${t}, the timer says ${seconds} seconds: cut one by saying its colour. One wire defuses it, one sets it off, and the others do something odd.` +
      `${first ? ` First bomb? Just type a colour, like ${wires[0]}.` : ""}`;
    return { ok: true, from, target: t, wires, seconds, facts };
  }
  // the announcement is out: the clock starts now
  arm(chan) {
    const b = this.get(chan);
    if (!b || b.at != null) return null;
    b.at = this.now();
    b.deadline = b.at + b.seconds * 1000;
    return b.deadline;
  }
  cut({ chan, nick, color }) {
    const b = this.get(chan);
    if (!b) return { ok: false, quiet: true, message: "There's no bomb here right now." };
    if (b.at == null) return { ok: false, quiet: true, message: "Hold on, the bomb isn't ticking yet." };
    if (low(nick) !== low(b.target)) return { ok: false, quiet: true, message: `Hands off, ${nick}. It's ${b.target}'s bomb.` };
    const c = low(String(color ?? "").trim().replace(/^the\s+/i, "").replace(/[.!?]+$/, "").replace(/\s+(wire|one)$/i, ""));
    const rest = this.left(chan);
    if (!c) return { ok: false, quiet: true, message: `Which wire? ${andList(rest)}.` };
    if (b.cut.includes(c)) return { ok: false, quiet: true, message: `The ${c} wire is already cut. Still there: ${andList(rest)}.` };
    if (!b.wires.includes(c)) return { ok: false, quiet: true, message: `There's no ${c} wire. The wires are ${andList(rest)}.` };
    const now = this.now();
    const p = this.#p(b.target);
    const end = (lead) => { this.live.delete(low(chan)); p.boom++; this.store.save(); return this.#boom(b, lead); };
    if (b.deadline - now <= 0) return end(`${b.target} goes for the ${c} wire, but too late.`);
    b.cut.push(c);
    const secs = () => Math.max(1, Math.round((b.deadline - now) / 1000));
    const still = () => this.left(chan);
    const role = b.roles[c];
    // now and then (one roll a bomb, at the first trick wire) a duck someone made friends with
    // waddles over and pecks out one harmless wire
    let peck = "";
    const roll = role !== "defuse" && role !== "boom" && !b.peckRolled && (this.allies?.(b.target) ?? 0) > 0;
    if (roll) b.peckRolled = true;
    if (roll && this.rand() < (this.peckChance ?? 0.15)) {
      const w = b.wires.find((x) => !b.cut.includes(x) && b.roles[x] !== "defuse" && b.roles[x] !== "boom");
      if (w) { b.cut.push(w); b.pecked = w; peck = ` Then one of ${b.target}'s duck friends waddles up and pecks clean through the ${w} wire: a dud, one fewer to worry about.`; }
    }
    const withPeck = (r) => (peck && r.facts && !r.boom ? { ...r, pecked: b.pecked, facts: `${r.facts.replace(/ Still there: .*$/, "")}${peck} Still there: ${andList(still())}.` } : r);
    if (role === "defuse") {
      this.live.delete(low(chan));
      p.defused++;
      this.store.save();
      return { ok: true, defused: true, hint: "The bomb is defused: make it a relief, or a little anticlimactic.",
        facts: `${b.target} cut the ${c} wire with ${secs()} seconds to spare. Defused! ${b.target} has defused ${plural(p.defused, "bomb")}.` };
    }
    if (role === "boom") return end(`${b.target} cut the ${c} wire.`);
    const keepGoing = "It's still ticking: keep the pressure on, and keep it short.";
    if (role === "faster") {
      b.deadline = now + (b.deadline - now) / 2;
      return withPeck({ ok: true, trick: role, hint: keepGoing,
        facts: `${b.target} cut the ${c} wire, and the ticking speeds up: half the time is gone, ${secs()} seconds left. Still there: ${andList(still())}.` });
    }
    if (role === "lose") {
      const k = 10 + Math.floor(this.rand() * 11);
      b.deadline -= k * 1000;
      if (b.deadline - now <= 0) return end(`${b.target} cut the ${c} wire, and the timer drops ${k} seconds, straight to zero.`);
      return withPeck({ ok: true, trick: role, hint: keepGoing,
        facts: `${b.target} cut the ${c} wire, and the timer jumps: ${k} seconds gone, ${secs()} left. Still there: ${andList(still())}.` });
    }
    if (role === "more") {
      // winds the clock back up: 15 to 30 more seconds
      const k = 15 + Math.floor(this.rand() * 16);
      b.deadline += k * 1000;
      return withPeck({ ok: true, trick: role, hint: "A lucky break, but it's still ticking: keep it short.",
        facts: `${b.target} cut the ${c} wire, and the timer jumps back up: ${k} more seconds, ${secs()} left. Still there: ${andList(still())}.` });
    }
    // a dud
    return withPeck({ ok: true, trick: role, hint: keepGoing,
      facts: `${b.target} cut the ${c} wire. Nothing happens, and it's still ticking: ${secs()} seconds left. Still there: ${andList(still())}.` });
  }
  #boom(b, lead) {
    const p = this.#p(b.target);
    return { ok: true, boom: true, target: b.target, hint: `Open with the bomb going off, told once. Your own part comes after it, and it's the aftermath: ${b.target} smoking, what's left of the room, as big as you like. It's over.`,
      facts: `${lead} BOOM! It was the ${b.good} one. ${b.target} has been blown up ${plural(p.boom, "time")}.` };
  }
  // The bot's own turns, when it's holding the bomb: a wire every 4 to 9 seconds, picked blind.
  // Returns [{ chan, r }] (r as from cut).
  botMoves() {
    const now = this.now(), out = [];
    for (const [k, b] of this.live) {
      if (!b.bot || b.at == null || low(b.target) !== low(b.bot) || now >= b.deadline) continue;
      if (!b.botAt) { b.botAt = now + 4000 + this.rand() * 5000; continue; }
      if (now < b.botAt) continue;
      b.botAt = null;
      const left = b.wires.filter((w) => !b.cut.includes(w));
      if (!left.length) continue;
      out.push({ chan: k, r: this.cut({ chan: k, nick: b.target, color: pickOne(left, this.rand) }) });
    }
    return out;
  }
  // armed bombs whose time is up (they go off); bombs never announced are quietly dropped
  expire() {
    const now = this.now(), out = [];
    for (const [k, b] of this.live) {
      if (b.at == null) { if (now - b.planted > this.unannouncedMs) this.live.delete(k); continue; }
      if (now < b.deadline) continue;
      this.live.delete(k);
      const p = this.#p(b.target);
      p.boom++;
      out.push({ chan: k, ...this.#boom(b, `Time's up! ${b.target} ${b.cut.length ? "didn't find the right wire in time" : "didn't cut a wire"}.`) });
    }
    if (out.length) this.store.save();
    return out;
  }
  // Hardcore: being blown up gets you kicked from the channel (see kickSwitches below).
  hardcore(chan, want, by) { return this.kicks.hardcore(chan, want, by); }
  kickMe(nick, want) { return this.kicks.kickMe(nick, want); }
  shouldKick(chan, nick) { return this.kicks.shouldKick(chan, nick); }
  stats(nick) {
    const s = this.store.state.bomb;
    if (nick) {
      const p = s[low(cleanNick(nick))];
      if (!p) return { ok: true, message: `${cleanNick(nick)} hasn't touched a bomb yet.` };
      return { ok: true, message: `${p.nick}: defused ${plural(p.defused, "bomb")}, blown up ${plural(p.boom, "time")}, handed out ${p.sent}.` };
    }
    const ps = Object.values(s).filter((p) => p.defused || p.boom);
    if (!ps.length) return { ok: true, message: "Nobody has held a bomb yet." };
    const top = [...ps].sort((a, b) => b.defused - a.defused || a.boom - b.boom).slice(0, 5).map((p, i) => `${i + 1}. ${p.nick} ${p.defused}`).join(", ");
    const boom = [...ps].sort((a, b) => b.boom - a.boom).slice(0, 3).map((p) => `${p.nick} ${p.boom}`).join(", ");
    return { ok: true, message: `Bombs defused: ${top}. Blown up most: ${boom}.` };
  }
}

// ---------------- Russian roulette ----------------
// One revolver per channel, one bullet in a random chamber; each pull moves to the next chamber, so
// the odds get worse as it goes round. After a bang it's reloaded and spun. Now and then the gun
// jams (nothing happens, the same chamber stays up), the loaded chamber misfires (a dud round: you
// live, and it's reloaded), or the cylinder slips after a click and spins itself.
export class Roulette {
  constructor(store, { rand = Math.random, now = () => Date.now(), chambers = 6, cooldownMs = 5000, jamChance = 0.07, misfireChance = 0.15, slipChance = 0.05 } = {}) {
    Object.assign(this, { store, rand, now, chambers, cooldownMs, jamChance, misfireChance, slipChance });
    // chan -> { bullet, pos }: kept in the saved state, so a restart or reload doesn't hand out a
    // fresh cylinder (it used to, and nearly every pull was chamber 1 again)
    const guns = () => (this.store.state.rouletteGuns ??= {});
    this.guns = { has: (k) => k in guns(), get: (k) => guns()[k], set: (k, v) => { guns()[k] = v; }, delete: (k) => { delete guns()[k]; } };
    this.last = new Map();
  }
  #p(nick) {
    const s = this.store.state.roulette;
    const k = low(nick);
    s[k] ??= { nick, pulls: 0, deaths: 0, streak: 0, best: 0 };
    s[k].nick = nick;
    return s[k];
  }
  #gun(chan) {
    const k = low(chan);
    if (!this.guns.has(k)) this.guns.set(k, { bullet: Math.floor(this.rand() * this.chambers), pos: 0 });
    return this.guns.get(k);
  }
  // where the gun stands, for a status line (never where the bullet is)
  status(chan) {
    const g = this.guns.get(low(chan));
    return g ? `Roulette: ${plural(g.pos, "pull")} since the last spin, ${plural(this.chambers - g.pos, "chamber")} left to go.` : "";
  }
  spin(chan, nick) {
    this.guns.delete(low(chan));
    this.#gun(chan);
    this.store.save();
    return { ok: true, facts: `${nick} spins the cylinder. One bullet, ${this.chambers} chambers, nobody knows where.` };
  }
  pull({ chan, nick }) {
    const now = this.now();
    const wait = this.cooldownMs - (now - (this.last.get(low(nick)) ?? -Infinity));
    if (wait > 0) return { ok: false, quiet: true, message: `${nick}, your hands are still shaking. Give it ${plural(Math.ceil(wait / 1000), "second")}.` };
    this.last.set(low(nick), now);
    const g = this.#gun(chan);
    const p = this.#p(nick);
    p.pulls++;
    const chamber = g.pos + 1;
    const odds = (n) => n === 1 ? "The last chamber is the loaded one." : `${n} chambers left, one of them loaded.`;
    if (this.rand() < this.jamChance) {
      this.store.save();
      return { ok: true, jammed: true, hint: "The gun jammed: milk the suspense.",
        facts: `${nick} pulls the trigger, and the gun jams. Nothing happens, and chamber ${chamber} is still lined up. ${odds(this.chambers - g.pos)}` };
    }
    if (g.pos === g.bullet && this.rand() < this.misfireChance) {
      p.streak++;
      p.best = Math.max(p.best, p.streak);
      p.misfires = (p.misfires ?? 0) + 1;
      this.guns.delete(low(chan));
      this.store.save();
      return { ok: true, misfire: true, hint: "They should be dead and aren't: make the near miss huge.",
        facts: `${nick} pulls the trigger on chamber ${chamber}, the loaded one, and it misfires! A dud round. ${nick} cheats death: ${plural(p.streak, "pull")} in a row. The gun is reloaded and spun.` };
    }
    if (g.pos === g.bullet) {
      p.deaths++;
      p.streak = 0;
      this.guns.delete(low(chan));
      this.store.save();
      return { ok: true, dead: true, hint: "They lost: make it dramatic.",
        facts: `${nick} pulls the trigger. BANG! Chamber ${chamber} was loaded. ${nick} has died ${plural(p.deaths, "time")}. The gun is reloaded and spun.` };
    }
    g.pos++;
    p.streak++;
    p.best = Math.max(p.best, p.streak);
    this.store.save();
    const left = this.chambers - g.pos;
    const click = `${nick} pulls the trigger. Click. Chamber ${chamber} was empty. ${nick} has survived ${plural(p.streak, "pull")} in a row.`;
    if (this.rand() < this.slipChance) {
      this.guns.delete(low(chan));
      this.#gun(chan);
      this.store.save();
      return { ok: true, slipped: true, hint: "The odds just reset: nobody knows anything now.",
        facts: `${click} Then the cylinder slips and spins on its own: one bullet, ${this.chambers} chambers, nobody knows where.` };
    }
    return { ok: true, hint: left <= 2 ? "The odds are getting bad for whoever goes next." : "",
      facts: `${click} ${odds(left)}` };
  }
  // hand the gun to someone: nothing changes in the cylinder, it's just their turn to sweat
  handTo({ chan, nick, to, present, botNick }) {
    const t = cleanNick(to).replace(/^@/, "");
    if (!t || low(t) === low(nick)) return null;
    if (botNick && low(t) === low(botNick)) return { ok: true, facts: `${nick} offers the gun to ${t}, who politely declines. It's still ${nick}'s turn.` };
    if (present && !present(t)) return { ok: false, quiet: true, message: `${t} hasn't said anything here lately.` };
    const g = this.#gun(chan);
    const left = this.chambers - g.pos;
    return { ok: true, handed: t, hint: "Build the dread for whoever just got the gun; keep it short.",
      facts: `${nick} slides the gun across to ${t}. ${left === 1 ? "The last chamber is the loaded one." : `${left} chambers left, one of them loaded.`} ${t}: ${this.cmd ?? "`"}rr to pull.` };
  }
  stats(nick) {
    const s = this.store.state.roulette;
    if (nick) {
      const p = s[low(cleanNick(nick))];
      if (!p) return { ok: true, message: `${cleanNick(nick)} hasn't played roulette yet.` };
      return { ok: true, message: `${p.nick}: ${plural(p.pulls, "pull")}, died ${plural(p.deaths, "time")}, ${p.streak} in a row now, best run ${p.best}${p.misfires ? `, saved by ${plural(p.misfires, "misfire")}` : ""}.` };
    }
    const ps = Object.values(s).filter((p) => p.pulls);
    if (!ps.length) return { ok: true, message: "Nobody has played roulette yet." };
    const best = [...ps].sort((a, b) => b.best - a.best).slice(0, 5).map((p, i) => `${i + 1}. ${p.nick} ${p.best}`).join(", ");
    const dead = [...ps].sort((a, b) => b.deaths - a.deaths).slice(0, 3).map((p) => `${p.nick} ${p.deaths}`).join(", ");
    return { ok: true, message: `Longest runs: ${best}. Most deaths: ${dead}.` };
  }
}

// ---------------- 20 Questions ----------------
// The game picks the secret; the bot sees it only in its own tool results and answers yes or no
// honestly. Guesses are judged by the game (names and aliases), so the bot can't move the goalposts.
const THINGS = {
  animal: ["penguin", "giraffe", "octopus", "moose", "elephant", "kangaroo", "owl", "dolphin", "squirrel", "bat", "camel", "frog", "shark",
    "honeybee|bee", "polar bear", "raccoon", "horse", "snail", "eagle|bald eagle", "chicken|hen", "cat|house cat", "dog", "salmon", "spider", "turtle|tortoise", "wolf"],
  food: ["pizza", "banana", "popcorn", "pancake", "taco", "ice cream", "sushi", "watermelon", "coffee", "chocolate", "spaghetti|pasta", "cheese",
    "egg", "carrot", "hamburger|burger|cheeseburger", "bread", "apple", "peanut butter", "pickle", "doughnut|donut", "soup", "lemon", "potato chips|chips|crisps"],
  thing: ["toothbrush", "umbrella", "pillow", "candle", "headphones", "scissors", "mirror", "refrigerator|fridge", "toaster", "key", "wallet", "sock",
    "guitar", "piano", "keyboard|computer keyboard", "cane|white cane", "telephone|phone|cell phone|smartphone", "clock", "chair", "backpack", "spoon", "blanket", "door", "ladder"],
  vehicle: ["bicycle|bike", "school bus|bus", "submarine", "helicopter", "snowmobile", "canoe|kayak", "train", "skateboard", "rocket", "tractor", "motorcycle", "hot air balloon", "taxi|cab"],
  place: ["library", "beach", "airport", "hospital", "volcano", "the moon|moon", "desert", "zoo", "bakery", "lighthouse", "cave", "igloo", "museum", "swimming pool|pool"],
};
const CAT_WORDS = { animal: "an animal", food: "something to eat or drink", thing: "an everyday thing", vehicle: "a way to get around", place: "a place" };
const CAT_ALIASES = { animals: "animal", food: "food", foods: "food", drink: "food", object: "thing", objects: "thing", things: "thing", vehicle: "vehicle", vehicles: "vehicle", place: "place", places: "place" };
const norm = (s) => low(s).replace(/['\u2019]/g, "").replace(/[^a-z0-9 ]+/g, " ")
  .replace(/^\s*(?:(?:i think|i guess|i bet|my guess is|my guess|guess|maybe|perhaps|how about|what about|so|ok|okay|oh)\s+)*(?:is it|its|it is|could it be|would it be|is that)?\b/g, "")
  .replace(/\b(a|an|the|some)\b/g, " ").replace(/\s+/g, " ").trim();
const forms = (w) => new Set([w, w.replace(/(?<=..)s$/, ""), w.replace(/(?<=..)es$/, "")]);
const sameThing = (a, b) => { const fb = forms(b); return [...forms(a)].some((x) => fb.has(x)); };
export class TwentyQ {
  constructor(store, { rand = Math.random, now = () => Date.now(), maxQuestions = 20, idleMs = 7 * 86_400_000, wakeMs = 15 * 60_000, keep = null } = {}) {
    Object.assign(this, { store, rand, now, max: maxQuestions, idleMs, wakeMs, keep });
    this.games = keep?.load() ?? new Map(); // chan -> { secret, names, cat, asked, by, at, final }
  }
  #p(nick) {
    const s = this.store.state.twentyq;
    const k = low(nick);
    s[k] ??= { nick, wins: 0 };
    s[k].nick = nick;
    return s[k];
  }
  game(chan) {
    const g = this.games.get(low(chan));
    if (g && this.now() - g.at > this.idleMs) { this.games.delete(low(chan)); return null; }
    return g ?? null;
  }
  // being played now, not just waiting for someone to come back to it
  awake(chan) { const g = this.game(chan); return Boolean(g && this.now() - g.at < this.wakeMs); }
  tick() { this.keep?.save(this.games); }
  // the secret, for keeping it out of the bot's lines while a game runs
  secretNames(chan) { return this.game(chan)?.names ?? []; }
  start({ chan, by, category }) {
    const g0 = this.game(chan);
    if (g0) { g0.at = this.now(); return { ok: false, message: `${this.#status(g0)} Ask away.` }; }
    const want = CAT_ALIASES[low(category).trim()] ?? (THINGS[low(category).trim()] ? low(category).trim() : "");
    if (low(category).trim() && !want) return { ok: false, message: `I don't have that category. There's ${Object.keys(THINGS).join(", ")}, or leave it out and I'll pick.` };
    const cat = want || pickOne(Object.keys(THINGS), this.rand);
    const names = pickOne(THINGS[cat], this.rand).split("|");
    this.games.set(low(chan), { secret: names[0], names, cat, asked: 0, by, at: this.now(), final: false });
    return { ok: true, message: `I'm thinking of ${CAT_WORDS[cat]}. Ask yes or no questions to work out what it is; you have ${this.max}, and guessing counts as one.` };
  }
  #status(g) {
    return `20 Questions is on: ${CAT_WORDS[g.cat]}, ${plural(g.asked, "question")} asked, ${g.final ? "one final guess left" : `${this.max - g.asked} to go`}.`;
  }
  status(chan) {
    const g = this.game(chan);
    return { ok: Boolean(g), message: g ? this.#status(g) : "No game of 20 Questions is running." };
  }
  ask({ chan, nick, question }) {
    const g = this.game(chan);
    if (!g) return { ok: false, message: "No game of 20 Questions is running. Start one first." };
    if (g.final) return { ok: false, message: `That was all ${this.max} questions; only a guess is left. If this was a guess, check it as one.` };
    g.asked++;
    g.at = this.now();
    if (g.asked >= this.max) g.final = true;
    const count = g.final ? `That was question ${g.asked}, the last one: one final guess for the win.` : `Question ${g.asked} of ${this.max}.`;
    return { ok: true, secret: g.secret, count,
      message: `The secret is "${g.secret}" (${CAT_WORDS[g.cat]}). Never say it or spell it out, and don't give hints unless they ask for one. ` +
        `${nick} asked: "${String(question ?? "").slice(0, 200)}". Answer that honestly, as it's true of the secret: yes, no, sometimes, or "not really", with a few words of your own if you like. ` +
        `Include this word for word: "${count}" If they were naming one specific thing, that's a guess: check it with twenty_q_guess instead (and don't count it twice).` };
  }
  guess({ chan, nick, guess, accept = false }) {
    const g = this.game(chan);
    if (!g) return { ok: false, message: "No game of 20 Questions is running." };
    const said = norm(guess);
    if (!said) return { ok: false, message: "What's the guess?" };
    const hit = accept || g.names.some((n) => sameThing(said, norm(n)));
    g.at = this.now();
    if (hit) {
      this.games.delete(low(chan));
      const p = this.#p(nick);
      p.wins++;
      this.store.save();
      return { ok: true, won: true, message: `Yes! It was ${g.secret}. ${nick} got it after ${plural(Math.min(g.asked + 1, this.max), "question")}. ${nick} has won ${plural(p.wins, "game")} of 20 Questions.` };
    }
    g.asked++;
    if (g.final || g.asked >= this.max) {
      this.games.delete(low(chan));
      return { ok: true, lost: true, message: `No, not ${String(guess).trim().replace(/[?.!]+$/, "")}. That's all ${this.max} questions: it was ${g.secret}. Better luck next time.` };
    }
    return { ok: true, message: `No, it's not ${String(guess).trim().replace(/^(is it|it's)\s+/i, "").replace(/[?.!]+$/, "")}. That was question ${g.asked} of ${this.max}.`,
      note: "If their guess means exactly the secret under another name, call twenty_q_guess again with accept true; otherwise tell them no." };
  }
  stop(chan) {
    const g = this.game(chan);
    if (!g) return { ok: false, message: "No game of 20 Questions is running." };
    this.games.delete(low(chan));
    return { ok: true, message: `20 Questions stopped after ${plural(g.asked, "question")}. It was ${g.secret}.` };
  }
  scores() {
    const ps = Object.values(this.store.state.twentyq).filter((p) => p.wins);
    if (!ps.length) return { ok: true, message: "Nobody has won 20 Questions yet." };
    return { ok: true, message: `20 Questions wins: ${ps.sort((a, b) => b.wins - a.wins).slice(0, 5).map((p, i) => `${i + 1}. ${p.nick} ${p.wins}`).join(", ")}.` };
  }
}

export function makeParlor({ file, rand, now, bomb = {}, roulette = {}, twentyq = {} } = {}) {
  const store = new Store(file);
  const opts = (o) => ({ ...(rand ? { rand } : {}), ...(now ? { now } : {}), ...o });
  return {
    store,
    bomb: new Bombs(store, opts(bomb)),
    roulette: new Roulette(store, opts(roulette)),
    twentyq: new TwentyQ(store, opts(twentyq)),
    forget(nick) {
      const k = low(nick), s = store.state, parts = [];
      if (s.bomb[k]) { delete s.bomb[k]; parts.push("bomb stats"); }
      if (s.roulette[k]) { delete s.roulette[k]; parts.push("roulette stats"); }
      if (s.twentyq[k]) { delete s.twentyq[k]; parts.push("20 Questions wins"); }
      if (s.bombKick?.players?.[k]) { delete s.bombKick.players[k]; parts.push("bomb kick setting"); }
      if (parts.length) store.save();
      return parts.join(", ");
    },
  };
}
