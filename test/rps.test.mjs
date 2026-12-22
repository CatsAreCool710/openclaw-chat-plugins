// Rock paper scissors, and the duel cues that must go out plainly.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Rps, moveOf } from "../packages/chat-games/lib/rps.js";
import { Duels } from "../packages/chat-games/lib/duels.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rps-"));
let t = Date.UTC(2026, 11, 7, 18);
let r = 0;
const R = new Rps({ file: path.join(dir, "rps.json"), now: () => t, rand: () => r });

console.log("moves");
for (const [s, m] of [["rock", "rock"], ["R", "rock"], ["paper!", "paper"], ["scissors", "scissors"], ["scizers", "scissors"], ["sissors", "scissors"],
  ["scizzors", "scissors"], ["scissor", "scissors"], ["s", "scissors"], ["✂️", "scissors"], ["sisters", null], ["bob", null], ["", null]])
  ok(moveOf(s) === m, `${JSON.stringify(s)} -> ${m}`);

console.log("against the bot");
r = 0; // the bot throws rock
let x = R.vsBot({ nick: "amy", text: "paper", botNick: "Delaney" });
ok(x.ok && /amy throws paper, Delaney throws rock\. Paper wraps rock: amy wins!/.test(x.message), x.message);
x = R.vsBot({ nick: "amy", text: "rock", botNick: "Delaney" });
ok(!x.ok && /more seconds/.test(x.message), "a cooldown between games against the bot");
t += 9_000;
x = R.vsBot({ nick: "amy", text: "paper", botNick: "Delaney" });
ok(/2 in a row/.test(x.message), `a streak: ${x.message}`);
t += 9_000;
x = R.vsBot({ nick: "amy", text: "scissors", botNick: "Delaney" });
ok(/Rock blunts scissors: Delaney wins\./.test(x.message), x.message);
t += 9_000;
ok(!R.vsBot({ nick: "amy", text: "lizard" }).ok, "not a throw");

console.log("between two people");
ok(!R.challenge({ chan: "#c", from: "amy", target: "Delaney", botNick: "Delaney" }).ok, "not the bot");
ok(!R.challenge({ chan: "#c", from: "amy", target: "zed", present: () => false }).ok, "only someone who's around");
x = R.challenge({ chan: "#c", from: "amy", target: "bob", present: () => true });
ok(x.ok && /private message/.test(x.message), x.message);
ok(!R.challenge({ chan: "#c", from: "cat", target: "bob" }).ok && R.challenge({ chan: "#c", from: "cat", target: "dan" }).ok, "one match a person, several a channel");
ok(R.throw({ nick: "eve", text: "rock" }) === null, "someone not in a match");
x = R.throw({ nick: "amy", text: "scizzors" });
ok(x.ok && !x.done && /Waiting for bob/.test(x.message), x.message);
x = R.throw({ nick: "bob", text: "paper" });
ok(x.done && x.done.chan === "#c" && /amy throws scissors, bob throws paper\. Scissors cut paper: amy wins!/.test(x.done.text), x.done?.text);
ok(!R.get("#c", "amy") && R.get("#c", "cat"), "that match is over, the other goes on");
R.throw({ nick: "cat", text: "rock" });
x = R.throw({ nick: "dan", text: "rock" });
ok(/A tie!/.test(x.done.text), x.done.text);
R.challenge({ chan: "#c", from: "cat", target: "dan" });
R.throw({ nick: "dan", text: "paper" });
t += 2 * 86_400_000; R.tick();
ok(R.get("#c"), "it keeps for days");
t += 2 * 86_400_000;
ok(!R.tick().length && !R.get("#c"), "then goes quietly");
ok(/amy at rock paper scissors: 3 won, 1 lost, 0 tied, best run 2/.test(R.stats("amy").message), R.stats("amy").message);
const saved = JSON.parse(fs.readFileSync(path.join(dir, "rps.json"), "utf8"));
ok(saved.players.bob.losses === 1 && saved.players.cat.ties === 1, "saved");
ok(R.forget("amy") && !R.state.players.amy, "forget");

console.log("duel cues");
let dt = 0;
const D = new Duels({ now: () => dt, rand: () => 0 });
D.challenge({ chan: "#c", from: "amy", target: "bob" });
D.answer({ chan: "#c", nick: "bob", yes: true });
dt = 2_000; const steady = D.tick();
dt = 4_000; const draw = D.tick();
ok(steady[0]?.live && steady[0].text === "Steady..." && draw[0]?.live && draw[0].text === "DRAW!", "Steady and DRAW are live cues");
dt = 30_000; const end = D.tick();
ok(end[0] && !end[0].live, "the ending isn't a live cue");

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "rps ok");
process.exit(fails ? 1 : 0);
