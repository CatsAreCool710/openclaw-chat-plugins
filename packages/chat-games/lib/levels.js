import fs from "node:fs";
import path from "node:path";
// XP and levels across every game, worked out from the stats (like achievements), so they never
// disagree with them. Each thing you do is worth some XP; achievements are worth 25 each; scenes in
// shared stories count too. Levels get steadily further apart, and each has a title.
// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const n = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

// game key -> { field: xp each }
export const XP = {
  trivia: { answered: 10 },
  words: { wins: 15 },
  snowball: { thrown: 1, hits: 2, crits: 3, yellow: 2, things: 1, returns: 2 },
  ducks: { shot: 5, friends: 5 },
  fish: { casts: 1, fish: 3, legends: 50, released: 2, saves: 4, tugWins: 5, given: 2, gullsShot: 2, cooked: 1, bossGulls: 8, gullsGrabbed: 3 },
  bomb: { defused: 10, boom: 2, sent: 1 },
  roulette: { pulls: 1 },
  "20q": { wins: 15 },
  quickdraw: { wins: 8, losses: 2 },
  bombduel: { wins: 10, losses: 3 },
  rps: { wins: 3, ties: 1, losses: 1 },
  gtn: { wins: 8 },
  slots: { wins: 1, jackpots: 40 },
  blackjack: { wins: 1, blackjacks: 3, charlies: 10 },
  bingo: { finds: 2, stars: 5 },
  chain: { words: 1 },
  streaks: { days: 2 },
  writers: { written: 5, stumped: 3 },
  extras: { madlibWords: 2, pollVotes: 1 },
};
export const PER_ACHIEVEMENT = 25;
export const PER_SCENE = 2;

export const TITLES = ["Newcomer", "Regular", "Snowball thrower", "Duck spotter", "Angler", "Wire cutter", "Wild card", "Quick draw",
  "Trivia buff", "Old hand", "Local legend", "Channel hero", "Grand champion", "Mythic", "The one they write songs about"];
// XP needed to reach a level: 0, 50, 150, 300, 500, 750... (each step 50 more than the last)
export const xpFor = (level) => 25 * (level - 1) * level;
export function levelOf(xp) {
  let l = 1;
  while (xp >= xpFor(l + 1)) l++;
  return l;
}
export const titleOf = (level) => TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 2))];

// stats (from buildStats) -> [{ nick, xp, level, title, next }] best first
export function levelsFrom(stats, custom = {}) {
  const by = new Map();
  const add = (nick, x) => { const k = low(nick); const e = by.get(k) ?? { nick, xp: 0 }; e.xp += x; by.set(k, e); };
  for (const g of stats.games ?? []) {
    const w = XP[g.key];
    if (!w) continue;
    for (const p of g.players) add(p.nick, Object.entries(w).reduce((s, [f, each]) => s + n(p.values[f]) * each, 0));
  }
  for (const [k, m] of Object.entries(stats.achievements?.earned ?? {})) {
    const e = by.get(k);
    if (e) e.xp += Object.keys(m).length * PER_ACHIEVEMENT; else add(k, Object.keys(m).length * PER_ACHIEVEMENT);
  }
  for (const c of stats.stories ?? []) for (const p of c.players ?? []) add(p, n(c.sceneCount) * PER_SCENE);
  return [...by.values()].filter((e) => e.xp > 0).map((e) => {
    const level = levelOf(e.xp);
    const own = level >= TITLE_LEVEL ? custom[low(e.nick)]?.title : null;
    return { nick: e.nick, xp: Math.round(e.xp), level, title: own || titleOf(level), next: xpFor(level + 1) };
  }).sort((a, b) => b.xp - a.xp || a.nick.localeCompare(b.nick));
}

// Remembers each player's level, so a level-up is announced once. The first check only records.
export class Levels {
  constructor(state) { this.state = state; this.state.levels ??= {}; }
  check(list) {
    const first = !this.state.levelsSeeded;
    this.state.levelsSeeded = true;
    const ups = [];
    let changed = first;
    for (const e of list) {
      const k = low(e.nick), was = this.state.levels[k] ?? 0;
      if (e.level > was) { this.state.levels[k] = e.level; changed = true; if (!first && was) ups.push(e); }
    }
    return { ups, changed };
  }
  forget(nick) { delete this.state.levels[low(nick)]; }
}
export const levelUpLine = (e) => `🎉 Level up! ${e.nick} is now level ${e.level}, ${e.title} (${e.xp} XP).`;
export const levelLine = (e) => e ? `${e.nick} is level ${e.level}, ${e.title}: ${e.xp} XP, ${e.next - e.xp} to the next level.` : "";

// Your own title, from level 8: up to 30 characters, friendly, no links, no channel names, nothing
// that looks like a command. It shows wherever your level does; below level 8 the usual one does.
export const TITLE_LEVEL = 8;
export class CustomTitles {
  constructor({ file, clean }) {
    this.file = file;
    this.clean = clean;
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.titles ??= {};
  }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  get(nick) { return this.state.titles[low(nick)]?.title ?? null; }
  set(nick, raw, level) {
    if (level < TITLE_LEVEL) return { ok: false, message: `Your own title comes at level ${TITLE_LEVEL}; ${nick} is level ${level}.` };
    const c = this.clean(raw);
    if (!c.ok) return { ok: false, message: `That title won't do (${c.why}).` };
    const t = c.text.replace(/\.\.\.$/, "");
    if (Array.from(t).length > 30) return { ok: false, message: "Keep a title to 30 characters." };
    this.state.titles[low(nick)] = { nick, title: t };
    this.save();
    return { ok: true, message: `${nick} is now known as ${t}.` };
  }
  clear(nick) {
    if (!this.state.titles[low(nick)]) return { ok: false, message: `${nick} doesn't have a title of their own.` };
    delete this.state.titles[low(nick)];
    this.save();
    return { ok: true, message: `${nick}'s own title is gone; the usual one is back.` };
  }
  forget(nick) { if (!this.state.titles[low(nick)]) return ""; delete this.state.titles[low(nick)]; this.save(); return "title"; }
}
