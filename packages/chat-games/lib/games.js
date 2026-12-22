// Chat games: fair randomness (dice, coins, picks, numbers) and channel trivia whose
// answers and scores live in the plugin, not the model's memory, so scores survive /new and
// points always go to whoever actually answered.
import fs from "node:fs";
import path from "node:path";
import { randomInt } from "node:crypto";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };

// ---------------- randomness ----------------
export function roll(spec, rand = randomInt) {
  let s = String(spec ?? "").trim().toLowerCase().replace(/[.!?]+$/, "");
  if (/^\d+$/.test(s) && Number(s) >= 2) s = `1-${s}`; // "20": a number from 1 to 20
  if (!s || /^(coin|flip|coin ?flip|heads or tails)$/.test(s)) return { ok: true, text: `Coin flip: ${rand(0, 2) ? "heads" : "tails"}.` };
  const range = s.match(/^(?:number\s+)?(-?\d+)\s*(?:-|to|\.\.)\s*(-?\d+)$/);
  if (range) {
    let [a, b] = [Number(range[1]), Number(range[2])];
    if (a > b) [a, b] = [b, a];
    if (b - a > 1e12) return { ok: false, text: "That range is too big." };
    return { ok: true, text: `Random number from ${a} to ${b}: ${a + rand(0, b - a + 1)}.` };
  }
  const terms = s.replace(/\s+/g, "").match(/^([+-]?(\d*)d(\d+)|[+-]?\d+)([+-](\d*)d(\d+)|[+-]\d+)*$/) ? s.replace(/\s+/g, "") : null;
  if (!terms || !/d/.test(terms)) return { ok: false, text: 'Try dice like "2d6+3", "d20", a range like "1-100", or "coin".' };
  let total = 0, dice = 0;
  const shown = [], sets = [];
  for (const m of terms.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)) {
    const sign = m[1] === "-" ? -1 : 1;
    if (m[3]) {
      const n = Number(m[2] || 1), sides = Number(m[3]);
      if (n < 1 || n > 100 || sides < 2 || sides > 1000) return { ok: false, text: "Keep it to 100 dice of up to 1000 sides." };
      dice += n;
      if (dice > 100) return { ok: false, text: "Keep it to 100 dice of up to 1000 sides." };
      const rolls = Array.from({ length: n }, () => 1 + rand(0, sides));
      total += sign * rolls.reduce((a, b) => a + b, 0);
      sets.push({ sides, rolls });
      shown.push(`${sign < 0 ? "minus " : ""}${n}d${sides} [${rolls.join(", ")}]`);
    } else {
      total += sign * Number(m[4]);
      shown.push(`${sign < 0 ? "minus" : "plus"} ${m[4]}`);
    }
  }
  return { ok: true, sets, text: `Rolled ${terms}: ${shown.join(", ")}, total ${total}.` };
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

const bareAnswer = (s) => String(s ?? "").trim().replace(/^(?:is it|i say|maybe)\s+/i, "").replace(/[?!.]+$/, "").trim();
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
  constructor({ file, fetchImpl = globalThis.fetch, now = () => Date.now(), rand = randomInt, openMinutes = 30, guessesPerPerson = 2, defaultChan = "#default", featureOn = () => true } = {}) {
    this.featureOn = featureOn;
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
      return { opens, players: j.players ?? {}, streak: j.streak ?? null, bank: j.bank ?? [], authors: j.authors ?? {} };
    } catch {
      return { opens: {}, players: {}, streak: null, bank: [], authors: {} };
    }
  }
  save() { this.#save(); }
  #save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  // a timed question's clock is kept with it, so a restart doesn't leave it open with no end
  setClock(chan, clock) {
    const o = this.state.opens[low(chan)];
    if (!o) return;
    if (clock) o.clock = clock; else delete o.clock;
    this.#save();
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
    const fromPlayers = /^(players?|mine|ours|bank|player\s+questions?|custom)$/.test(want);
    const fromLore = /^(?:lore|channel|us)$/.test(want);
    // add-ons' questions on a topic of their own ({ topics: ["australia", "aussie"] }): asked for by name, or now and then
    const topic = LORE_TRIVIA.filter((x) => x.topics?.length && (want ? x.topics.includes(want) : !difficulty));
    const fromTopic = Boolean(want) && !cat && topic.length > 0;
    if (want && !cat && !fromPlayers && !fromLore && !fromTopic) return { ok: false, message: `There's no "${category}" trivia category. Pick one of: ${[CATEGORY_NAMES, ...new Set(LORE_TRIVIA.map((x) => x.topics?.[0]).filter(Boolean))].join(", ")}, or players for ones people here wrote. Or leave it out for anything.` };
    const stale = this.#expire();
    let skipped = "";
    // what happened to the question before this one, said whether or not a new one comes
    const before = () => skipped + (stale ? `(The last question timed out; the answer was ${stale.choices[stale.answerIndex]}.) ` : "");
    if (this.open && skip) {
      const o = this.open;
      skipped = `(Skipped: the answer was ${"ABCD"[o.answerIndex]}) ${o.choices[o.answerIndex]}.) `;
      this.#stumped(o);
      this.open = null;
      this.#save();
    }
    if (this.open)
      return { ok: false, message: `There's already an open question: ${this.#questionText(this.open)} (Say ${this.cmd ?? "`"}skip for a new one.)` };
    if (stale) this.#stumped(stale);
    // the channel's own lore: when asked for, otherwise now and then (1 in 10)
    const lore = this.#lore(chan);
    if (lore.length && !this.open && (fromLore || (!cat && !difficulty && this.rand(0, 100) < 10))) return this.#askLore(lore, skipped, stale);
    if (fromLore) return { ok: false, message: "There's no channel lore trivia yet." };
    if (topic.length && !this.open && (fromTopic || (!want && this.rand(0, 100) < 10))) return this.#askLore(topic, skipped, stale);
    // a question people here wrote: always when asked for, otherwise now and then (1 in 5)
    if (this.state.bank.length && (fromPlayers || (!cat && !difficulty && this.rand(0, 100) < 20))) {
      const r = this.#askBank(skipped, stale);
      if (r) return r;
    } else if (fromPlayers) return { ok: false, message: `Nobody has written any trivia questions yet. Send me one privately: ${this.cmd ?? "`"}trivia add question | right answer | wrong | wrong | wrong.` };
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
    if (!q) return { ok: false, message: before() + "The question machine is jammed (Open Trivia DB didn't answer). Try again in a bit." };
    // other lines were heard while the question was fetched, so point back at this channel, and don't
    // write over a question somebody else opened meanwhile
    this.#at(chan);
    if (this.open) return { ok: false, message: `${before()}There's already an open question. ${this.#questionText(this.open)}` };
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
        before() +
        `${this.open.category}, ${q.difficulty}: ${this.#questionText(this.open)}`,
    };
  }

  check({ nick, guess, chan }) {
    this.#at(chan);
    const stale = this.#expire();
    const o = this.open;
    if (stale) this.#stumped(stale);
    if (!o) return { ok: false, message: stale ? `Too slow, that question timed out. It was ${stale.choices[stale.answerIndex]}.` : "There's no open trivia question." };
    if (o.author && low(o.author) === low(nick)) return { ok: false, correct: false, own: true, message: `Nice try, ${nick}, but you wrote that one. Let someone else get it.` };
    // "is it b?", "maybe java"
    const said = String(guess ?? "").trim();
    const g = this.open.choices.some((c) => low(c) === low(said)) ? said : bareAnswer(said) || said;
    const letter = g.match(/^\(?([abcd])\)?[.)!]?$/i);
    let idx = letter ? "abcd".indexOf(letter[1].toLowerCase()) : -1;
    if (idx < 0) {
      const ng = norm(g);
      idx = o.choices.findIndex((c) => low(c) === low(g)); // "C#" when C and C++ are choices too
      const same = ng ? o.choices.map((c, i) => (norm(c) === ng ? i : -1)).filter((i) => i >= 0) : [];
      if (idx < 0 && same.length === 1) idx = same[0];
      if (idx < 0 && ng.length >= 4 && !/\d/.test(ng)) { // (a near-miss number is a wrong number)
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
        this.#stumped(o);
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
    const bq = o.bankId && this.state.bank.find((x) => x.id === o.bankId);
    if (bq) bq.right = (bq.right ?? 0) + 1;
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
    if (o.choices.some((c) => low(c) === low(t) || low(c) === low(bareAnswer(t)))) return true;
    const n = norm(bareAnswer(t));
    return n.length >= 2 && o.choices.some((c) => norm(c) === n);
  }

  openIn(chan) { this.#at(chan); return Boolean(this.open && this.now() - this.open.askedAt <= this.openMs); }
  // 50/50: two wrong choices ruled out, once a question
  hint(chan) {
    this.#at(chan);
    const o = this.open;
    if (!o) return { ok: false, message: "There's no open trivia question." };
    o.ruledOut ??= [];
    if (o.fifty) return { ok: false, message: `That question already had its 50/50. Still in play: ${o.choices.map((_, i) => i).filter((i) => !o.ruledOut.includes(i)).map((i) => `${"ABCD"[i]}) ${o.choices[i]}`).join(", ")}.` };
    const wrong = o.choices.map((_, i) => i).filter((i) => i !== o.answerIndex && !o.ruledOut.includes(i));
    if (wrong.length < 2) return { ok: false, message: "It's already down to two, so no 50/50 left." };
    for (let n = wrong.length - 1; n > 0; n--) { const j = this.rand(0, n + 1); [wrong[n], wrong[j]] = [wrong[j], wrong[n]]; }
    const drop = wrong.slice(0, wrong.length - 1).slice(0, 2);
    o.ruledOut.push(...drop);
    o.fifty = true;
    this.#save();
    const left = o.choices.map((_, i) => i).filter((i) => !o.ruledOut.includes(i));
    return { ok: true, message: `50/50: it isn't ${drop.sort().map((i) => "ABCD"[i]).join(" or ")}. Still in play: ${left.map((i) => `${"ABCD"[i]}) ${o.choices[i]}`).join(", ")}.` };
  }
  // The open question, for a status line ("" when none).
  status(chan) {
    this.#at(chan);
    return this.open ? `Trivia question open: ${this.#questionText(this.open)}` : "";
  }
  reveal(chan) {
    this.#at(chan);
    const o = this.open ?? this.#expire();
    if (!o) return { ok: false, message: "There's no open trivia question." };
    this.#stumped(o);
    this.open = null;
    this.#save();
    return { ok: true, message: `Nobody got it. The answer was ${"ABCD"[o.answerIndex]}) ${o.choices[o.answerIndex]}.` };
  }

  // ---- questions people write themselves ----
  // Sent privately (the answer mustn't be seen): "question | right answer | wrong | wrong | wrong".
  submit({ nick, text }) {
    const parts = String(text ?? "").replace(/[\u0000-\u001f]/g, " ").split("|").map((x) => x.trim().replace(/\s+/g, " ")).filter(Boolean);
    const how = `Write it as: question | right answer | wrong answer | wrong answer | wrong answer.`;
    if (parts.length !== 5) return { ok: false, message: `That needs a question, the right answer and three wrong ones, split with |. ${how}` };
    const [question, answer, ...wrong] = parts;
    if (question.length < 8 || question.length > 220) return { ok: false, message: "The question should be between 8 and 220 characters." };
    if (parts.slice(1).some((x) => x.length > 60)) return { ok: false, message: "Keep each answer under 60 characters." };
    if (new Set(parts.slice(1).map(norm)).size !== 4) return { ok: false, message: "The four answers have to be different." };
    if (this.state.bank.some((x) => norm(x.question) === norm(question))) return { ok: false, message: "Someone already wrote that question." };
    if (this.state.bank.filter((x) => low(x.author) === low(nick)).length >= 100) return { ok: false, message: "You've written 100 questions already; that's the limit." };
    const id = 1 + Math.max(0, ...this.state.bank.map((x) => x.id));
    this.state.bank.push({ id, author: nick, question, answer, wrong, added: this.now(), asked: 0, right: 0, stumped: 0 });
    this.#author(nick).written++;
    this.#save();
    return { ok: true, id, message: `Thanks, ${nick}! Question ${id} is in the bank (${this.state.bank.length} in all). It'll come up now and then, or when someone asks for ${this.cmd ?? "`"}trivia players. You can't answer your own, and you get credit whenever it stumps everyone.` };
  }
  #author(nick) { const k = low(nick); const a = (this.state.authors[k] ??= { nick, written: 0, asked: 0, stumped: 0 }); a.nick = nick; return a; }
  // the lore questions that may be asked here: well formed, and their add-on on in this channel
  #lore(chan) {
    return LORE_TRIVIA.filter((x) => x && !x.topics && typeof x.question === "string" && typeof x.answer === "string" && Array.isArray(x.wrong) && x.wrong.length === 3 &&
      x.wrong.every((w) => typeof w === "string") && (!x.feature || this.featureOn(chan ?? this.cur, x.feature)));
  }
  #askLore(list, skipped, stale) {
    this.loreAsked ??= new Map();
    const fewest = Math.min(...list.map((x) => this.loreAsked.get(x.question) ?? 0));
    const pool = list.filter((x) => (this.loreAsked.get(x.question) ?? 0) === fewest);
    const q = pool[this.rand(0, pool.length)];
    this.loreAsked.set(q.question, fewest + 1);
    const choices = [q.answer, ...q.wrong];
    for (let i = choices.length - 1; i > 0; i--) { const j = this.rand(0, i + 1); [choices[i], choices[j]] = [choices[j], choices[i]]; }
    this.open = { question: q.question, choices, answerIndex: choices.indexOf(q.answer), category: q.topics ? q.topics[0] : "Channel lore", difficulty: "lore", askedAt: this.now(), guesses: {}, ruledOut: [] };
    this.#save();
    return { ok: true, message: skipped + (stale ? `(The last question timed out; the answer was ${stale.choices[stale.answerIndex]}.) ` : "") +
      `${q.topics ? "" : "A channel lore question: "}${this.#questionText(this.open)}` };
  }
  #askBank(skipped, stale) {
    const fewest = Math.min(...this.state.bank.map((x) => x.asked ?? 0));
    const pool = this.state.bank.filter((x) => (x.asked ?? 0) === fewest);
    const q = pool[this.rand(0, pool.length)];
    if (!q) return null;
    const choices = [q.answer, ...q.wrong];
    for (let i = choices.length - 1; i > 0; i--) { const j = this.rand(0, i + 1); [choices[i], choices[j]] = [choices[j], choices[i]]; }
    q.asked = (q.asked ?? 0) + 1;
    this.#author(q.author).asked++;
    this.open = { question: q.question, choices, answerIndex: choices.indexOf(q.answer), category: `Written by ${q.author}`, difficulty: "player", askedAt: this.now(),
      guesses: {}, ruledOut: [], author: q.author, bankId: q.id };
    this.#save();
    return { ok: true, message: skipped + (stale ? `(The last question timed out; the answer was ${stale.choices[stale.answerIndex]}.) ` : "") +
      `A question from ${q.author}: ${this.#questionText(this.open)}` };
  }
  // nobody got a player's question: its author gets the credit
  #stumped(o) {
    if (!o?.bankId || !o.author) return;
    // nobody tried, so nobody was stumped (a writer can't collect by asking and revealing their own)
    if (!Object.keys(o.guesses ?? {}).some((n) => n !== low(o.author))) return;
    const q = this.state.bank.find((x) => x.id === o.bankId);
    if (q) q.stumped = (q.stumped ?? 0) + 1;
    this.#author(o.author).stumped++;
  }
  // an author's own list (sent privately), or an owner's view of one question
  myQuestions(nick) {
    const mine = this.state.bank.filter((x) => low(x.author) === low(nick));
    if (!mine.length) return { ok: true, message: `You haven't written any trivia questions yet. ${this.cmd ?? "`"}trivia add question | right answer | wrong | wrong | wrong, privately.` };
    return { ok: true, message: `Your questions: ${mine.map((x) => `${x.id}. ${x.question} (asked ${x.asked}, stumped ${x.stumped})`).join("; ")}.` };
  }
  removeQuestion({ id, nick, owner }) {
    const i = this.state.bank.findIndex((x) => x.id === Number(id));
    if (i < 0) return { ok: false, message: `There's no question ${id}.` };
    const q = this.state.bank[i];
    if (!owner && low(q.author) !== low(nick)) return { ok: false, message: "Only whoever wrote it, or an owner, can take a question out." };
    this.state.bank.splice(i, 1);
    const a = this.state.authors[low(q.author)];
    if (a) a.written = Math.max(0, a.written - 1);
    this.#save();
    return { ok: true, message: `Question ${q.id} is out of the bank.` };
  }
  writers() {
    const ws = Object.values(this.state.authors).filter((a) => a.written).sort((a, b) => b.stumped - a.stumped || b.written - a.written).slice(0, 8);
    if (!ws.length) return { ok: true, message: "Nobody has written any trivia questions yet." };
    return { ok: true, message: `Trivia writers: ${ws.map((a) => `${a.nick} (${a.written} written, stumped everyone ${a.stumped} times)`).join(", ")}.` };
  }
  forgetWriter(nick) {
    const k = low(nick);
    const before = this.state.bank.length;
    this.state.bank = this.state.bank.filter((x) => low(x.author) !== k);
    let had = before !== this.state.bank.length || Boolean(this.state.authors[k]);
    delete this.state.authors[k];
    // a question of theirs that's open right now stays, unsigned
    for (const o of Object.values(this.state.opens ?? {})) if (o?.author && low(o.author) === k) { delete o.author; had = true; }
    if (this.state.streak && low(this.state.streak.nick) === k) { this.state.streak = null; had = true; }
    if (had) this.#save();
    return had ? "trivia questions" : "";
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
// (add-ons may push lines of their own)
export const EIGHT_BALL = [
  "It is certain.", "Without a doubt.", "Yes, definitely.", "You may rely on it.", "As I see it, yes.", "Most likely.",
  "Outlook good.", "Signs point to yes.", "Reply hazy, try again.", "Ask again later.", "Better not tell you now.",
  "Cannot predict now.", "Concentrate and ask again.", "Don't count on it.", "My reply is no.", "My sources say no.",
  "Outlook not so good.", "Very doubtful.",
  // and a few of the channel's own
  "The cat nods. That's a yes.", "A duck just shook its head. No.", "The swear jar says no, and it would know.",
  "The fish aren't biting on that one. No.", "Yes, but bring snacks.", "The bomb says ask again after you cut the red wire.",
  "Reply hazy. Reboot and ask again.", "Ask again after the endpoint wakes up.",
];
// Trivia about the channel itself, asked now and then (or with `trivia lore). Add-ons add their own:
// { question, answer, wrong: [three wrong answers], feature: "their-id" } (feature: only where it's on)
export const LORE_TRIVIA = [];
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
