// Rock paper scissors. Plain sentences only, for screen readers.
// `rps rock plays the bot on the spot (its throw is picked at random by the game, never by the model).
// `rps nick challenges someone: both send their throw to the bot in a private message (`rps rock),
// so neither sees the other's, and once both are in the result is told in the channel. A challenge
// lapses after two minutes; tick() returns what to post then ([{ chan, text }]).
import fs from "node:fs";
import path from "node:path";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const cleanNick = (s) => String(s ?? "").replace(/[\u0000-\u001f]/g, "").trim().replace(/^@/, "").replace(/[.!?,:;]+$/, "").slice(0, 30);
export const MOVES = ["rock", "paper", "scissors"];
const BEATS = { rock: "scissors", paper: "rock", scissors: "paper" };
const HOW = { rock: "rock blunts scissors", paper: "paper wraps rock", scissors: "scissors cut paper" };
const pickOne = (list, rand) => list[Math.floor(rand() * list.length)];

// "rock", "r", "Rocks!", "scizzors", "sissors", "scizers", "paper.", the emoji
export function moveOf(text) {
  const t = low(text).trim().replace(/[.!?]+$/, "");
  if (/^(?:r|rock|rocks|stone|🪨|✊)$/.test(t)) return "rock";
  if (/^(?:p|paper|papers|📄|✋)$/.test(t)) return "paper";
  // and the ways it gets spelled: scissor, sissors, scisors, scizzors, scizers
  if (/^(?:s|✂️|✂|✌️|✌)$/.test(t) || (/^s[ci][a-z]{2,8}$/.test(t) && /[sz][eo]rs?$/.test(t))) return "scissors";
  return null;
}
// a move one keystroke off ("papef", "rpck", "paer", "rokc"); null otherwise
export function nearMove(text) {
  const t = low(text).trim().replace(/[.!?]+$/, "");
  if (t.length < 3 || moveOf(t)) return moveOf(t);
  const d = (a, b) => { // edit distance, with a swap of two neighbours counting as one
    const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) m[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) m[i][j] = Math.min(m[i][j], m[i - 2][j - 2] + 1);
    }
    return m[a.length][b.length];
  };
  const hits = MOVES.filter((mv) => d(t, mv) === 1);
  return hits.length === 1 ? hits[0] : null;
}
const outcome = (x, y) => (x === y ? 0 : BEATS[x] === y ? 1 : -1);

export class Rps {
  constructor({ file, rand = Math.random, now = () => Date.now(), timeoutMs = 3 * 86_400_000, keep = null, botCooldownMs = 8_000, cmd = "`" } = {}) {
    Object.assign(this, { file, rand, now, timeoutMs, keep, botCooldownMs, cmd });
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.players ??= {};
    this.live = keep?.load() ?? new Map(); // "chan|a|b" -> { chan, a, b, picks: { nick: move }, deadline }
    this.lastBot = new Map();
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  #p(nick) { const k = low(nick); const p = (this.state.players[k] ??= { nick, played: 0, wins: 0, losses: 0, ties: 0, streak: 0, best: 0 }); p.nick = nick; return p; }
  #score(nick, r) {
    const p = this.#p(nick);
    p.played++;
    if (r > 0) { p.wins++; p.streak++; p.best = Math.max(p.best, p.streak); } else if (r < 0) { p.losses++; p.streak = 0; } else p.ties++;
    return p;
  }
  // a match waiting here (someone's own, given a nick)
  get(chan, nick = null) { return [...this.live.values()].find((g) => low(g.chan) === low(chan) && (!nick || [low(g.a), low(g.b)].includes(low(nick)))) ?? null; }
  #key(g) { return `${low(g.chan)}|${low(g.a)}|${low(g.b)}`; }
  // the match someone is in and hasn't thrown for yet (any channel)
  waitingOn(nick) {
    for (const g of this.live.values()) if ([low(g.a), low(g.b)].includes(low(nick)) && !g.picks[low(nick)]) return g;
    return null;
  }

  vsBot({ nick, text, botNick = "I" }) {
    const move = moveOf(text);
    if (!move) return { ok: false, quiet: true, message: `Rock, paper or scissors? Say ${this.cmd}rps rock, ${this.cmd}rps paper or ${this.cmd}rps scissors, or ${this.cmd}rps nick to challenge someone.` };
    const wait = this.botCooldownMs - (this.now() - (this.lastBot.get(low(nick)) ?? -Infinity));
    if (wait > 0) return { ok: false, quiet: true, message: `${nick}, one at a time: ${Math.ceil(wait / 1000)} more seconds.` };
    this.lastBot.set(low(nick), this.now());
    const mine = pickOne(MOVES, this.rand);
    const r = outcome(move, mine);
    const p = this.#score(nick, r);
    this.save();
    const head = `${nick} throws ${move}, ${botNick} throws ${mine}.`;
    const tail = r > 0 ? ` ${HOW[move][0].toUpperCase()}${HOW[move].slice(1)}: ${nick} wins!${p.streak > 1 ? ` That's ${p.streak} in a row.` : ""}`
      : r < 0 ? ` ${HOW[mine][0].toUpperCase()}${HOW[mine].slice(1)}: ${botNick} wins.` : " A tie.";
    return { ok: true, message: head + tail, result: r };
  }

  challenge({ chan, from, target, botNick, present }) {
    const t = cleanNick(target);
    if (!t) return { ok: false, quiet: true, message: `Say ${this.cmd}rps and a nick to challenge someone, or ${this.cmd}rps rock to play me.` };
    if (low(t) === low(from) || /^(me|myself)$/i.test(t)) return { ok: false, quiet: true, message: "You'd tie every time." };
    if (botNick && low(t) === low(botNick)) return { ok: false, quiet: true, message: `To play me, just throw: ${this.cmd}rps rock, paper or scissors.` };
    if (present && !present(t)) return { ok: false, quiet: true, message: `${t} hasn't said anything here lately.` };
    for (const n of [from, t]) if (this.waitingOn(n)) return { ok: false, quiet: true, message: `${n} still has a throw to send in another match. (${this.cmd}rps cancel calls one off.)` };
    const m = { chan, a: from, b: t, picks: {}, deadline: this.now() + this.timeoutMs };
    if (this.live.has(this.#key(m))) return { ok: false, quiet: true, message: `You two already have one going, ${from}.` };
    this.live.set(this.#key(m), m);
    return { ok: true, message: `${from} challenges ${t} to rock paper scissors! Both of you, send me your throw in a private message: ${this.cmd}rps rock, paper or scissors. ` +
      `No rush, it keeps for ${Math.round(this.timeoutMs / 86_400_000)} days.` };
  }

  // a throw sent privately; done is the channel result once both are in
  throw({ nick, text }) {
    const g = this.waitingOn(nick);
    if (!g) {
      const mine = [...this.live.values()].find((x) => [low(x.a), low(x.b)].includes(low(nick)));
      return mine ? { ok: false, quiet: true, message: `Your throw's already in. Waiting for ${low(nick) === low(mine.a) ? mine.b : mine.a}.` } : null;
    }
    const move = moveOf(text);
    if (!move) return { ok: false, quiet: true, message: "Rock, paper or scissors?" };
    g.picks[low(nick)] = move;
    const other = low(nick) === low(g.a) ? g.b : g.a;
    if (!g.picks[low(other)]) return { ok: true, message: `Got it: ${move}. Waiting for ${other}.` };
    this.live.delete(this.#key(g));
    const ma = g.picks[low(g.a)], mb = g.picks[low(g.b)];
    const r = outcome(ma, mb);
    const pa = this.#score(g.a, r), pb = this.#score(g.b, -r);
    this.save();
    const win = r > 0 ? [g.a, ma, pa] : r < 0 ? [g.b, mb, pb] : null;
    const text_ = `${g.a} throws ${ma}, ${g.b} throws ${mb}. ` +
      (win ? `${HOW[win[1]][0].toUpperCase()}${HOW[win[1]].slice(1)}: ${win[0]} wins!${win[2].streak > 1 ? ` That's ${win[2].streak} in a row.` : ""}` : "A tie!");
    return { ok: true, message: `Got it: ${move}. The result is in ${g.chan}.`, done: { chan: g.chan, text: text_ } };
  }

  cancel(chan, nick) {
    const g = this.get(chan, nick);
    if (!g) return null;
    this.live.delete(this.#key(g));
    return { ok: true, message: `${nick} calls off the rock paper scissors match.` };
  }

  tick() {
    const now = this.now(), posts = [];
    for (const [k, g] of this.live) {
      if (now <= g.deadline) continue;
      this.live.delete(k);
    } // (one nobody finished in days just goes, without a word)
    this.keep?.save(this.live);
    return posts;
  }

  stats(nick) {
    const p = this.state.players[low(cleanNick(nick))];
    if (!p) return { ok: true, message: `${cleanNick(nick)} hasn't played rock paper scissors yet.` };
    return { ok: true, message: `${p.nick} at rock paper scissors: ${p.wins} won, ${p.losses} lost, ${p.ties} tied${p.best > 1 ? `, best run ${p.best} wins in a row` : ""}.` };
  }
  forget(nick) {
    const k = low(nick);
    const had = Boolean(this.state.players[k]);
    delete this.state.players[k];
    for (const [m, g] of this.live) if ([low(g.a), low(g.b)].includes(k)) this.live.delete(m);
    if (had) this.save();
    return had ? "rock paper scissors stats" : "";
  }
}
