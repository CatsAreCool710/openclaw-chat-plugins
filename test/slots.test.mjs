// Slots: reels, payouts, the jackpot, credits and the daily top-up, cooldowns, the rules up front.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Slots, SYMBOLS, START, payRules } from "../packages/chat-games/lib/slots.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slots-"));
const file = path.join(dir, "slots.json");
let t = Date.UTC(2026, 11, 8, 20);
// rand(n): the reels are picked by weight; ask for a symbol by name
const total = SYMBOLS.reduce((a, s) => a + s.w, 0);
const at = (name) => { let n = 0; for (const s of SYMBOLS) { if (s.name === name) return n; n += s.w; } throw new Error(name); };
let q = [];
const reels = (...names) => { q = names.map(at); };
const S = new Slots({ file, now: () => t, rand: (n) => { if (n !== total) throw new Error("reel size"); return q.length ? q.shift() : at("lemon"); } });
const spin = (nick, bet = "", ...names) => { t += 10_000; reels(...names); return S.spin({ nick, bet }); };
const credits = (nick) => S.state.players[nick.toLowerCase()]?.credits;

console.log("the first spin explains itself");
let r = spin("amy", "", "lemon", "bell", "fish");
ok(r.ok && /^amy bets 5 and spins: lemon, bell, fish\. Nothing\. amy loses 5 and has 95 credits left\./.test(r.message) && credits("amy") === 95, r.message);
ok(!/\p{Extended_Pictographic}/u.test(r.message), "the reels are words, no emoji");
ok(/First spin: everyone starts with 100 credits/.test(r.message) && /a cherry gives your bet back/.test(r.message) && /three gems win the jackpot \(100 now\)/.test(r.message) && r.message.length < 350, "the rules, the first time only, in one line");
ok(r.hint && /Don't repeat the reels/.test(r.hint), "a hint not to say the reels twice");
r = spin("amy", "", "lemon", "bell", "fish");
ok(!/First spin/.test(r.message), "not again");

console.log("payouts");
const before = () => credits("amy");
let b = before(); r = spin("amy", "10", "cherry", "lemon", "bell");
ok(/A cherry: your bet back\. amy has \d+ credits\.$/.test(r.message) && credits("amy") === b, r.message);
b = before(); r = spin("amy", "10", "cherry", "bell", "cherry");
ok(/Two cherries\. amy wins 20 and has \d+ credits\./.test(r.message) && credits("amy") === b + 10, r.message);
b = before(); r = spin("amy", "10", "duck", "duck", "duck");
ok(/Three ducks! amy wins 150 and has/.test(r.message) && credits("amy") === b + 140, r.message);
b = before(); const pot0 = S.state.pot; r = spin("amy", "10", "bomb", "bomb", "bomb");
ok(r.boom && /The machine blows up and takes a second bet with it\. amy loses 20 and has \d+ credits left\./.test(r.message) && credits("amy") === b - 20 && S.state.pot === pot0 + 2, r.message);
const pot = Math.floor(S.state.pot);
b = before(); r = spin("amy", "max", "gem", "gem", "gem");
ok(r.jackpot && r.message.includes(`THREE GEMS! JACKPOT! amy wins ${50 * 25 + pot} credits, the ${pot}-credit pot included, and has`) && credits("amy") === b - 50 + 50 * 25 + pot && S.state.pot === 100, r.message);
const p = S.state.players.amy;
ok(p.jackpots === 1 && p.booms === 1 && p.biggest === 50 * 25 + pot - 50 && p.peak === credits("amy"), "stats kept");

console.log("bets and limits");
ok(!S.spin({ nick: "amy" }).ok && /still spinning/.test(S.spin({ nick: "amy" }).message), "a few seconds between spins");
ok(!spin("bob", "lots").ok && /Bet 1 to 50/.test(spin("bob", "zero").message), "a bet has to be a number");
r = spin("bob", "500", "lemon", "bell", "fish");
ok(/bob bets 50 and spins/.test(r.message), "50 at most");

console.log("broke");
S.state.players.cy = { nick: "cy", credits: 3, spins: 4, wins: 0, won: 0, biggest: 0, jackpots: 0, booms: 0, peak: 100 };
r = spin("cy", "20", "lemon", "bell", "fish");
ok(/cy bets 3 and spins/.test(r.message) && credits("cy") === 0, "you can only bet what you have");
r = spin("cy", "", "lemon", "bell", "fish");
ok(/^The house spots cy 100 credits\. cy bets 5/.test(r.message) && credits("cy") === 95, r.message);
S.state.players.cy.credits = 0;
r = spin("cy", "", "lemon", "bell", "fish");
ok(!r.ok && /tops you up again tomorrow/.test(r.message), "once a day");
t += 24 * 3600_000;
ok(spin("cy", "", "lemon", "bell", "fish").ok && credits("cy") === 95, "and again the next day");

console.log("boards and forgetting");
ok(/^Most credits \(slots and blackjack\): 1\. amy \d+, 2\. cy 95, 3\. bob 50\. Biggest slots win: amy, \d+\. The jackpot is \d+\.$/.test(S.board().message), S.board().message);
ok(/amy has \d+ credits \(\d+ spins, biggest slots win \d+, 1 jackpot\)/.test(S.credits("Amy").message) && /zed hasn.t played slots or blackjack/.test(S.credits("zed").message), "credits");
ok(JSON.parse(fs.readFileSync(file, "utf8")).players.amy.jackpots === 1, "saved");
ok(S.forget("BOB") === "slots and blackjack credits" && !S.state.players.bob && S.forget("bob") === "", "forget");
ok(START === 100 && SYMBOLS.every((s) => s.emoji && s.name && s.w > 0), "symbols");
ok(/^Three of a kind pays cherries 4 times your bet, lemons 5, bells 8, fish 10 and ducks 15\. One cherry gives your bet back, two pay double\. Three bombs .* Three gems pay 25 times plus the jackpot/.test(payRules()), payRules());
// over many spins the house keeps a little
{
  const H = new Slots({ cooldownMs: 0 });
  let spent = 0, back = 0;
  for (let i = 0; i < 20000; i++) { const x = H.spin({ nick: `p${i % 50}`, bet: "1" }); if (!x.ok) continue; spent += x.bet; back += x.win; }
  const rtp = back / spent;
  ok(rtp > 0.8 && rtp < 1.05, `pays back about ${(rtp * 100).toFixed(0)}%`);
}

// an add-on's symbol that pays like a cherry
{
  SYMBOLS.push({ emoji: "🦔", name: "hedgie", names: "hedgies", w: 1, three: 20, one: 1, two: 2 });
  const tot = SYMBOLS.reduce((a, s) => a + s.w, 0);
  const pos = (name) => { let n = 0; for (const s of SYMBOLS) { if (s.name === name) return n; n += s.w; } };
  let q2 = [];
  const H = new Slots({ cooldownMs: 0, rand: (n) => { if (n !== tot) throw new Error("reel size"); return q2.shift(); } });
  q2 = [pos("lemon"), pos("hedgie"), pos("bell")];
  ok(/spins: lemon, hedgie, bell\. A hedgie: your bet back\./.test(H.spin({ nick: "dee", bet: "5" }).message), "one pays the bet back");
  q2 = [pos("hedgie"), pos("hedgie"), pos("bell")];
  ok(/Two hedgies\. dee wins 10/.test(H.spin({ nick: "dee", bet: "5" }).message), "two pay double");
  q2 = [pos("cherry"), pos("hedgie"), pos("hedgie")];
  ok(/Two hedgies\. dee wins 10/.test(H.spin({ nick: "dee", bet: "5" }).message), "the better of a cherry and two hedgies");
  ok(/hedgies 20/.test(payRules()) && /One cherry or hedgie gives your bet back/.test(payRules()), "the rules include it");
  SYMBOLS.pop();
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "all slots tests passed");
process.exit(fails ? 1 : 0);
