// The achievements added later: whoever already has them gets them quietly; later ones are announced.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Achievements, ACHIEVEMENTS } from "../packages/chat-games/lib/achievements.js";
import { Counters, diceFeats, hourIn } from "../packages/chat-games/lib/extras.js";
import { roll } from "../packages/chat-games/lib/games.js";
import { NumberGame } from "../packages/chat-games/lib/numbers.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ach2-"));
const file = path.join(dir, "a.json");
const game = (key, nick, values) => ({ key, players: [{ nick, values }] });
// an install from before: seeded, no version
fs.writeFileSync(file, JSON.stringify({ seeded: true, earned: { amy: { "trivia-50": { at: 1 } } } }));
const A = new Achievements({ file });
let stats = { games: [game("rps", "amy", { wins: 12, ties: 0, best: 1 }), game("trivia", "amy", { points: 60 })] };
ok(A.check(stats).length === 0, "the first check after the update announces nothing");
ok(A.state.earned.amy["rps-10"] && A.state.version === Math.max(...ACHIEVEMENTS.map((a) => a.since ?? 1)), "but amy has Paper tiger recorded");
stats.games[0].players[0].values.ties = 5;
const f = A.check(stats);
ok(f.length === 1 && f[0].list.map((a) => a.title).join() === "Stalemate", "a later one is announced");
stats = { games: [game("gtn", "bob", { wins: 1, best: 1 }), game("quickdraw", "bob", { fastest: 0.42, early: 0 })] };
const g = A.check(stats);
ok(g[0]?.list.map((a) => a.title).sort().join() === "Binary brain,Bullseye,Fastest gun", g[0]?.list.map((a) => a.title).join());
const many = ["trivia", "words", "snowball", "ducks", "fish", "bomb", "roulette", "bingo", "20q", "quickdraw"].map((k) => game(k, "cat", { x: 1 }));
ok(A.check({ games: many })[0]?.list.some((a) => a.title === "Jack of all trades"), "Jack of all trades");
ok(new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length, `${ACHIEVEMENTS.length} achievements, ids unique`);
console.log("the odds-and-ends counters");
let k = 0; const ones = () => 0, twenties = (a, b) => b - 1; // rand returns the low or high end
ok(diceFeats(roll("2d6", ones).sets).snakeEyes === 1 && diceFeats(roll("3d6", ones).sets).snakeEyes === 0, "snake eyes is exactly 2d6 showing 1 and 1");
ok(diceFeats(roll("2d20+3", twenties).sets).crits === 2 && diceFeats(roll("d6", twenties).sets).crits === 0, "natural 20s counted on d20s only");
ok(hourIn(Date.UTC(2026, 11, 8, 12), "America/Anchorage") === 3, "3 am in Anchorage");
const C = new Counters({ file: path.join(dir, "x.json") });
C.add("dan", "oracle"); C.add("dan", "crits", 0); C.add("dan", "bad name!");
ok(C.get("dan", "oracle") === 1 && C.get("dan", "crits") === 0 && !("bad name!" in C.state.players.dan), "well-formed counts only, never zero");
const N = new NumberGame({ file: path.join(dir, "n.json"), rand: () => 4 });
N.start({ chan: "#c", by: "eve", max: 10, mode: "warm" });
N.guess({ chan: "#c", nick: "eve", text: "5" });
ok(N.state.players.eve.warmWins === 1, "a warmer-or-colder win is counted");
const h = A.check({ games: [game("extras", "dan", { oracle: 25, snakeEyes: 1, crits: 1, clockWins: 10, lateNights: 1 }), game("gtn", "eve", { wins: 1, warmWins: 1 })] });
ok(h.map((x) => x.list.map((a) => a.title).sort().join()).sort().join(" | ") === "Beat the clock,Critical roll,Night owl,Oracle,Snake eyes | Boiling point", h.map((x) => x.list.map((a) => a.title).join()).join(" | "));
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "achievements ok");
process.exit(fails ? 1 : 0);
