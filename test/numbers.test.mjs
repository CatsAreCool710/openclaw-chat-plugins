// Guess the number: higher or lower, warmer or colder, and the number never leaving the game.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NumberGame } from "../packages/chat-games/lib/numbers.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gtn-"));
let t = 0;
const G = new NumberGame({ file: path.join(dir, "n.json"), now: () => t, rand: () => 41 }); // the number is 42

console.log("higher or lower");
let r = G.start({ chan: "#c", by: "amy" });
ok(r.ok && /1 to 100/.test(r.message) && !/42/.test(r.message), r.message);
ok(!G.start({ chan: "#c", by: "bob" }).ok, "one at a time");
ok(!G.start({ chan: "#d", by: "bob", max: 5 }).ok, "range too small");
ok(G.looksLikeGuess("#c", "50") && G.looksLikeGuess("#c", "is it 7?") && !G.looksLikeGuess("#c", "500") && !G.looksLikeGuess("#c", "50 cats") && !G.looksLikeGuess("#d", "50"), "what counts as a guess");
r = G.guess({ chan: "#c", nick: "amy", text: "50" });
ok(/50 is too high\. It's from 1 to 49\./.test(r.message), r.message);
r = G.guess({ chan: "#c", nick: "amy", text: "20" });
ok(r.silent, "too fast: ignored");
t += 2000;
r = G.guess({ chan: "#c", nick: "amy", text: "20" });
ok(/20 is too low\. It's from 21 to 49\./.test(r.message), r.message);
r = G.guess({ chan: "#c", nick: "bob", text: "20" });
ok(/already guessed/.test(r.message), "a repeat");
ok(/from 21 to 49 \(2 guesses so far\)/.test(G.status("#c")) && !/42/.test(G.status("#c")), G.status("#c"));
r = G.guess({ chan: "#c", nick: "bob", text: "is it 42?" });
ok(r.won && /42 is right! bob got it, on the channel's 3rd guess \(bob's 1st\)\. bob has won 1 number game\./.test(r.message), r.message);
ok(!G.get("#c"), "over");

console.log("warmer or colder");
G.start({ chan: "#c", by: "amy", max: 1000, mode: "warm" });
t += 2000; r = G.guess({ chan: "#c", nick: "amy", text: "900" });
ok(r.message === "900: cold.", r.message);
t += 2000; r = G.guess({ chan: "#c", nick: "amy", text: "100" });
ok(r.message === "100: warmer than 900 (warm).", r.message);
t += 2000; r = G.guess({ chan: "#c", nick: "amy", text: "300" });
ok(r.message === "300: colder than 100 (cold).", r.message);
t += 2000; r = G.guess({ chan: "#c", nick: "amy", text: "45" });
ok(r.message === "45: warmer than 300 (boiling).", r.message);
t += 2000; r = G.guess({ chan: "#c", nick: "amy", text: "39" });
ok(r.message === "39: just as warm as 45 (boiling).", r.message);
const stopped = G.stop("#c", "amy");
ok(/It was 42, after 5 guesses/.test(stopped.message), stopped.message);

console.log("idle, stats, and nothing saved but scores");
G.start({ chan: "#c", by: "amy" });
t += 11 * 60_000;
const posts = G.tick();
ok(posts.length === 1 && /It was 42/.test(posts[0].text), posts[0]?.text);
const saved = fs.readFileSync(path.join(dir, "n.json"), "utf8");
ok(!/secret|"42"|: 42\b/.test(saved), "the number is never written to disk");
ok(/bob: 1 number game won, 1 guess, best 3 guesses/.test(G.stats("bob").message), G.stats("bob").message);
ok(G.forget("bob") && !G.state.players.bob, "forget");
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "numbers ok");
process.exit(fails ? 1 : 0);
