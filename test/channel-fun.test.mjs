// The channel-log ideas: snowball throw-back, yellow and improvised throws; quick-draw and bomb duels;
// hardcore bomb kick settings; the swear jar; player-written trivia; XP and levels.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeOutdoor } from "../packages/chat-games/lib/outdoor.js";
import { makeParlor } from "../packages/chat-games/lib/parlor.js";
import { Duels } from "../packages/chat-games/lib/duels.js";
import { SwearJar, countCusses, GUARDS } from "../packages/chat-games/lib/swearjar.js";
import { Trivia } from "../packages/chat-games/lib/games.js";
import { Levels, levelOf, xpFor, levelsFrom, levelUpLine } from "../packages/chat-games/lib/levels.js";
import { buildStats } from "../packages/chat-games/lib/stats.js";
import { cleanKickLine } from "../packages/chat-games/lib/kickline.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chanfun-"));
let t = Date.UTC(2026, 11, 7, 20);
let seq = [], i = 0;
const rand = () => (i < seq.length ? seq[i++] : 0.5);
const roll = (...xs) => { seq = xs; i = 0; };

console.log("snowballs");
const od = makeOutdoor({ file: path.join(dir, "outdoor.json"), rand, now: () => t });
const S = od.snow;
roll(0.3); // a hit
let x = S.throw({ from: "amy", target: "bob" });
ok(x.hit && /bob, you can throw it back!/.test(x.message), x.message);
ok(S.canThrowBack("bob") && !S.canThrowBack("amy"), "bob can throw back");
roll(0.8); // would miss normally, but a throw-back hits on 0.8 (0.85)
x = S.throwBack({ from: "bob" });
ok(/bob throws it right back at amy/.test(x.message) && x.hit, x.message);
ok(!S.canThrowBack("bob"), "only once");
t += 65_000;
ok(S.throwBack({ from: "amy" }).quiet, "too late after a minute");
t += 9_000; roll(0.5);
x = S.throw({ from: "amy", target: "bob", yellow: true });
ok(/CRITICAL HIT! It's yellow/.test(x.message), x.message);
t += 9_000; roll(0.1);
x = S.throw({ from: "amy", target: "bob", thing: "a rock" });
ok(/amy throws a rock at bob/.test(x.message) && /with things that aren't snowballs/.test(x.message), x.message);
const amy = od.store.state.snow.amy;
ok(amy.yellow === 1 && amy.things === 1 && amy.thrown === 2, JSON.stringify(amy));

console.log("quick draw");
const D = new Duels({ file: path.join(dir, "duels.json"), rand, now: () => t, cooldownMs: 0 });
const C = "#c";
ok(D.challenge({ chan: C, from: "amy", target: "amy" }).quiet, "not yourself");
x = D.challenge({ chan: C, from: "amy", target: "bob", present: () => true });
ok(/challenges bob to a duel! How it works: I say Ready, then Steady, then DRAW\. .* bob, say accept/.test(x.message) && D.role(C, "bob") === "invited", x.message);
x = D.answer({ chan: C, nick: "bob", yes: true });
ok(/Ready\.\.\./.test(x.message) && D.role(C, "amy") === "drawing", x.message);
x = D.draw({ chan: C, nick: "bob" });
ok(/bob draws too early and shoots their own foot! amy wins/.test(x.message), x.message);
D.challenge({ chan: C, from: "amy", target: "bob" }); D.answer({ chan: C, nick: "bob", yes: true });
t += 2100; ok(D.tick()[0]?.text === "Steady...", "steady");
roll(0.5); t += 1; D.tick();
t += 5000; ok(D.tick()[0]?.text === "DRAW!", "draw!");
t += 420;
x = D.draw({ chan: C, nick: "amy" });
ok(/Bang! amy is quicker, in 0\.42 seconds/.test(x.message), x.message);
ok(D.draw({ chan: C, nick: "bob" }) === null, "over");
ok(/quick draw: 2 won/.test(D.stats("amy").message), D.stats("amy").message);

console.log("bomb duel");
D.challenge({ chan: C, from: "amy", target: "bob", kind: "bomb" });
roll(...Array(40).fill(0)); // 5 wires; shuffles all 0; holder: 0 < 0.5 so amy
x = D.answer({ chan: C, nick: "bob", yes: true });
const d = D.get(C);
ok(d.wires.length === 5 && d.holder === "amy" && /amy goes first/.test(x.message), x.message);
const dud = d.wires.find((w) => w !== d.good && w !== d.bad);
ok(D.cut({ chan: C, nick: "bob", color: dud }).quiet, "not your turn");
x = D.cut({ chan: C, nick: "amy", color: dud });
ok(/The bomb goes to bob/.test(x.message) && D.role(C, "bob") === "cutting", x.message);
x = D.cut({ chan: C, nick: "bob", color: d.bad });
ok(x.boom === "bob" && /BOOM! amy wins the bomb duel/.test(x.message), x.message);
D.challenge({ chan: C, from: "amy", target: "bob", kind: "bomb" }); roll(...Array(40).fill(0)); D.answer({ chan: C, nick: "bob", yes: true });
t += 36_000;
const tp = D.tick();
ok(!tp[0]?.boom && /the bomb waits/.test(tp[0].text) && !D.tick().length, tp[0]?.text);
t += 2 * 86_400_000; D.tick();
ok(!D.awake(C) && D.role(C, "bob") === "cutting" && D.role(C, "cy") === null, "it waits for days, and either of them can cut");
{ const y = D.get(C), dud2 = y.wires.find((w) => w !== y.good && w !== y.bad); x = D.cut({ chan: C, nick: "bob", color: dud2 }); ok(/bob cuts/.test(x.message) && /goes to amy/.test(x.message) && D.awake(C), "bob takes the turn: " + x.message); }
t += 36_000; D.tick(); ok(D.cancel(C, "amy").ok && !D.get(C), "a waiting one can be called off");
D.challenge({ chan: C, from: "amy", target: "bob" });
t += 91_000;
ok(!D.tick().length && !D.get(C) && D.role(C, "bob") === "invited", "an unanswered challenge steps aside, still open");
ok(D.answer({ chan: C, nick: "bob", yes: true, present: () => false }).quiet && D.role(C, "bob") === "invited", "not while the challenger's away");
ok(/bob accepts/.test(D.answer({ chan: C, nick: "bob", yes: true, present: () => true }).message) && D.get(C)?.stage === "steady", "answered later, it's on");
t += 60_000; D.tick(); D.tick(); t += 60_000; D.tick(); t += 60_000; D.tick(); ok(!D.get(C) && D.role(C, "bob") === null, "and over");

console.log("hardcore bomb kicks");
const pa = makeParlor({ file: path.join(dir, "parlor.json"), rand, now: () => t });
ok(!pa.bomb.shouldKick(C, "amy"), "off by default");
pa.bomb.kickMe("amy", "on");
ok(!pa.bomb.shouldKick(C, "amy"), "the player alone isn't enough");
pa.bomb.hardcore(C, "on", "owner");
ok(pa.bomb.shouldKick(C, "amy") && !pa.bomb.shouldKick(C, "bob"), "both switches: only amy");
ok(!pa.bomb.shouldKick("#other", "amy"), "only that channel");
pa.bomb.kickMe("amy", "off");
ok(!pa.bomb.shouldKick(C, "amy"), "amy can turn it off");
ok(/already off\. Nothing changed/.test(pa.bomb.kickMe("amy", "off").message), "off again: already off");
ok(/were off; now they're on/.test(pa.bomb.kickMe("amy", "on").message) && /were on; now they're off/.test(pa.bomb.kickMe("amy", "off").message), "a change says what it was");
ok(/already on in/.test(pa.bomb.hardcore(C, "on", "owner").message), "hardcore on again: already on");
const b = pa.bomb.washUp({ chan: C, target: "amy" }); pa.bomb.arm(C);
const bad = Object.entries(pa.bomb.get(C).roles).find(([, r]) => r === "boom")[0];
x = pa.bomb.cut({ chan: C, nick: "amy", color: bad });
ok(x.boom && x.target === "amy", "a boom says who");

pa.bomb.washUp({ chan: "#t", target: "amy" }); pa.bomb.arm("#t");
const tb = pa.bomb.get("#t"); const w0 = tb.wires.find((w) => tb.roles[w] !== "defuse" && tb.roles[w] !== "boom"); tb.roles[w0] = "more";
const before = tb.deadline; roll(0);
x = pa.bomb.cut({ chan: "#t", nick: "amy", color: w0 });
ok(/the timer jumps back up: 15 more seconds/.test(x.facts) && tb.deadline - before === 15_000, x.facts);
ok(pa.bomb.minSeconds === 20 && pa.bomb.maxSeconds === 120, "20 seconds to 2 minutes");

console.log("swear jar");
{
  const T = new SwearJar({ file: path.join(dir, "tie.json"), every: 100 });
  for (const [n, k] of [["a", 3], ["b", 2], ["c", 1], ["d", 1]]) for (let j = 0; j < k; j++) T.heard(n, "fuck");
  ok(/Biggest contributors: a .*, b .*, c .*, d .*\./.test(T.top()), "a tie for third shows both: " + T.top());
}
const J = new SwearJar({ file: path.join(dir, "swearjar.json"), every: 100 });
ok(countCusses("this class is shitake, assess the Scunthorpe pass") === 0, "no false hits");
ok(countCusses("fuck fuck fuck fuck fuck fuck fuck") === 5, "five a line at most");
ok(J.heard("amy", "well damn") === "", "10 cents");
ok(/Ding! The swear jar just passed \$1/.test(J.heard("amy", "shit shit fuck")), "a dollar"); // 25 + 25 + 50
ok(/\$1\.10 in it/.test(J.jar().message) && /amy has put \$1\.10 .*mostly for saying shit \(2 times\)/.test(J.of("amy").message), J.of("amy").message);
ok(J.heard("bob", "oh heck") === "" && J.state.players.bob.cents === 5 && J.state.players.bob.mild === 1, "a heck is 5 cents, and mild");
J.heard("bob", "bloody hell, motherfucker"); // 10 + 10 + 100
ok(J.state.players.bob.cents === 125 && J.state.players.bob.british === 1 && J.state.players.bob.roots.motherfucker === 1, "prices by strength; families counted");
ok(/favourite words: shit 2, damn 1/.test(J.words().message), J.words().message);
ok(/"shit" and its family cost 25 cents each and have been said 2 times\. Most often: amy \(2\)/.test(J.word("shitty").message), J.word("shitty").message);
ok(/isn't in the swear jar's book/.test(J.word("banana").message), "not a swear word");
ok(/5 cents for heck, frick, darn, frak(?:, elf)?; .*50 cents for cocksucker, twat, fuck; \$1 for cunt, motherfucker/.test(J.prices().message), J.prices().message);
ok(/1\. bob \$1\.25, 2\. amy \$1\.10/.test(J.board().message), J.board().message);
ok(countCusses("hello, shell, Hell's Kitchen, hellish") === 1, "hell is a whole word only");
// a vote buys what people voted for, even if the jar changed while they voted
{
  const V = new SwearJar({ file: "" });
  V.state.total = 1600; // a bucket of fried chicken
  ok(/on a bucket of fried chicken/.test(V.propose("#v", "amy").message), "the vote names the item");
  V.state.total = 1200; // something took money out meanwhile: only a pizza now
  V.yes("#v", "bob");
  let x = V.yes("#v", "cy");
  ok(!x.ok && /not enough for a bucket of fried chicken any more/.test(x.message) && V.state.total === 1200, "too little left: nothing else is bought instead");
  V.state.total = 2600;
  V.propose("#v", "amy"); V.state.total = 3100; V.yes("#v", "bob"); x = V.yes("#v", "cy");
  ok(x.ok && /for a duck-shaped pool float/.test(x.message) && V.state.total === 600, "more came in: still what was voted for");
}
J.save();
const J2 = new SwearJar({ file: path.join(dir, "old-jar.json") });
fs.writeFileSync(path.join(dir, "old-jar.json"), JSON.stringify({ total: 100, players: { cy: { nick: "cy", cusses: 4, cents: 100, words: { heck: 1, fuck: 3 } } } }));
const J3 = new SwearJar({ file: path.join(dir, "old-jar.json") });
ok(J3.state.words.fuck === 3 && J3.state.players.cy.roots.fuck === 3 && J3.state.players.cy.mild === 1, "an older jar's counts carry over");
J.save();
{ const was = J.state.total; ok(J.forget("amy") === "swear jar" && J.state.total === was && !J.state.players.amy && !J.state.words.shit, "forget takes their name and words out; the money stays in the jar"); }

console.log("swear jar: votes, heists, saints, receipts");
{
  let jt = Date.UTC(2026, 11, 8, 12), rolls = [];
  const K = new SwearJar({ file: path.join(dir, "jar-fun.json"), now: () => jt, rand: () => rolls.shift() ?? 0.5 });
  for (let n = 0; n < 12; n++) K.heard("amy", "fuck"); // $6
  let r = K.propose("#c", "bob");
  ok(/^🗳 bob wants to spend \$5 from the swear jar on a fancy coffee/.test(r.message), r.message);
  ok(K.yes("#c", "bob").quiet && K.propose("#c", "bob").quiet, "the one who asked can't vote twice");
  ok(/One more/.test(K.yes("#c", "cal").message), "one yes");
  r = K.yes("#c", "dee");
  ok(/^💸 The jar votes yes! bob tips out \$5 .*backed by cal and dee/.test(r.message) && K.state.total === 100 && K.state.players.bob.spends === 1, r.message);
  ok(K.yes("#c", "eve").quiet, "no vote going after");
  K.propose("#c", "bob"); // only $1: not enough
  ok(K.votes.size === 0, "no vote when the jar can't buy anything");
  for (let n = 0; n < 8; n++) K.heard("amy", "fuck"); // $5
  K.propose("#c", "cal"); jt += 3 * 60_000;
  ok(K.yes("#c", "dee").quiet, "a vote runs out after two minutes");

  // heists: take is 10-30% (rand 0.5: 20% of $5 = $1), then the guards, then the odds
  rolls = [0.5, 0.1]; // take, getaway (no guards, no ducks to roll)
  r = K.steal("eve");
  ok(/^💰🥷 eve sneaks a hand into the swear jar and gets away with \$1!/.test(r.message) && K.state.total === 400 && K.state.players.eve.steals === 1, r.message);
  ok(K.steal("eve").quiet, "once an hour");
  ok(!/eve/.test(K.board().message), "a thief who never cussed isn't on the board");
  rolls = [0.5, 0.9]; // caught
  r = K.steal("fay");
  ok(/🚨 Caught red-handed! fay pays a \$1\.60 fine/.test(r.message) && K.state.total === 560, r.message);
  rolls = [0.5, 0.1, 0]; // ducks on watch: the duck roll succeeds
  r = K.steal("gus", { ducks: ["hal"] });
  ok(/^🦆 hal's duck friend was keeping watch/.test(r.message) && /🔒 That's two caught in a row/.test(r.message) && K.state.players.gus.pecked === 1, r.message);
  ok(/padlocked/.test(K.steal("ivy").message), "padlocked");
  jt += 31 * 60_000;
  // an add-on's guard goes first
  const woke = [];
  GUARDS.push({ id: "cat", chance: 0.05, stat: "jarSwatted", line: (n) => `🐈 The jar's cat wakes up and swats ${n}!`, caught: (n) => woke.push(n) });
  rolls = [0.5, 0.01];
  r = K.steal("ivy");
  GUARDS.pop();
  ok(r.guard === "cat" && /^🐈 The jar's cat wakes up and swats ivy!/.test(r.message) && K.state.players.ivy.jarSwatted === 1 && woke.join() === "ivy", r.message);
  ok(/has gone in and .* has come out \(a fancy coffee for bob, plus \$1 stolen\)/.test(K.jar().message), K.jar().message);
  r = K.receipts();
  ok(/^🧾 Swear jar receipts, newest first: \$1 swiped by eve, .*; \$5 on a fancy coffee \(bob, backed by cal and dee\)/.test(r.message) && /fines/.test(r.message), r.message);
  ok(/eve hasn't cussed once\. Also: got away with \$1 in 1 heist/.test(K.of("eve").message), K.of("eve").message);

  // a saint: a day and 20 clean lines; the next cuss is free up to 50 cents
  for (let n = 0; n < 19; n++) K.heard("amy", "lovely weather");
  jt += 25 * 3600_000;
  r = K.heard("amy", "lovely weather");
  ok(/^😇 amy hasn't cussed in a whole day \(20 clean lines\)\. Saint!/.test(r), r);
  ok(K.heard("amy", "still lovely") === "", "a saint once a streak");
  const before = K.state.players.amy.cents;
  r = K.heard("amy", "fuck");
  ok(/^😇 amy's halo slips/.test(r) && K.state.players.amy.cents === before && K.state.players.amy.bestClean === 1, r);
  K.forget("eve");
  ok(K.state.stolen[0].by === "someone", "forget takes their name off the receipts");
}

console.log("player trivia");
const fetchImpl = async () => ({ status: 200, json: async () => ({ response_code: 0, results: [{ question: "Q?", correct_answer: "x", incorrect_answers: ["y", "z", "w"], category: "General", difficulty: "easy" }] }) });
const T = new Trivia({ file: path.join(dir, "trivia.json"), fetchImpl, now: () => t, rand: (a, b) => a });
ok(!T.submit({ nick: "amy", text: "too | few" }).ok, "needs five parts");
x = T.submit({ nick: "amy", text: "What colour is a mallard's head? | green | white | blue | purple" });
ok(x.ok && x.id === 1, x.message);
ok(!T.submit({ nick: "bob", text: "What colour is a mallard's head? | a | b | c | d" }).ok, "no duplicates");
x = await T.ask({ category: "players", chan: C });
ok(/A question from amy: What colour/.test(x.message), x.message);
ok(T.check({ nick: "amy", guess: "green", chan: C }).own, "the author can't answer");
T.check({ nick: "bob", guess: "white", chan: C });
T.reveal(C);
ok(T.state.authors.amy.stumped === 1 && T.state.authors.amy.asked === 1, "stumped credit");
await T.ask({ category: "players", chan: C });
ok(T.check({ nick: "bob", guess: "green", chan: C }).correct && T.state.bank[0].right === 1, "bob gets it");
ok(/amy \(1 written, stumped everyone 1 times\)/.test(T.writers().message), T.writers().message);
ok(!T.removeQuestion({ id: 1, nick: "bob" }).ok && T.removeQuestion({ id: 1, nick: "zed", owner: true }).ok, "remove: author or owner");

console.log("XP and levels");
ok(levelOf(0) === 1 && levelOf(49) === 1 && levelOf(50) === 2 && levelOf(150) === 3 && xpFor(4) === 300, "the curve");
const stats = buildStats(dir);
ok(stats.games.some((x) => x.key === "quickdraw") && stats.games.some((x) => x.key === "writers"), "new games in stats");
const lv = stats.levels.find((e) => e.nick === "amy");
ok(lv && lv.xp > 0 && lv.title, JSON.stringify(lv));
const st = {};
const L = new Levels(st);
ok(L.check([{ nick: "amy", level: 2 }]).ups.length === 0, "first check only records");
const up = L.check([{ nick: "amy", level: 3, title: "Snowball thrower", xp: 160 }]).ups;
ok(up.length === 1 && levelUpLine(up[0]) === "🎉 Level up! amy is now level 3, Snowball thrower (160 XP).", levelUpLine(up[0] ?? {}));
ok(levelsFrom({ games: [], achievements: { earned: { zed: { a: {}, b: {} } } } })[0]?.xp === 50, "achievements count");
const sj = stats.games.find((x) => x.key === "swearjar");
ok(sj && !sj.fields.some((f) => f.key === "cents"), "the jar's cents stay hidden");

console.log("kick lines the bot writes");
ok(cleanKickLine("Boom! Your eyebrows are in another time zone.").text === "Boom! Your eyebrows are in another time zone.", "a good one passes");
ok(cleanKickLine("\u0002Bold\u0002 \u000304red\u0003 line\r\nKICK #c bob").ok === false, "no channel names (and the line break is gone either way)");
const fmt = cleanKickLine("\u0002Bold\u0002 \u000304red\u0003 line\r\nwith a break");
ok(fmt.text === "Bold red line with a break", fmt.text);
ok(!cleanKickLine("see https://evil.example").ok && !cleanKickLine("visit evil.com now").ok, "no links");
ok(!cleanKickLine("/quit bye").ok && !cleanKickLine("`bomb amy").ok, "nothing that looks like a command");
ok(!cleanKickLine("go kill yourself").ok && !cleanKickLine("kys lol").ok, "nothing cruel");
ok(!cleanKickLine("").ok && !cleanKickLine(42).ok && !cleanKickLine("x".repeat(300)).ok, "empty, not text, far too long");
const long = cleanKickLine("Boom ".repeat(30));
ok(long.ok && Array.from(long.text).length <= 83 && long.text.endsWith("..."), long.text);

console.log("duelling the bot");
{
  let tb = 1_000_000;
  const DB = new Duels({ rand: () => 0.5, now: () => tb, cooldownMs: 0 });
  let y = DB.challenge({ chan: "#bot", from: "amy", target: "delaney", botNick: "Delaney" });
  ok(y.ok && y.vsBot && /^amy challenges me to a duel, and I accept! amy and Delaney, back to back/.test(y.message) && DB.role("#bot", "amy") === "drawing", y.message);
  tb += 2_000; ok(DB.tick()[0]?.text === "Steady...", "steady");
  tb += 5_000; ok(DB.tick()[0]?.text === "DRAW!", "draw");
  tb += 500; ok(DB.tick().length === 0, "it doesn't fire at once");
  tb += 1_500; y = DB.tick();
  ok(y.length === 1 && y[0].bot && /^Bang! Delaney is quicker/.test(y[0].text) && !DB.get("#bot"), "then it draws: " + y[0]?.text);
  y = DB.challenge({ chan: "#bot", from: "amy", target: "Delaney", botNick: "Delaney" });
  tb += 2_000; DB.tick(); tb += 5_000; DB.tick();
  y = DB.draw({ chan: "#bot", nick: "amy" });
  ok(/^Bang! amy is quicker/.test(y.message), "a fast human beats it: " + y.message);
  y = DB.challenge({ chan: "#bot", from: "amy", target: "Delaney", kind: "bomb", botNick: "Delaney" });
  ok(y.ok && /bomb duel, and I accept! The bomb has/.test(y.message), y.message);
  const d = DB.get("#bot");
  if (d.holder !== "Delaney") DB.cut({ chan: "#bot", nick: "amy", color: d.wires.find((w) => w !== d.good && w !== d.bad) });
  if (DB.get("#bot")) { DB.tick(); tb += 8_000; y = DB.tick(); ok(y.length === 1 && y[0].bot && /^Delaney cuts the \w+ wire/.test(y[0].text), "it cuts its own wire: " + y[0]?.text); }
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "all channel fun tests passed");
process.exit(fails ? 1 : 0);
