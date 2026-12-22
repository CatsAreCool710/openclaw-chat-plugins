// Daily streaks: playing any game on a day keeps your streak going (days by the channel's own
// clock). A missed day quietly resets it. Only round numbers (a week, a month, a hundred days, a
// year) are worth a mention, and those wait for a quiet moment. Each day played is worth a little XP.
import fs from "node:fs";
import path from "node:path";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
export const MILESTONES = [7, 30, 100, 365];

// the server's own zone, unless one is set
export const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export function dayKey(t, timeZone = HERE) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
const daysBetween = (a, b) => Math.round((Date.UTC(...b.split("-").map((x, i) => Number(x) - (i === 1 ? 1 : 0))) - Date.UTC(...a.split("-").map((x, i) => Number(x) - (i === 1 ? 1 : 0)))) / 86_400_000);

export class Streaks {
  constructor({ file, now = () => Date.now(), timeZone = HERE } = {}) {
    Object.assign(this, { file, now, timeZone });
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.players ??= {}; // nick -> { nick, last, current, best, days }
    this.dirty = false;
  }
  save() {
    if (!this.file || !this.dirty) return;
    this.dirty = false;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  // someone played something: returns a milestone line when a round number is reached for the
  // first time ever (a new personal best), so rebuilding a lost streak doesn't announce it again
  played(nick) {
    if (!nick) return "";
    const today = dayKey(this.now(), this.timeZone);
    const k = low(nick);
    const p = (this.state.players[k] ??= { nick, last: null, current: 0, best: 0, days: 0 });
    p.nick = nick;
    if (p.last === today) return "";
    p.current = p.last && daysBetween(p.last, today) === 1 ? p.current + 1 : 1;
    p.last = today;
    p.days++;
    const prevBest = p.best;
    p.best = Math.max(p.best, p.current);
    this.dirty = true;
    this.save();
    if (!MILESTONES.includes(p.current) || p.current <= prevBest) return "";
    const what = { 7: "a whole week", 30: "a month", 100: "a hundred days", 365: "a full year" }[p.current];
    return `Streak: ${nick} has played every day for ${what} (${p.current} days in a row)!`;
  }
  // played on one of the last few days (today included)
  recent(nick, days = 3) {
    const p = this.state.players[low(String(nick ?? "").trim())];
    return Boolean(p?.last) && p.last >= dayKey(this.now() - days * 86_400_000, this.timeZone);
  }
  // the current streak, counting a streak that's still alive from yesterday
  of(nick) {
    const p = this.state.players[low(String(nick ?? "").trim())];
    if (!p) return { ok: true, message: `${String(nick ?? "").trim()} hasn't played anything yet.` };
    const gap = p.last ? daysBetween(p.last, dayKey(this.now(), this.timeZone)) : 99;
    const cur = gap <= 1 ? p.current : 0;
    return { ok: true, message: cur
      ? `${p.nick} has played ${cur} day${cur === 1 ? "" : "s"} in a row${gap === 1 ? " (play something today to keep it going)" : ""}. Best: ${p.best}. Days played: ${p.days}.`
      : `${p.nick} has no streak going. Best: ${p.best} day${p.best === 1 ? "" : "s"}; ${p.days} day${p.days === 1 ? "" : "s"} played in all.` };
  }
  forget(nick) {
    const k = low(nick);
    if (!this.state.players[k]) return "";
    delete this.state.players[k];
    this.dirty = true;
    this.save();
    return "daily streak";
  }
}
