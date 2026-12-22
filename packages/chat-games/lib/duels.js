// Duels between two people. Plain sentences only, for screen readers.
// Quick draw: one challenges (duel nick), the other accepts; the bot calls "Ready... steady..." and,
// after a random wait, "DRAW!". The first to say draw (or bang) after that wins; anyone who draws
// early shoots their own foot and loses.
// Bomb duel: a bomb between two people. They take turns cutting a wire; a dud hands the bomb to the
// other one. One wire defuses it (whoever cuts it wins), one sets it off (whoever cuts it loses), and
// taking too long on your turn sets it off in your hands.
// tick() returns the lines to post on time ([{ chan, text, live, boom }]): live ones (Steady, DRAW) go out
// plainly and at once; the rest end a duel and can be told in the bot's voice.
import fs from "node:fs";
import path from "node:path";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const cleanNick = (s) => String(s ?? "").replace(/[\u0000-\u001f]/g, "").trim().replace(/^@/, "").replace(/[.!?,:;]+$/, "").slice(0, 30);
const pickOne = (list, rand) => list[Math.floor(rand() * list.length)];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const WIRES = ["red", "blue", "green", "yellow", "white", "black", "orange", "purple"];
const shuffle = (xs, rand) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export class Duels {
  constructor({ file, rand = Math.random, now = () => Date.now(), acceptMs = 90_000, drawMinMs = 2_000, drawMaxMs = 6_000, drawWindowMs = 20_000, steadyMs = 2_000,
    turnMs = 35_000, keepMs = 3 * 86_400_000, wakeMs = 10 * 60_000, keep = null, cooldownMs = 30_000, cmd = "`" } = {}) {
    Object.assign(this, { file, rand, now, acceptMs, drawMinMs, drawMaxMs, drawWindowMs, steadyMs, turnMs, keepMs, wakeMs, keep, cooldownMs, cmd });
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.quickdraw ??= {};
    this.state.bombduel ??= {};
    this.live = keep?.load() ?? new Map(); // chan -> a duel
    // (a quick draw can't carry on across a restart; challenges and bomb duels can)
    for (const [k, d] of this.live) if (d.kind === "quick" && d.stage !== "invite") this.live.delete(k);
    this.state.waiting ??= []; // challenges nobody's answered yet: they keep, and don't hold anything up
    this.last = new Map();
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  #qd(nick) { const s = this.state.quickdraw, k = low(nick); s[k] ??= { nick, wins: 0, losses: 0, early: 0, fastest: null }; s[k].nick = nick; return s[k]; }
  #bd(nick) { const s = this.state.bombduel, k = low(nick); s[k] ??= { nick, wins: 0, losses: 0, wires: 0 }; s[k].nick = nick; return s[k]; }
  get(chan) { return this.live.get(low(chan)) ?? null; }
  // going on right now (not a bomb duel that's waiting for someone to come back)
  awake(chan) { const d = this.get(chan); return Boolean(d && !(d.slow && this.now() - d.slow > this.wakeMs)); }
  #waiting(chan, nick) { return this.state.waiting.findLast((d) => low(d.chan) === low(chan) && low(d.b) === low(nick)) ?? null; }
  // the clock stands still while the bot is telling a move: the invite, the countdown to DRAW (never
  // DRAW itself, which is a reaction test) and a bomb duel's turn
  shift(chan, ms) {
    const d = this.get(chan);
    if (!d || !(ms > 0)) return;
    if (d.stage === "invite" || (d.kind === "bomb" && d.stage === "live")) d.deadline += ms;
    if (d.kind === "quick" && d.stage === "steady") { if (d.steadyAt) d.steadyAt += ms; if (d.drawWhen) d.drawWhen += ms; }
    if (d.kind === "bomb" && d.botAt) d.botAt += ms;
  }
  // a challenge not yet answered can be called off by either side; once it's on, it's on
  cancel(chan, nick) {
    const d = this.get(chan), mine = (x) => [low(x.a), low(x.b)].includes(low(nick));
    if (!d || !mine(d)) {
      const i = this.state.waiting.findIndex((x) => low(x.chan) === low(chan) && mine(x));
      if (i < 0) return null;
      const [x] = this.state.waiting.splice(i, 1);
      this.save();
      return { ok: true, message: `${nick} calls off the ${x.kind === "bomb" ? "bomb duel" : "duel"} between ${x.a} and ${x.b}.` };
    }
    if (d.slow) { this.live.delete(low(chan)); return { ok: true, message: `${nick} calls off the bomb duel between ${d.a} and ${d.b}. Nobody wins.` }; }
    if (d.stage !== "invite") return { ok: false, quiet: true, message: `No backing out now, ${nick}: the ${d.kind === "bomb" ? "bomb duel" : "duel"} is on.` };
    this.live.delete(low(chan));
    return { ok: true, message: `${nick} calls off the ${d.kind === "bomb" ? "bomb duel" : "duel"} between ${d.a} and ${d.b}.` };
  }
  // in the duel and it's live: what their plain words mean right now
  role(chan, nick) {
    const d = this.get(chan);
    if (!d || (d.stage !== "invite" && ![low(d.a), low(d.b)].includes(low(nick)))) return this.#waiting(chan, nick) && !d ? "invited" : null;
    const me = low(nick);
    if (d.stage === "invite" && low(d.b) === me) return "invited";
    if (d.kind === "quick" && (d.stage === "steady" || d.stage === "live") && (low(d.a) === me || low(d.b) === me)) return "drawing";
    if (d.kind === "bomb" && d.stage === "live" && (low(d.holder) === me || (d.slow && [low(d.a), low(d.b)].includes(me)))) return "cutting";
    return null;
  }

  challenge({ chan, from, target, kind = "quick", botNick, present }) {
    const t = cleanNick(target);
    const name = kind === "bomb" ? "bomb duel" : "duel";
    if (!t) return { ok: false, quiet: true, message: `Duel whom? Say ${this.cmd}duel and a nick${kind === "quick" ? `, or ${this.cmd}duel bomb and a nick` : ""}.` };
    if (low(t) === low(from) || /^(me|myself)$/i.test(t)) return { ok: false, quiet: true, message: "You can't duel yourself. Well, you can, but you'd lose." };
    const vsBot = Boolean(botNick && low(t) === low(botNick));
    if (!vsBot && present && !present(t)) return { ok: false, quiet: true, message: `${t} hasn't said anything here lately.` };
    const old = this.get(chan);
    if (old && old.slow && !this.awake(chan)) return { ok: false, quiet: true, message: `${old.a} and ${old.b} left a bomb duel unfinished here, ${old.holder}'s cut: ${andList(old.wires.filter((w) => !old.cut.includes(w)))}. ${this.cmd}cut one, or either of them can ${this.cmd}stop it.` };
    if (old) return { ok: false, quiet: true, message: `There's already a ${old.kind === "bomb" ? "bomb duel" : "duel"} going here, ${old.a} against ${old.b}.` };
    const wait = this.cooldownMs - (this.now() - (this.last.get(low(from)) ?? -Infinity));
    if (wait > 0) return { ok: false, quiet: true, message: `${from}, catch your breath first. ${Math.ceil(wait / 1000)} seconds.` };
    this.last.set(low(from), this.now());
    this.live.set(low(chan), { kind, chan, a: from, b: vsBot ? botNick : t, stage: "invite", deadline: this.now() + this.acceptMs, ...(vsBot ? { bot: botNick } : {}) });
    // the bot always accepts, at once, and plays its own side (tick)
    if (vsBot) {
      const r = this.answer({ chan, nick: botNick, yes: true });
      return { ok: true, vsBot: true, message: `${from} challenges me to a ${name}, and I accept! ${r.message.replace(/^\S+ accepts! /, "")}` };
    }
    const how = kind === "bomb"
      ? `How it works: take turns cutting a wire by saying its colour. One defuses it and wins, one sets it off and loses, the rest pass it over.`
      : "How it works: I say Ready, then Steady, then DRAW. The first to say draw after DRAW wins. Say it before DRAW and you shoot your own foot.";
    return { ok: true, message: `${from} challenges ${t} to a ${name}! ${how} ${t}, say accept (or decline). No rush: it keeps for ${Math.round(this.keepMs / 86_400_000)} days.` };
  }
  answer({ chan, nick, yes, present }) {
    let d = this.get(chan);
    if (!d || (d.stage === "invite" && low(d.b) !== low(nick))) {
      const w = this.#waiting(chan, nick);
      if (w && d) return { ok: false, quiet: true, message: `Let them finish first, ${nick}. ${w.a}'s challenge keeps.` };
      if (w && yes && w.kind === "quick" && present && !present(w.a)) return { ok: false, quiet: true, message: `${w.a} isn't around to shoot at right now, ${nick}. The challenge keeps: accept when you're both here.` };
      if (w) { this.state.waiting.splice(this.state.waiting.indexOf(w), 1); this.save(); this.live.set(low(chan), d = w); }
    }
    if (!d || d.stage !== "invite" || low(d.b) !== low(nick)) return { ok: false, quiet: true, message: "Nobody has challenged you to a duel." };
    if (!yes) { this.live.delete(low(chan)); return { ok: true, message: `${d.b} declines. ${d.a} will have to find someone braver.` }; }
    if (d.kind === "quick") {
      Object.assign(d, { stage: "steady", at: this.now(), steadyAt: this.now() + this.steadyMs, drawAt: null, deadline: null });
      return { ok: true, message: `${d.b} accepts! ${d.a} and ${d.b}, back to back. Wait for DRAW, then say draw. Draw early and you shoot your own foot. Ready...` };
    }
    const n = 5 + Math.floor(this.rand() * 3);
    const wires = shuffle(WIRES, this.rand).slice(0, n);
    const order = shuffle(wires, this.rand);
    const holder = this.rand() < 0.5 ? d.a : d.b;
    Object.assign(d, { stage: "live", wires, cut: [], good: order[0], bad: order[1], holder, deadline: this.now() + this.turnMs });
    return { ok: true, message: `${d.b} accepts! The bomb has ${n} wires: ${andList(wires)}. One defuses it, one sets it off, and the rest hand it over. ` +
      `${holder} goes first: cut one by saying its colour.` };
  }

  // quick draw: "draw" or "bang"
  draw({ chan, nick }) {
    const d = this.get(chan);
    if (!d || d.kind !== "quick" || !["steady", "live"].includes(d.stage) || ![low(d.a), low(d.b)].includes(low(nick))) return null;
    const me = nick, them = low(nick) === low(d.a) ? d.b : d.a;
    this.live.delete(low(chan));
    if (d.stage === "steady") {
      this.#qd(me).early++; this.#qd(me).losses++; this.#qd(them).wins++;
      this.save();
      return { ok: true, message: `${me} draws too early and shoots their own foot! ${them} wins without firing a shot.` };
    }
    const ms = this.now() - d.drawAt;
    const w = this.#qd(me);
    w.wins++; this.#qd(them).losses++;
    const best = w.fastest == null || ms < w.fastest;
    if (best) w.fastest = ms;
    this.save();
    return { ok: true, message: `Bang! ${me} is quicker, in ${(ms / 1000).toFixed(2)} seconds, and ${them} goes down in a heap.${best && w.wins > 1 ? ` ${me}'s fastest draw yet!` : ""} ${me} has won ${plural(w.wins, "duel")}.` };
  }

  // bomb duel: the holder cuts a wire
  cut({ chan, nick, color }) {
    const d = this.get(chan);
    if (!d || d.kind !== "bomb" || d.stage !== "live") return null;
    if (d.slow && low(nick) !== low(d.holder) && [low(d.a), low(d.b)].includes(low(nick))) d.holder = nick; // they've been gone a while: the turn can be taken
    if (low(nick) !== low(d.holder)) return { ok: false, quiet: true, message: `It's ${d.holder}'s turn, ${nick}.` };
    const c = low(String(color ?? "").trim().replace(/^(?:cut\s+)?(?:the\s+)?/i, "").replace(/[.!?]+$/, "").replace(/\s+(wire|one)$/i, ""));
    const left = d.wires.filter((w) => !d.cut.includes(w));
    if (!d.wires.includes(c) || d.cut.includes(c)) return { ok: false, quiet: true, message: `Wires left: ${andList(left)}.` };
    d.cut.push(c);
    const me = d.holder, them = low(me) === low(d.a) ? d.b : d.a;
    this.#bd(me).wires++;
    if (c === d.good) return this.#end(d, me, them, `${me} cuts the ${c} wire, and the bomb goes quiet. Defused! ${me} wins the bomb duel against ${them}.`);
    if (c === d.bad) return this.#end(d, them, me, `${me} cuts the ${c} wire. BOOM! ${them} wins the bomb duel.`, me);
    d.holder = them; d.slow = null;
    d.deadline = this.now() + this.turnMs;
    this.save();
    return { ok: true, message: `${me} cuts the ${c} wire. Nothing. The bomb goes to ${them}: ${andList(d.wires.filter((w) => !d.cut.includes(w)))} left. Your cut, ${them}.` };
  }
  #end(d, winner, loser, message, blownUp = null) {
    this.live.delete(low(d.chan));
    this.#bd(winner).wins++;
    this.#bd(loser).losses++;
    this.save();
    return { ok: true, message: `${message} ${winner} has won ${plural(this.#bd(winner).wins, "bomb duel")}.`, ...(blownUp ? { boom: blownUp } : {}) };
  }

  tick() {
    const now = this.now(), posts = [];
    for (const [k, d] of this.live) {
      // the bot's own side: it draws a second or two after DRAW, never early; on a bomb, it cuts a
      // wire blind after a few seconds' thought. A dud is plain (the duel goes on); an end is told.
      if (d.bot && d.kind === "quick" && d.stage === "live") {
        d.botAt ??= d.drawAt + 900 + this.rand() * 1600;
        if (now >= d.botAt) { const r = this.draw({ chan: d.chan, nick: d.bot }); if (r) posts.push({ chan: d.chan, text: r.message, bot: true }); continue; }
      }
      if (d.bot && d.kind === "bomb" && d.stage === "live" && low(d.holder) === low(d.bot) && now <= d.deadline) {
        if (!d.botAt) { d.botAt = now + 3000 + this.rand() * 4000; continue; }
        if (now >= d.botAt) {
          d.botAt = null;
          const left = d.wires.filter((w) => !d.cut.includes(w));
          const r = this.cut({ chan: d.chan, nick: d.bot, color: pickOne(left, this.rand) });
          if (r?.ok) posts.push({ chan: d.chan, text: r.message, bot: true, live: Boolean(this.get(d.chan)), ...(r.boom && low(r.boom) !== low(d.bot) ? { boom: r.boom } : {}) });
          continue;
        }
      }
      if (d.stage === "invite" && now > d.deadline) { 
        this.live.delete(k); // out of the way, still open to answer
        this.state.waiting = [...this.state.waiting.filter((x) => !(low(x.chan) === low(d.chan) && low(x.a) === low(d.a) && low(x.b) === low(d.b))), { ...d, at: now }].slice(-20);
        this.save();
        continue;
      }
      if (d.kind === "quick") {
        if (d.stage === "steady" && d.steadyAt && now >= d.steadyAt) {
          d.steadyAt = null;
          d.drawWhen = now + this.drawMinMs + this.rand() * (this.drawMaxMs - this.drawMinMs);
          posts.push({ chan: d.chan, text: "Steady...", live: true });
        } else if (d.stage === "steady" && d.drawWhen && now >= d.drawWhen) {
          Object.assign(d, { stage: "live", drawAt: now, deadline: now + this.drawWindowMs });
          posts.push({ chan: d.chan, text: "DRAW!", live: true });
        } else if (d.stage === "live" && now > d.deadline) {
          this.live.delete(k);
          posts.push({ chan: d.chan, text: `Nobody fires. ${d.a} and ${d.b} stand there until it gets awkward, then go home.` });
        }
      } else if (d.stage === "live" && now > d.deadline) {
        // nobody loses for being away: it waits, and either of them can pick it up
        const me = d.holder, them = low(me) === low(d.a) ? d.b : d.a;
        if (!d.slow) {
          d.slow = now;
          posts.push({ chan: d.chan, text: `${me} freezes with the cutters in hand, so the bomb waits. ${me} can cut any time, or ${them} can take the turn: ${andList(d.wires.filter((w) => !d.cut.includes(w)))} left.` });
        } else if (now - d.slow > this.keepMs) this.live.delete(k);
      }
    }
    if (this.state.waiting.some((d) => now - d.at > this.keepMs)) { this.state.waiting = this.state.waiting.filter((d) => now - d.at <= this.keepMs); this.save(); }
    this.keep?.save(this.live);
    return posts;
  }

  stats(nick) {
    const q = this.state.quickdraw[low(cleanNick(nick))], b = this.state.bombduel[low(cleanNick(nick))];
    if (!q && !b) return { ok: true, message: `${cleanNick(nick)} hasn't duelled yet.` };
    const parts = [];
    if (q) parts.push(`quick draw: ${q.wins} won, ${q.losses} lost${q.early ? `, ${q.early} early` : ""}${q.fastest != null ? `, fastest ${(q.fastest / 1000).toFixed(2)} seconds` : ""}`);
    if (b) parts.push(`bomb duels: ${b.wins} won, ${b.losses} lost`);
    return { ok: true, message: `${(q ?? b).nick}: ${parts.join("; ")}.` };
  }
  forget(nick) {
    const k = low(nick);
    const had = Boolean(this.state.quickdraw[k] || this.state.bombduel[k]);
    delete this.state.quickdraw[k]; delete this.state.bombduel[k];
    this.state.waiting = this.state.waiting.filter((d) => ![low(d.a), low(d.b)].includes(k));
    for (const [c, d] of this.live) if ([low(d.a), low(d.b)].includes(k)) this.live.delete(c);
    this.save();
    return had ? "duel stats" : "";
  }
}
