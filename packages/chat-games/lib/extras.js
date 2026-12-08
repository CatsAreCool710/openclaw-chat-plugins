// Small counters for things no game keeps on its own, for achievements and the stats site:
// snake eyes and natural 20s on the dice, questions to the 8-ball, timed trivia answered right,
// and games played late at night. Counts only; nothing about what was asked or said.
import fs from "node:fs";
import path from "node:path";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
// the counters the games keep here (add-ons may add their own: any short camelCase name works)
export const FIELDS = ["snakeEyes", "crits", "oracle", "clockWins", "lateNights", "madlibWords", "pollVotes", "wordleWins", "hangmanWins", "unscrambleWins", "curdled", "duckPecks", "weather", "fortunes", "earlyBirds", "octoberGames"];
const FIELD_NAME = /^[a-z][a-zA-Z0-9]{1,30}$/;

// what a dice roll was worth: { snakeEyes, crits } from roll()'s sets
export function diceFeats(sets = []) {
  return {
    snakeEyes: sets.filter((s) => s.sides === 6 && s.rolls.length === 2 && s.rolls[0] === 1 && s.rolls[1] === 1).length,
    crits: sets.filter((s) => s.sides === 20).reduce((n, s) => n + s.rolls.filter((x) => x === 20).length, 0),
  };
}
// the hour (0-23) in a time zone
export const hourIn = (t, timeZone) => Number(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", hour: "numeric" }).format(new Date(t))) % 24;

export class Counters {
  constructor({ file } = {}) {
    this.file = file;
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.players ??= {};
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  add(nick, field, n = 1) {
    if (!nick || !(n > 0) || !FIELD_NAME.test(String(field)) || field === "nick") return;
    const p = (this.state.players[low(nick)] ??= { nick });
    p.nick = nick;
    p[field] = (p[field] ?? 0) + n;
    this.save();
  }
  // counted at most once per key (a day, say): the last key for each field is kept with the player
  addOnce(nick, field, key) {
    if (!nick || !FIELD_NAME.test(String(field)) || field === "nick") return;
    const p = (this.state.players[low(nick)] ??= { nick });
    p.once ??= {};
    if (p.once[field] === key) return;
    p.once[field] = key;
    this.add(nick, field);
  }
  get(nick, field) { return this.state.players[low(nick)]?.[field] ?? 0; }
  forget(nick) {
    if (!this.state.players[low(nick)]) return "";
    delete this.state.players[low(nick)];
    this.save();
    return "odds and ends counts";
  }
}
