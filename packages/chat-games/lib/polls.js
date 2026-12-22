// Channel polls: one open poll per channel, people vote by number (or option text),
// one vote each (changeable), results on demand or when it closes.
import fs from "node:fs";
import path from "node:path";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const oneLine = (s, max) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

// choices that are numbers themselves get letters, so "3" can only mean the choice that says 3
const lettered = (p) => p.options.some((o) => /^\d+$/.test(o));
const label = (p, i) => (lettered(p) ? "ABCDEFGH"[i] : String(i + 1));

export class Polls {
  constructor({ file, now = () => Date.now() } = {}) {
    this.file = file;
    this.now = now;
    try { this.polls = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.polls = {}; }
  }
  #save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.polls, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  // a forgotten nick: their votes come out of every poll (open or closed), and a poll they started is "someone's"
  forget(nick) {
    const k = low(nick);
    let had = false;
    for (const p of Object.values(this.polls)) {
      if (p.votes && Object.hasOwn(p.votes, k)) { delete p.votes[k]; had = true; }
      if (low(p.by) === k) { p.by = "someone"; had = true; }
    }
    if (had && this.file) this.#save();
    return had ? "poll votes" : "";
  }
  open(chan) {
    const p = this.polls[low(chan)];
    return p && !p.closed ? p : null;
  }
  start({ chan, by, question, options, minutes = 10 }) {
    if (this.open(chan)) return { ok: false, message: `There's already a poll running: ${this.open(chan).question} Close it first.` };
    const q = oneLine(question, 200);
    const opts = (Array.isArray(options) ? options : String(options ?? "").split(/\s*[,/|]\s*/)).map((o) => oneLine(o, 60)).filter(Boolean);
    if (q.length < 3) return { ok: false, message: "What's the question?" };
    if (opts.length < 2 || opts.length > 8) return { ok: false, message: "A poll needs 2 to 8 options." };
    const mins = Math.min(Math.max(Number(minutes) || 10, 1), 24 * 60);
    this.polls[low(chan)] = { chan, by, question: q, options: opts, votes: {}, openedAt: this.now(), closesAt: this.now() + mins * 60_000 };
    this.#save();
    return { ok: true, message: `Poll by ${by}: ${q} ${opts.map((o, i) => `${label({ options: opts }, i)}) ${o}`).join("  ")}. Vote with the ${lettered({ options: opts }) ? "letter" : "number"}. Closes in ${mins} minute${mins === 1 ? "" : "s"}.` };
  }
  // Which option a line votes for, or -1.
  choiceFor(chan, text) {
    const p = this.open(chan);
    if (!p) return -1;
    const t = String(text ?? "").trim().replace(/^(?:vote|i vote|my vote|option)\b\s*:?\s*/i, "").replace(/[.!]+$/, "");
    if (lettered(p)) {
      const i = /^[a-h]$/i.test(t) ? "abcdefgh".indexOf(t.toLowerCase()) : -1;
      if (i >= 0 && i < p.options.length) return i;
    } else if (/^\d+$/.test(t)) {
      const n = Number(t);
      return n >= 1 && n <= p.options.length ? n - 1 : -1;
    }
    return p.options.findIndex((o) => low(o) === low(t));
  }
  looksLikeVote(chan, text) {
    return this.choiceFor(chan, text) >= 0;
  }
  vote({ chan, nick, choice }) {
    const p = this.open(chan);
    if (!p) return { ok: false, message: "There's no poll running." };
    const idx = this.choiceFor(chan, String(choice));
    if (idx < 0) return { ok: false, message: `Vote with a ${lettered(p) ? "letter" : "number"} from ${label(p, 0)} to ${label(p, p.options.length - 1)}.` };
    const prev = p.votes[low(nick)];
    p.votes[low(nick)] = idx;
    this.#save();
    return { ok: true, message: prev === undefined ? `${nick} votes ${label(p, idx)}) ${p.options[idx]}.` : prev === idx ? `${nick} already voted for that.` : `${nick} changed their vote to ${label(p, idx)}) ${p.options[idx]}.` };
  }
  results(chan, { final = false } = {}) {
    const p = this.polls[low(chan)];
    if (!p) return { ok: false, message: "No poll here yet." };
    const counts = p.options.map(() => 0);
    for (const i of Object.values(p.votes)) counts[i]++;
    const total = counts.reduce((a, b) => a + b, 0);
    const order = counts.map((c, i) => [c, i]).sort((a, b) => b[0] - a[0]);
    const lines = order.map(([c, i]) => `${p.options[i]} ${c}`).join(", ");
    const top = order[0][0];
    const winners = order.filter(([c]) => c === top && c > 0).map(([, i]) => p.options[i]);
    const head = final || p.closed ? `Poll closed: ${p.question}` : `Poll so far: ${p.question}`;
    const verdict = !total ? "No votes." : winners.length > 1 ? `Tie between ${winners.join(" and ")}.` : `${winners[0]} wins.`;
    return { ok: true, message: `${head} ${lines} (${total} vote${total === 1 ? "" : "s"}). ${final || p.closed ? verdict : ""}`.trim() };
  }
  close({ chan, nick, isAdmin = false }) {
    const p = this.open(chan);
    if (!p) return { ok: false, message: "There's no poll running." };
    if (!isAdmin && low(p.by) !== low(nick)) return { ok: false, message: `Only ${p.by} or an owner can close this poll early.` };
    p.closed = true;
    this.#save();
    return this.results(chan, { final: true });
  }
  // Polls whose time ran out: close them and return their final results (for announcing).
  expire() {
    const done = [];
    for (const p of Object.values(this.polls)) {
      if (!p.closed && this.now() >= p.closesAt) {
        p.closed = true;
        done.push({ chan: p.chan, message: this.results(p.chan, { final: true }).message });
      }
    }
    if (done.length) this.#save();
    return done;
  }
}
