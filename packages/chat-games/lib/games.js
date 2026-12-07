// Chat games: fair randomness (dice, coins, picks, numbers) and channel trivia whose
// answers and scores live in the plugin, not the model's memory, so scores survive /new and
// points always go to whoever actually answered.
import fs from "node:fs";
import path from "node:path";
import { randomInt } from "node:crypto";

const low = (s) => String(s ?? "").toLowerCase();

// ---------------- randomness ----------------
export function roll(spec, rand = randomInt) {
  const s = String(spec ?? "").trim().toLowerCase();
  if (!s || /^(coin|flip|coin ?flip|heads or tails)$/.test(s)) return { ok: true, text: `Coin flip: ${rand(0, 2) ? "heads" : "tails"}.` };
  const range = s.match(/^(?:number\s+)?(-?\d+)\s*(?:-|to|\.\.)\s*(-?\d+)$/);
  if (range) {
    let [a, b] = [Number(range[1]), Number(range[2])];
    if (a > b) [a, b] = [b, a];
    if (b - a > 1e12) return { ok: false, text: "That range is too big." };
    return { ok: true, text: `Random number from ${a} to ${b}: ${a + rand(0, b - a + 1)}.` };
  }
  const terms = s.replace(/\s+/g, "").match(/^([+-]?(\d*)d(\d+)|[+-]?\d+)([+-](\d*)d(\d+)|[+-]\d+)*$/) ? s.replace(/\s+/g, "") : null;
  if (!terms) return { ok: false, text: 'Try dice like "2d6+3", "d20", a range like "1-100", or "coin".' };
  let total = 0, dice = 0;
  const shown = [];
  for (const m of terms.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)) {
    const sign = m[1] === "-" ? -1 : 1;
    if (m[3]) {
      const n = Number(m[2] || 1), sides = Number(m[3]);
      if (n < 1 || n > 100 || sides < 2 || sides > 1000) return { ok: false, text: "Keep it to 100 dice of up to 1000 sides." };
      dice += n;
      if (dice > 100) return { ok: false, text: "Keep it to 100 dice of up to 1000 sides." };
      const rolls = Array.from({ length: n }, () => 1 + rand(0, sides));
      total += sign * rolls.reduce((a, b) => a + b, 0);
      shown.push(`${sign < 0 ? "minus " : ""}${n}d${sides} [${rolls.join(", ")}]`);
    } else {
      total += sign * Number(m[4]);
      shown.push(`${sign < 0 ? "minus" : "plus"} ${m[4]}`);
    }
  }
  return { ok: true, text: `Rolled ${terms}: ${shown.join(", ")}, total ${total}.` };
}

export function pick(options, count = 1, rand = randomInt) {
  const items = (Array.isArray(options) ? options : String(options ?? "").split(/\s*(?:,|\bor\b|\|)\s*/i))
    .map((x) => String(x).trim()).filter(Boolean).slice(0, 100);
  if (items.length < 2) return { ok: false, text: "Give me at least two things to pick from." };
  const n = Math.max(1, Math.min(Number(count) || 1, items.length));
  const pool = [...items], chosen = [];
  while (chosen.length < n) chosen.push(pool.splice(rand(0, pool.length), 1)[0]);
  return { ok: true, text: n === 1 ? `Picked: ${chosen[0]}.` : `Picked ${n}: ${chosen.join(", ")}.` };
}

// ---------------- trivia ----------------
const ENTITIES = { quot: '"', amp: "&", lt: "<", gt: ">", apos: "'", eacute: "é", ouml: "ö", uuml: "ü", auml: "ä", ntilde: "ñ", shy: "", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', hellip: "...", deg: "°", pi: "π" };
export const decodeHtml = (s) =>
  String(s ?? "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);

const norm = (s) => low(decodeHtml(s)).replace(/^(the|a|an)\s+/, "").replace(/[^a-z0-9]+/g, "");
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// Monday-based week key in UTC, e.g. "2026-11-30"
export const weekKey = (t) => {
  const d = new Date(t);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};

export const CATEGORIES = {
  general: 9, books: 10, film: 11, movies: 11, music: 12, tv: 14, television: 14, games: 15, "video games": 15,
  science: 17, nature: 17, computers: 18, tech: 18, math: 19, mythology: 20, sports: 21, geography: 22,
  history: 23, politics: 24, art: 25, celebrities: 26, animals: 27, vehicles: 28, cars: 28, comics: 29,
  anime: 31, cartoons: 32,
  technology: 18, computing: 18, computer: 18, gadgets: 30, maths: 19, mathematics: 19, theatre: 13, theater: 13,
  musicals: 13, "board games": 16, nature: 17, geo: 22, cartoon: 32, comic: 29, book: 10, movie: 11, sport: 21,
  animal: 27, car: 28, game: 15, "video game": 15, celebrity: 26,
};
// The names to suggest when someone asks for a category that doesn't exist.
export const CATEGORY_NAMES = "general, books, film, music, tv, games, science, computers, gadgets, math, mythology, sports, geography, history, politics, art, celebrities, animals, cars, comics, anime, cartoons, musicals, board games";

export class Trivia {
  constructor({ file, fetchImpl = globalThis.fetch, now = () => Date.now(), rand = randomInt, openMinutes = 30, guessesPerPerson = 2, defaultChan = "#default" } = {}) {
    this.defaultChan = low(defaultChan);
    this.cur = this.defaultChan;
    this.guessesPerPerson = guessesPerPerson;
    this.file = file;
    this.fetch = fetchImpl;
    this.now = now;
    this.rand = rand;
    this.openMs = openMinutes * 60_000;
    this.state = this.#load();
  }
  #load() {
    try {
      const j = JSON.parse(fs.readFileSync(this.file, "utf8"));
      const opens = j.opens ?? (j.open ? { [this.defaultChan]: j.open } : {});
      return { opens, players: j.players ?? {}, streak: j.streak ?? null };
    } catch {
      return { opens: {}, players: {}, streak: null };
    }
  }
  save() { this.#save(); }
  #save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  get open() { return this.state.opens[this.cur] ?? null; }
  set open(v) { if (v) this.state.opens[this.cur] = v; else delete this.state.opens[this.cur]; }
  #at(chan) { this.cur = low(chan || this.defaultChan); }

  #expire() {
    const o = this.open;
    if (o && this.now() - o.askedAt > this.openMs) {
      this.open = null;
      this.#save();
      return o;
    }
    return null;
  }
  #questionText(o) {
    return `${o.question} ${o.choices.map((c, i) => `${"ABCD"[i]}) ${c}`).join("  ")}`;
  }

  async ask({ category, difficulty, skip = false, chan } = {}) {
    this.#at(chan);
    const want = low(category).trim();
    const cat = want ? CATEGORIES[want] ?? CATEGORIES[want.replace(/s$/, "")] : undefined;
    // an unknown category gets the list, not a surprise question, and never drops an open one
    if (want && !cat) return { ok: false, message: `There's no "${category}" trivia category. Pick one of: ${CATEGORY_NAMES}. Or leave it out for anything.` };
    const stale = this.#expire();
    let skipped = "";
    if (this.open && skip) {
      const o = this.open;
      skipped = `(Skipped: the answer was ${"ABCD"[o.answerIndex]}) ${o.choices[o.answerIndex]}.) `;
      this.open = null;
      this.#save();
    }
    if (this.open)
      return { ok: false, message: `There's already an open question: ${this.#questionText(this.open)} (Say ${this.cmd ?? "`"}skip for a new one.)` };
    let url = "https://opentdb.com/api.php?amount=1&type=multiple";
    if (cat) url += `&category=${cat}`;
    if (["easy", "medium", "hard"].includes(low(difficulty))) url += `&difficulty=${low(difficulty)}`;
    let q;
    // Open Trivia DB allows one request per 5 seconds per address (response_code 5 when it's too
    // soon), so a quick skip waits and tries once more instead of failing.
    for (let attempt = 0; attempt < 2 && !q; attempt++) {
      let tooSoon = false;
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 8000);
        const res = await this.fetch(url, { signal: ctl.signal });
        clearTimeout(timer);
        const j = await res.json();
        q = j?.results?.[0];
        tooSoon = j?.response_code === 5 || res.status === 429;
      } catch { /* handled below */ }
      if (!q && tooSoon && attempt === 0) await new Promise((r) => setTimeout(r, this.retryMs ?? 5500));
      else if (!q) break;
    }
    if (!q) return { ok: false, message: "The question machine is jammed (Open Trivia DB didn't answer). Try again in a bit." };
    const answer = decodeHtml(q.correct_answer);
    const choices = [answer, ...q.incorrect_answers.map(decodeHtml)];
    for (let i = choices.length - 1; i > 0; i--) {
      const j = this.rand(0, i + 1);
      [choices[i], choices[j]] = [choices[j], choices[i]];
    }
    this.open = {
      question: decodeHtml(q.question).replace(/_{2,}/g, "blank"), choices, answerIndex: choices.indexOf(answer),
      category: decodeHtml(q.category), difficulty: q.difficulty, askedAt: this.now(), guesses: {}, ruledOut: [],
    };
    this.#save();
    return {
      ok: true,
      message:
        skipped + (stale ? `(The last question timed out; the answer was ${stale.choices[stale.answerIndex]}.) ` : "") +
        `${this.open.category}, ${q.difficulty}: ${this.#questionText(this.open)}`,
    };
  }

  check({ nick, guess, chan }) {
    this.#at(chan);
    const stale = this.#expire();
    const o = this.open;
    if (!o) return { ok: false, message: stale ? `Too slow, that question timed out. It was ${stale.choices[stale.answerIndex]}.` : "There's no open trivia question." };
    const g = String(guess ?? "").trim();
    const letter = g.match(/^\(?([abcd])\)?[.)!]?$/i);
    let idx = letter ? "abcd".indexOf(letter[1].toLowerCase()) : -1;
    if (idx < 0) {
      const ng = norm(g);
      idx = o.choices.findIndex((c) => norm(c) === ng);
      if (idx < 0 && ng.length >= 4) {
        const maxd = ng.length < 7 ? 1 : 2;
        const close = o.choices.map((c, i) => [i, lev(norm(c), ng)]).filter(([, d]) => d <= maxd).sort((a, b) => a[1] - b[1]);
        if (close.length === 1 || (close.length > 1 && close[0][1] < close[1][1])) idx = close[0][0];
      }
    }
    if (idx < 0) return { ok: false, correct: false, message: `"${g}" isn't one of the choices. Answer with A, B, C or D, or the answer itself.` };
    const k = low(nick);
    o.guesses ??= {};
    o.ruledOut ??= [];
    const used = o.guesses[k] ?? 0;
    if (used >= this.guessesPerPerson)
      return { ok: false, correct: false, message: `${nick} is out of guesses on this one. Someone else can try, or say ${this.cmd ?? "`"}skip or ${this.cmd ?? "`"}reveal.` };
    if (o.ruledOut.includes(idx))
      return { ok: false, correct: false, message: `${"ABCD"[idx]} was already ruled out. Try another letter.` };
    if (idx !== o.answerIndex) {
      o.guesses[k] = used + 1;
      o.ruledOut.push(idx);
      const left = this.guessesPerPerson - o.guesses[k];
      const open = o.choices.map((_, i) => i).filter((i) => !o.ruledOut.includes(i));
      if (open.length === 1) {
        // only the answer is left: no point in making someone "guess" it
        this.open = null;
        this.#save();
        return {
          ok: true, correct: false, revealed: true,
          message: `Wrong, ${nick}: it isn't ${"ABCD"[idx]}. That leaves only ${"ABCD"[open[0]]}) ${o.choices[open[0]]}, so that's the answer. No point this round.`,
        };
      }
      this.#save();
      const remaining = open.map((i) => "ABCD"[i]).join(", ");
      return {
        ok: true, correct: false,
        message: `Wrong, ${nick}: it isn't ${"ABCD"[idx]}. Still in play: ${remaining}. ` +
          (left > 0 ? `${nick} has ${left} more guess${left === 1 ? "" : "es"}.` : `That was ${nick}'s last guess; anyone else can try, or say ${this.cmd ?? "`"}skip or ${this.cmd ?? "`"}reveal.`),
      };
    }
    o.guesses[k] = used + 1;
    const p = (this.state.players[k] ??= { nick, points: 0, weeks: {}, bestStreak: 0, answered: 0 });
    p.nick = nick;
    p.points += 1;
    p.answered += 1;
    const wk = weekKey(this.now());
    p.weeks[wk] = (p.weeks[wk] ?? 0) + 1;
    for (const w of Object.keys(p.weeks)) if (w < weekKey(this.now() - 70 * 86_400_000)) delete p.weeks[w];
    const prev = this.state.streak;
    let broke = "";
    if (prev && low(prev.nick) === k) {
      prev.count += 1;
      prev.nick = nick;
    }
    else {
      if (prev && prev.count >= 3) broke = ` That snaps ${prev.nick}'s ${prev.count}-question streak!`;
      this.state.streak = { nick, count: 1 };
    }
    const st = this.state.streak.count;
    p.bestStreak = Math.max(p.bestStreak, st);
    this.open = null;
    this.#save();
    return {
      ok: true, correct: true,
      message: `Correct, ${nick}! The answer was ${"ABCD"[idx]}) ${o.choices[idx]}. ${nick} now has ${p.points} point${p.points === 1 ? "" : "s"}` +
        (st >= 2 ? ` and a ${st}-question streak` : "") + "." + broke,
    };
  }

  // True when a channel line looks like an answer to the open question: a lone letter A-D
  // (optionally bracketed or followed by punctuation / "?"), or text matching one of the choices.
  looksLikeAnswer(text, chan) {
    this.#at(chan);
    const o = this.open;
    if (!o || this.now() - o.askedAt > this.openMs) return false;
    const t = String(text ?? "").trim();
    if (/^(?:is it\s+|i say\s+|maybe\s+)?\(?[abcd]\)?[.!?]*$/i.test(t)) return true;
    const n = norm(t.replace(/^(?:is it|i say|maybe)\s+/i, "").replace(/[?!.]+$/, ""));
    return n.length >= 2 && o.choices.some((c) => norm(c) === n);
  }

  openIn(chan) { this.#at(chan); return Boolean(this.open); }
  // The open question, for a status line ("" when none).
  status(chan) {
    this.#at(chan);
    return this.open ? `Trivia question open: ${this.#questionText(this.open)}` : "";
  }
  reveal(chan) {
    this.#at(chan);
    const o = this.open ?? this.#expire();
    if (!o) return { ok: false, message: "There's no open trivia question." };
    this.open = null;
    this.#save();
    return { ok: true, message: `Nobody got it. The answer was ${"ABCD"[o.answerIndex]}) ${o.choices[o.answerIndex]}.` };
  }

  scores({ period = "all", nick } = {}) {
    const ps = Object.values(this.state.players);
    if (nick) {
      const p = this.state.players[low(nick)];
      if (!p) return { ok: true, message: `${nick} hasn't scored any trivia points yet.` };
      return { ok: true, message: `${p.nick}: ${p.points} all-time, ${p.weeks[weekKey(this.now())] ?? 0} this week, best streak ${p.bestStreak}.` };
    }
    const wk = weekKey(this.now());
    const score = (p) => (period === "week" ? (p.weeks[wk] ?? 0) : p.points);
    const top = ps.filter((p) => score(p) > 0).sort((a, b) => score(b) - score(a)).slice(0, 10);
    if (!top.length) return { ok: true, message: period === "week" ? "Nobody has scored this week yet." : "No trivia scores yet." };
    const s = this.state.streak;
    return {
      ok: true,
      message: `${period === "week" ? "This week" : "All-time"}: ${top.map((p) => `${p.nick} ${score(p)}`).join(", ")}.` +
        (s && s.count >= 2 ? ` Current streak: ${s.nick} with ${s.count}.` : ""),
    };
  }
}

// ---------------- 8-ball and fortunes ----------------
const EIGHT_BALL = [
  "It is certain.", "Without a doubt.", "Yes, definitely.", "You may rely on it.", "As I see it, yes.", "Most likely.",
  "Outlook good.", "Signs point to yes.", "Reply hazy, try again.", "Ask again later.", "Better not tell you now.",
  "Cannot predict now.", "Concentrate and ask again.", "Don't count on it.", "My reply is no.", "My sources say no.",
  "Outlook not so good.", "Very doubtful.",
];
const FORTUNES = [
  "A pleasant surprise is waiting for you.", "Your next typo will be legendary.", "Today is a good day to finally read the manual.",
  "Someone in this channel secretly admires your nick.", "You will soon find the setting you were looking for.",
  "Patience: the bouncer will replay what you missed.", "An unlabeled button will cross your path. Be strong.",
  "Good things come to those who /ignore wisely.", "Your coffee will be exactly the right temperature, once.",
  "A long-lost tab will be found.", "The bug you fear is a feature in disguise.", "You will be highlighted by someone unexpected.",
  "Trust your screen reader, not the screenshot.", "Fortune favors the well-commented.", "A quiet channel is a channel about to get weird.",
];
export function eightBall(rand = randomInt) { return { ok: true, text: `The magic 8-ball says: ${EIGHT_BALL[rand(0, EIGHT_BALL.length)]}` }; }
export function fortune(rand = randomInt) {
  const lucky = Array.from({ length: 3 }, () => 1 + rand(0, 60)).join(", ");
  return { ok: true, text: `Your fortune: ${FORTUNES[rand(0, FORTUNES.length)]} Lucky numbers: ${lucky}.` };
}
