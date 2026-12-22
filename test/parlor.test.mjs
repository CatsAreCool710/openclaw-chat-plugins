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
const P = makeParlor({ file: path.join(dir, "p.json"), now: () => t, rand: () => r, bomb: { minSeconds: 30, maxSeconds: 90 } });
const here = new Set(["bob", "amy"]);
const present = (n) => here.has(n.toLowerCase());

console.log("bomb");
let x = P.bomb.plant({ chan: "#c", from: "amy", target: "zed", botNick: "Juniper", present });
ok(!x.ok && x.quiet && /lately/.test(x.message), "only for people who are around");
x = P.bomb.plant({ chan: "#c", from: "amy", target: "", present });
ok(!x.ok && /`bomb/.test(x.message), "needs a nick");
r = 0; // 3 wires, 30 seconds; with rand 0 the third wire is a dud
x = P.bomb.plant({ chan: "#c", from: "amy", target: "bob", botNick: "Juniper", present });
ok(x.ok && x.wires.length === 3 && x.seconds === 30 && /^The wires are \w+, \w+ and \w+\. bob, the timer says 30 seconds: cut one by saying its colour\. One wire defuses it, one sets it off, and the others do something odd\. First bomb\? Just type a colour, like \w+\.$/.test(x.facts), "planted (with the first-bomb tip): " + x.facts);
const b = P.bomb.get("#c");
const role = (r0) => Object.keys(b.roles).find((w) => b.roles[w] === r0);
ok(role("defuse") && role("boom") && role("dud") && role("defuse") === b.good, "one defuses, one blows, the rest are tricks");
ok(P.bomb.isWaiting("#c") && /Hold on/.test(P.bomb.cut({ chan: "#c", nick: "bob", color: b.good }).message), "not ticking until announced");
ok(/already a bomb/.test(P.bomb.plant({ chan: "#c", from: "bob", target: "amy", present }).message), "one bomb at a time");
P.bomb.arm("#c"); t += 4_000;
ok(/Hands off/.test(P.bomb.cut({ chan: "#c", nick: "amy", color: b.good }).message), "only the holder cuts");
ok(/no pink wire/.test(P.bomb.cut({ chan: "#c", nick: "bob", color: "pink" }).message), "a wire that isn't there");
const dud = role("dud");
x = P.bomb.cut({ chan: "#c", nick: "bob", color: dud });
ok(x.trick === "dud" && new RegExp(`^bob cut the ${dud} wire\\. Nothing happens, and it's still ticking: 26 seconds left\\. Still there: \\w+ and \\w+\\.$`).test(x.facts), "a dud: " + x.facts);
ok(/already cut/.test(P.bomb.cut({ chan: "#c", nick: "bob", color: dud }).message), "a cut wire stays cut");
t += 8_000;
x = P.bomb.cut({ chan: "#c", nick: "bob", color: `the ${b.good} wire` });
ok(x.defused && x.facts === `bob cut the ${b.good} wire with 18 seconds to spare. Defused! bob has defused 1 bomb.`, "defused: " + x.facts);
ok(!P.bomb.get("#c"), "and it's gone");
x = P.bomb.plant({ chan: "#c", from: "amy", target: "bob", present });
ok(!x.ok && /building/.test(x.message), "cooldown for the one handing out");
x = P.bomb.plant({ chan: "#c", from: "bob", target: "me", botNick: "Juniper", present });
ok(x.ok && x.self && x.target === "bob", "bob picks one up");
P.bomb.arm("#c");
const b2 = P.bomb.get("#c");
const w2 = Object.keys(b2.roles).find((w) => b2.roles[w] !== "defuse" && b2.roles[w] !== "boom");
b2.roles[w2] = "faster"; t += 10_000;
x = P.bomb.cut({ chan: "#c", nick: "bob", color: w2 });
ok(x.trick === "faster" && /the ticking speeds up: half the time is gone, 10 seconds left\./.test(x.facts), "faster: " + x.facts);
const blow = Object.keys(b2.roles).find((w) => b2.roles[w] === "boom");
x = P.bomb.cut({ chan: "#c", nick: "bob", color: blow });
ok(x.boom && new RegExp(`^bob cut the ${blow} wire\\. BOOM! It was the \\w+ one\\. bob has been blown up 1 time\\.$`).test(x.facts), "the live wire: " + x.facts);
t += 61_000;
x = P.bomb.plant({ chan: "#c", from: "amy", target: "me", present });
ok(x.ok && x.self && x.target === "amy", "pick one up yourself");
P.bomb.arm("#c");
const b3 = P.bomb.get("#c");
const w3 = Object.keys(b3.roles).find((w) => b3.roles[w] !== "defuse" && b3.roles[w] !== "boom");
b3.roles[w3] = "lose"; t += 5_000;
x = P.bomb.cut({ chan: "#c", nick: "amy", color: w3 }); // rand 0: 10 seconds off, 25 - 10 = 15 left
ok(x.trick === "lose" && /the timer jumps: 10 seconds gone, 15 left\./.test(x.facts), "lose time: " + x.facts);
ok(P.bomb.expire().length === 0, "not yet");
t += 15_000;
const gone = P.bomb.expire();
ok(gone.length === 1 && gone[0].chan === "#c" && /^Time's up! amy didn't find the right wire in time\. BOOM!/.test(gone[0].facts), "time runs out after a trick");
t += 61_000;
P.bomb.plant({ chan: "#c", from: "amy", target: "bob", present });
P.bomb.arm("#c");
const b4 = P.bomb.get("#c");
const w4 = Object.keys(b4.roles).find((w) => b4.roles[w] !== "defuse" && b4.roles[w] !== "boom");
b4.roles[w4] = "lose"; t += 22_000;
x = P.bomb.cut({ chan: "#c", nick: "bob", color: w4 });
ok(x.boom && /the timer drops 10 seconds, straight to zero\. BOOM!/.test(x.facts) && !P.bomb.get("#c"), "losing the last seconds sets it off");
t += 61_000;
P.bomb.plant({ chan: "#d", from: "amy", target: "bob", present });
t += 121_000;
ok(P.bomb.expire().length === 0 && !P.bomb.get("#d"), "a bomb never announced is dropped quietly");
const R = makeParlor({ now: () => t, rand: () => 0.999, bomb: { minSeconds: 30, maxSeconds: 90 } });
ok(R.bomb.plant({ chan: "#c", from: "amy", target: "me" }).seconds === 90 && R.bomb.get("#c").wires.length === 5, "up to 90 seconds and five wires");
ok(/bob: defused 1 bomb, blown up 2 times/.test(P.bomb.stats("bob").message), "stats");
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
let rs = [], ri = 0;
const G = makeParlor({ now: () => t, rand: () => rs[ri++] });
rs = [0.5, 0.01]; ri = 0; // bullet in chamber 4, then jam
x = G.roulette.pull({ chan: "#c", nick: "amy" });
ok(x.jammed && x.facts === "amy pulls the trigger, and the gun jams. Nothing happens, and chamber 1 is still lined up. 6 chambers left, one of them loaded.", "a jam: " + x.facts);
t += 6000; rs = [0.5, 0.5]; ri = 0;
ok(/Chamber 1 was empty/.test(G.roulette.pull({ chan: "#c", nick: "amy" }).facts), "after a jam, the same chamber");
t += 6000; rs = [0.0, 0.5, 0.01]; ri = 0; G.roulette.spin("#c", "amy"); ri = 1; // bullet in chamber 1; no jam; misfire
x = G.roulette.pull({ chan: "#c", nick: "amy" });
ok(x.misfire && /chamber 1, the loaded one, and it misfires! A dud round\. amy cheats death: 2 pulls in a row\. The gun is reloaded and spun\.$/.test(x.facts), "a misfire: " + x.facts);
ok(/saved by 1 misfire/.test(G.roulette.stats("amy").message), "misfires are counted");
t += 6000; rs = [0.5, 0.5, 0.01, 0.5]; ri = 0; // new gun (chamber 4), no jam, click, slip, respun
x = G.roulette.pull({ chan: "#c", nick: "amy" });
ok(x.slipped && /Then the cylinder slips and spins on its own/.test(x.facts), "a slip: " + x.facts);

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
// the whole guess is the thing: "not a penguin" and "a dog or a penguin" aren't guessing penguin
{
  const Z = makeParlor({ now: () => t, rand: () => 0 });
  const tries = (guess) => { Z.twentyq.start({ chan: "#z", category: "animals" }); const g = Z.twentyq.guess({ chan: "#z", nick: "zed", guess }); Z.twentyq.stop("#z"); return Boolean(g.won); };
  ok(!tries("not a penguin") && !tries("is it a dog or a penguin") && !tries("emperor penguin? no"), "a guess that only ends with it doesn't win");
  ok(tries("it's a penguin") && tries("I think it is a penguin") && tries("how about the penguins!") && tries("Penguins"), "the ways a real guess is put");
}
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
ok(Q.twentyq.game("#c") && !Q.twentyq.awake("#c"), "left alone it waits");
t += 8 * 86_400_000;
ok(!Q.twentyq.game("#c"), "and goes after a week");
ok(/^20 Questions wins: 1\. amy 1, 2\. bob 1|^20 Questions wins: 1\. bob 1, 2\. amy 1/.test(P.twentyq.scores().message), "wins board");

console.log("forget");
ok(P.forget("amy") === "bomb stats, roulette stats, 20 Questions wins" && /hasn't/.test(P.roulette.stats("amy").message), "forget");
ok(JSON.parse(fs.readFileSync(path.join(dir, "p.json"), "utf8")).roulette.amy === undefined, "and it's saved");

console.log("the bot holding a bomb");
P.bomb.live.clear(); t += 200_000;
x = P.bomb.plant({ chan: "#bot", from: "cy", target: "Juniper", botNick: "Juniper", present });
ok(x.ok && x.toBot && !x.back && x.target === "Juniper", "the bot keeps it");
P.bomb.arm("#bot");
ok(P.bomb.botMoves().length === 0 && P.bomb.get("#bot").botAt, "it thinks a few seconds first");
t += 10_000;
let bm = P.bomb.botMoves();
ok(bm.length === 1 && bm[0].chan === "#bot" && bm[0].r.ok && /^Juniper cut the \w+ wire/.test(bm[0].r.facts), "then cuts a wire itself: " + bm[0]?.r?.facts);
for (let i = 0; i < 10 && P.bomb.get("#bot"); i++) { t += 10_000; P.bomb.botMoves(); }
ok(!P.bomb.get("#bot") || P.bomb.get("#bot").cut.length >= 2, "and keeps cutting until it's over");

fs.rmSync(dir, { recursive: true, force: true });
if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log("all parlor tests passed");
