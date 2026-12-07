import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { roll, pick, Trivia, decodeHtml, weekKey } from "../packages/chat-games/lib/games.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const fixed = (...vals) => { let i = 0; return (lo, hi) => { const v = vals[i++ % vals.length]; return Math.min(hi - 1, lo + v); }; };

console.log("dice and randomness");
ok(roll("2d6+3", fixed(2, 4)).text === "Rolled 2d6+3: 2d6 [3, 5], plus 3, total 11.", "2d6+3 shows each die and total");
ok(roll("d20", fixed(19)).text.endsWith("total 20."), "d20 max");
ok(roll("coin", fixed(1)).text === "Coin flip: heads.", "coin");
ok(roll("1-100", fixed(41)).text === "Random number from 1 to 100: 42.", "range");
ok(roll("100 to 1", fixed(0)).text.includes("from 1 to 100: 1"), "reversed range");
ok(!roll("500d6").ok && !roll("d1").ok, "silly dice refused");
ok(!roll("rm -rf").ok, "nonsense refused politely");
let all = new Set(); for (let i = 0; i < 400; i++) all.add(Number(roll("d6").text.match(/total (\d+)/)[1]));
ok(all.size === 6 && [...all].every((v) => v >= 1 && v <= 6), "real d6 covers 1-6 only");
ok(pick(["pizza", "tacos", "sushi"], 1, fixed(1)).text === "Picked: tacos.", "pick one");
ok(pick("pizza or tacos", 1, fixed(0)).text === "Picked: pizza.", "pick from 'x or y' text");
ok(pick(["a", "b", "c"], 3).text.split(",").length === 3, "pick several without repeats");
ok(!pick(["only"]).ok, "needs two options");

console.log("trivia");
ok(decodeHtml("Who&#039;s &quot;Bob&quot; &amp; co?") === `Who's "Bob" & co?`, "HTML entities decoded");
ok(weekKey(Date.UTC(2026, 11, 2, 15)) === "2026-11-30", "week starts Monday");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trivia-"));
let t = Date.UTC(2026, 11, 2, 12);
let fetched = [];
const fetchImpl = async (url) => {
  fetched.push(url);
  return { json: async () => ({ results: [{ category: "Science &amp; Nature", difficulty: "easy",
    question: "What is H&#039;2O?", correct_answer: "Water", incorrect_answers: ["Fire", "Earth", "Air"] }] }) };
};
const file = path.join(dir, "trivia.json");
const T = new Trivia({ file, fetchImpl, now: () => t, rand: fixed(0) });
let r = await T.ask({ category: "science", difficulty: "easy" });
ok(r.ok && r.message.includes("Science & Nature, easy: What is H'2O?"), "question read out cleanly");
ok(fetched[0].includes("category=17") && fetched[0].includes("difficulty=easy"), "category and difficulty passed");
const letter = "ABCD"[T.open.answerIndex];
const wrongLetter = "ABCD"[(T.open.answerIndex + 1) % 4];
ok(!r.message.toLowerCase().includes("answer"), "answer not revealed in the question");
ok(!(await T.ask({})).ok, "only one open question");
r = T.check({ nick: "bob", guess: wrongLetter });
ok(r.correct === false && r.message.includes("bob has 1 more guess") && r.message.includes("Still in play"), "wrong letter, one guess left");
ok(T.check({ nick: "bob", guess: wrongLetter }).message.includes("already ruled out"), "ruled-out letter doesn't use a guess");
const wrong2 = "ABCD"[(T.open.answerIndex + 2) % 4];
ok(T.check({ nick: "bob", guess: wrong2 }).message.includes("last guess"), "second wrong guess is the last");
ok(T.check({ nick: "bob", guess: letter }).message.includes("out of guesses"), "out after two");
ok(!T.check({ nick: "carol", guess: "banana" }).ok, "non-choice rejected without using a guess");
r = T.check({ nick: "carol", guess: "watr" });
ok(r.correct && r.message.includes("Correct, carol") && r.message.includes("1 point"), "fuzzy text answer wins");
ok(!T.check({ nick: "dave", guess: letter }).ok, "question closed after a win");
for (let i = 0; i < 3; i++) { await T.ask({}); r = T.check({ nick: "Carol", guess: "Water" }); }
ok(r.message.includes("4 points and a 4-question streak"), "streak counts up (case-insensitive nick)");
await T.ask({}); r = T.check({ nick: "dave", guess: "(" + "ABCD"[T.open.answerIndex] + ")" });
ok(r.message.includes("snaps Carol's 4-question streak"), "streak breaker called out");
await T.ask({});
ok(["d", "D.", "(b)", "c?", "is it A", "water", "Water!", "maybe fire"].every((x) => T.looksLikeAnswer(x)), "plain answers recognised (letters and choice text)");
ok(!["dude", "I hates all fishes", "a lot", "correct!", "next question", "hi"].some((x) => T.looksLikeAnswer(x)), "ordinary chat isn't mistaken for an answer");
ok(T.reveal().message.includes("Water"), "reveal closes with answer");
ok(!T.looksLikeAnswer("d"), "no open question, nothing passes");
await T.ask({ chan: "#one" });
ok(T.looksLikeAnswer("b", "#one") && !T.looksLikeAnswer("b", "#two"), "questions are per channel");
ok((await T.ask({ chan: "#two" })).ok, "another channel can run its own question");
T.reveal("#one"); T.reveal("#two");
await T.ask({});
r = await T.ask({ skip: true });
ok(r.ok && r.message.startsWith("(Skipped: the answer was") && T.open, "next question while one is open: skip reveals and asks");
ok((await T.ask({})).message.includes("`skip for a new one"), "without skip, people are told the command to move on");
const unknownCat = await T.ask({ category: "knitting", skip: true });
ok(T.open !== null, "a category typo doesn't drop the open question");
ok(unknownCat.message.startsWith('There\'s no "knitting" trivia category. Pick one of: general,'), "an unknown category lists the real ones instead of a random question");
T.check({ nick: "solo", guess: "ABCD"[(T.open.answerIndex + 1) % 4] });
ok(T.check({ nick: "solo", guess: "ABCD"[T.open.answerIndex] }).correct, "solo player can win on the second guess");
await T.ask({});
{
  const a = T.open.answerIndex, w = (n) => "ABCD"[(a + n) % 4];
  T.check({ nick: "x1", guess: w(1) });
  T.check({ nick: "x1", guess: w(2) });
  r = T.check({ nick: "x2", guess: w(3) });
  ok(r.revealed && !r.correct && r.message.includes(`That leaves only ${"ABCD"[a]})`) && r.message.includes("No point") && !T.open, "three wrong: the last choice is revealed and the question closes, no point");
  ok(!T.check({ nick: "x3", guess: "ABCD"[a] }).ok, "nobody can then score the leftover answer");
}
const T2 = new Trivia({ file, fetchImpl, now: () => t, rand: fixed(0) });
ok(T2.scores({}).message === "All-time: Carol 4, dave 1, solo 1.", "scores persist across reload (like /new)");
ok(T2.scores({ nick: "carol" }).message === "Carol: 4 all-time, 4 this week, best streak 4.", "personal stats");
t += 8 * 86_400_000;
ok(T2.scores({ period: "week" }).message === "Nobody has scored this week yet.", "weekly board resets");
await T2.ask({}); t += 31 * 60_000;
ok(T2.check({ nick: "erin", guess: "A" }).message.includes("timed out"), "open question expires after 30 min");
fs.rmSync(dir, { recursive: true });

console.log(fails ? `${fails} FAILED` : "all games tests passed");
process.exit(fails ? 1 : 0);
