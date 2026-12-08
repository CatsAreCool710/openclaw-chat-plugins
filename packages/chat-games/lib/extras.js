// Small counters for things no game keeps on its own, for achievements and the stats site:
// snake eyes and natural 20s on the dice, questions to the 8-ball, timed trivia answered right,
// and games played late at night. Counts only; nothing about what was asked or said.
import fs from "node:fs";
import path from "node:path";

const low = (s) => String(s ?? "").toLowerCase();
export const FIELDS = ["snakeEyes", "crits", "oracle", "clockWins", "lateNights"];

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
    if (!nick || !(n > 0) || !FIELDS.includes(field)) return;
    const p = (this.state.players[low(nick)] ??= { nick });
    p.nick = nick;
    p[field] = (p[field] ?? 0) + n;
    this.save();
  }
  get(nick, field) { return this.state.players[low(nick)]?.[field] ?? 0; }
  forget(nick) {
    if (!this.state.players[low(nick)]) return "";
    delete this.state.players[low(nick)];
    this.save();
    return "odds and ends counts";
  }
}
