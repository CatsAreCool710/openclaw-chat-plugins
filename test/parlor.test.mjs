// The bomb, Russian roulette and 20 Questions.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeParlor } from "../packages/chat-games/lib/parlor.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "parlor-"));
let t = Date.UTC(2026, 11, 7, 18);
let r = 0;
const P = makeParlor({ file: path.join(dir, "p.json"), now: () => t, rand: () => r });
const here = new Set(["bob", "amy"]);
const present = (n) => here.has(n.toLowerCase());

console.log("bomb");
let x = P.bomb.plant({ chan: "#c", from: "amy", target: "zed", botNick: "Juniper", present });
ok(!x.ok && x.quiet && /lately/.test(x.message), "only for people who are around");
x = P.bomb.plant({ chan: "#c", from: "amy", target: "", present });
ok(!x.ok && /`bomb/.test(x.message), "needs a nick");
r = 0; // 3 wires; shuffle with rand 0 and the first wire is the live one
x = P.bomb.plant({ chan: "#c", from: "amy", target: "bob", botNick: "Juniper", present });
ok(x.ok && x.wires.length === 3 && /^The wires are \w+, \w+ and \w+\. bob, you have 30 seconds to cut one: just say the colour\.$/.test(x.facts), "planted: " + x.facts);
const b = P.bomb.get("#c");
ok(P.bomb.isWaiting("#c") && /Hold on/.test(P.bomb.cut({ chan: "#c", nick: "bob", color: b.good }).message), "not ticking until announced");
ok(/already a bomb/.test(P.bomb.plant({ chan: "#c", from: "bob", target: "amy", present }).message), "one bomb at a time");
P.bomb.arm("#c"); t += 12_000;
ok(/Hands off/.test(P.bomb.cut({ chan: "#c", nick: "amy", color: b.good }).message), "only the holder cuts");
ok(/no pink wire/.test(P.bomb.cut({ chan: "#c", nick: "bob", color: "pink" }).message), "a wire that isn't there");
x = P.bomb.cut({ chan: "#c", nick: "bob", color: `the ${b.good} wire` });
ok(x.defused && x.facts === `bob cut the ${b.good} wire with 18 seconds to spare. Defused! bob has defused 1 bomb.`, "defused: " + x.facts);
ok(!P.bomb.get("#c"), "and it's gone");
x = P.bomb.plant({ chan: "#c", from: "amy", target: "bob", present });
ok(!x.ok && /building/.test(x.message), "cooldown for the one handing out");
x = P.bomb.plant({ chan: "#c", from: "bob", target: "Juniper", botNick: "Juniper", present });
ok(x.ok && x.back && x.target === "bob", "the bot hands it back");
P.bomb.arm("#c");
const wrong = P.bomb.get("#c").wires.find((w) => w !== P.bomb.get("#c").good);
x = P.bomb.cut({ chan: "#c", nick: "bob", color: wrong });
ok(x.boom && new RegExp(`^bob cut the ${wrong} wire\\. BOOM! It was the \\w+ one\\. bob has been blown up 1 time\\.$`).test(x.facts), "wrong wire: " + x.facts);
t += 61_000;
x = P.bomb.plant({ chan: "#c", from: "amy", target: "me", present });
ok(x.ok && x.self && x.target === "amy", "pick one up yourself");
P.bomb.arm("#c");
ok(P.bomb.expire().length === 0, "not yet");
t += 30_000;
const gone = P.bomb.expire();
ok(gone.length === 1 && gone[0].chan === "#c" && /^Time's up! amy didn't cut a wire\. BOOM!/.test(gone[0].facts), "time runs out");
t += 61_000;
P.bomb.plant({ chan: "#d", from: "amy", target: "bob", present });
t += 121_000;
ok(P.bomb.expire().length === 0 && !P.bomb.get("#d"), "a bomb never announced is dropped quietly");
ok(/bob: defused 1 bomb, blown up 1 time/.test(P.bomb.stats("bob").message), "stats");
ok(/^Bombs defused: 1\. bob 1/.test(P.bomb.stats().message), "board");

console.log("roulette");
r = 0.4; // bullet in chamber 3 (floor(0.4 * 6) = 2)
x = P.roulette.pull({ chan: "#c", nick: "amy" });
ok(!x.dead && x.facts === "amy pulls the trigger. Click. Chamber 1 was empty. amy has survived 1 pull in a row. 5 chambers left, one of them loaded.", "click: " + x.facts);
ok(P.roulette.pull({ chan: "#c", nick: "amy" }).quiet, "cooldown");
x = P.roulette.pull({ chan: "#c", nick: "bob" });
ok(/Chamber 2 was empty/.test(x.facts) && /4 chambers left/.test(x.facts), "the cylinder turns");
t += 6000;
x = P.roulette.pull({ chan: "#c", nick: "amy" });
ok(x.dead && x.facts === "amy pulls the trigger. BANG! Chamber 3 was loaded. amy has died 1 time. The gun is reloaded and spun.", "bang: " + x.facts);
t += 6000;
r = 0.99; // last chamber
P.roulette.spin("#c", "bob");
for (let i = 0; i < 4; i++) { t += 6000; P.roulette.pull({ chan: "#c", nick: "bob" }); }
t += 6000;
ok(/The last chamber is the loaded one/.test(P.roulette.pull({ chan: "#c", nick: "bob" }).facts), "the last one is certain");
ok(/amy: 2 pulls, died 1 time, 0 in a row now, best run 1/.test(P.roulette.stats("amy").message), "stats");
ok(/^Longest runs: 1\. bob/.test(P.roulette.stats().message), "board");

console.log("20 questions");
r = 0; // animal: penguin
x = P.twentyq.start({ chan: "#c", by: "amy", category: "animals" });
ok(x.ok && /thinking of an animal.*you have 20/.test(x.message), "start");
ok(!P.twentyq.start({ chan: "#c", by: "bob" }).ok, "one game at a time");
x = P.twentyq.ask({ chan: "#c", nick: "bob", question: "does it fly?" });
ok(x.ok && x.secret === "penguin" && x.count === "Question 1 of 20." && x.message.includes('"penguin"'), "a question shows the bot the secret");
x = P.twentyq.guess({ chan: "#c", nick: "bob", guess: "is it a puffin?" });
ok(x.ok && !x.won && x.message === "No, it's not a puffin. That was question 2 of 20." && x.note, "a wrong guess counts");
x = P.twentyq.guess({ chan: "#c", nick: "amy", guess: "Is it a penguin?" });
ok(x.won && /It was penguin\. amy got it after 3 questions\. amy has won 1 game/.test(x.message), "a right guess wins");
ok(!P.twentyq.game("#c"), "game over");
r = 0.999; // place: swimming pool (alias pool)
P.twentyq.start({ chan: "#c", by: "amy", category: "place" });
ok(P.twentyq.secretNames("#c").includes("pool"), "aliases");
ok(P.twentyq.guess({ chan: "#c", nick: "bob", guess: "pools" }).won, "plural and alias");
r = 0.5;
const Q = makeParlor({ now: () => t, rand: () => r, twentyq: { maxQuestions: 3 } });
Q.twentyq.start({ chan: "#c", category: "food" });
Q.twentyq.ask({ chan: "#c", nick: "a", question: "q" }); Q.twentyq.ask({ chan: "#c", nick: "a", question: "q" });
x = Q.twentyq.ask({ chan: "#c", nick: "a", question: "q" });
ok(/the last one: one final guess/.test(x.count), "the last question");
ok(!Q.twentyq.ask({ chan: "#c", nick: "a", question: "q" }).ok, "no more questions");
x = Q.twentyq.guess({ chan: "#c", nick: "a", guess: "a rock" });
ok(x.lost && /That's all 3 questions: it was/.test(x.message), "out of questions");
Q.twentyq.start({ chan: "#c" });
ok(/stopped after 0 questions\. It was/.test(Q.twentyq.stop("#c").message), "stop reveals it");
Q.twentyq.start({ chan: "#c" }); t += 31 * 60_000;
ok(!Q.twentyq.game("#c"), "an idle game ends on its own");
ok(/^20 Questions wins: 1\. amy 1, 2\. bob 1|^20 Questions wins: 1\. bob 1, 2\. amy 1/.test(P.twentyq.scores().message), "wins board");

console.log("forget");
ok(P.forget("amy") === "bomb stats, roulette stats, 20 Questions wins" && /hasn't/.test(P.roulette.stats("amy").message), "forget");
ok(JSON.parse(fs.readFileSync(path.join(dir, "p.json"), "utf8")).roulette.amy === undefined, "and it's saved");

fs.rmSync(dir, { recursive: true, force: true });
if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log("all parlor tests passed");
