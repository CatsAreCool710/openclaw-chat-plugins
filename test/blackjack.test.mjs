// Blackjack: hand totals, the dealer's rule, every way a hand ends and what it pays, doubling, the
// shared slots wallet, timeouts, surviving a restart, the shoe, and credits never made or lost.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Slots } from "../packages/chat-games/lib/slots.js";
import { Blackjack, total, isBlackjack, describe, dealerPlays, RULES, RANKS, DECKS, RESHUFFLE_AT } from "../packages/chat-games/lib/blackjack.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bj-"));
const file = path.join(dir, "slots.json");
let t = Date.UTC(2026, 11, 8, 20);
const W = new Slots({ file, now: () => t, cooldownMs: 0 });
const B = new Blackjack({ wallet: W, now: () => t });
// the next cards out of the shoe, in order: player, dealer (up), player, dealer (hole), then hits and
// the dealer's draws. Under them, enough filler that no deal reshuffles.
const FILL = Array(RESHUFFLE_AT + 20).fill("7");
const stack = (...cards) => { B.state.shoe = [...FILL, ...cards.reverse()]; };
const credits = (nick) => W.player(nick)?.credits;
const deal = (nick, bet, ...cards) => { t += 1000; stack(...cards); return B.deal({ nick, chan: "#c", bet }); };

console.log("totals");
ok(total(["A", "K"]).total === 21 && isBlackjack(["A", "K"]) && isBlackjack(["10", "A"]), "ace and a ten is blackjack");
ok(total(["A", "A"]).total === 12 && total(["A", "A"]).soft && total(["A", "A", "9"]).total === 21, "two aces are 12, and 21 with a nine");
ok(total(["A", "6"]).total === 17 && total(["A", "6"]).soft && describe(["A", "6"]) === "ace and six, soft 17", "a soft 17 says so");
ok(total(["A", "6", "10"]).total === 17 && !total(["A", "6", "10"]).soft && describe(["A", "6", "10"]) === "ace, six and ten, 17", "the ace drops to 1 rather than bust");
ok(total(["10", "6", "A", "4"]).total === 21 && total(["K", "Q", "2"]).total === 22 && !isBlackjack(["A", "5", "5"]), "hard totals, a bust, three-card 21 isn't blackjack");
ok(describe(["J", "Q"]) === "jack and queen, 20" && describe(["A", "K"]) === "ace and king, 21", "faces count 10; 21 is never called soft");

console.log("the dealer");
const draws = (...cs) => () => cs.shift();
ok(dealerPlays(["A", "6"], draws("2")).length === 3, "hits a soft 17");
ok(dealerPlays(["10", "7"], draws("2")).length === 2, "stands on a hard 17");
ok(dealerPlays(["10", "6"], draws("5")).join() === "10,6,5", "hits 16");
ok(dealerPlays(["A", "7"], draws("2")).length === 2, "stands on a soft 18");
RULES.hitSoft17 = false;
ok(dealerPlays(["A", "6"], draws("2")).length === 2, "and with the other rule, stands on a soft 17");
RULES.hitSoft17 = true;

console.log("the first hand explains itself");
let r = deal("amy", "", "9", "10", "K", "7"); // amy 9 K = 19, dealer shows 10
ok(r.ok && !r.done && /^amy bets 5\. amy has nine and king, 19, and the dealer shows a ten\. `hit or `stand\?/.test(r.message), r.message);
ok(/First hand: get closer to 21/.test(r.message) && /Same credits as slots/.test(r.message) && r.message.length < 350, "the rules, in one line");
ok(!/\p{Extended_Pictographic}/u.test(r.message) && !/hearts|spades|clubs|diamonds/.test(r.message), "cards are words, ranks only");
ok(credits("amy") === 95, "the bet comes out at the deal");
r = B.stand({ nick: "amy" });
ok(r.done && r.outcome === "win" && /^amy stands on 19\. The dealer has ten and seven: 17\. amy wins 5 and has 105 credits\.$/.test(r.message) && credits("amy") === 105, r.message);
ok(r.hint && /Don't repeat the cards/.test(r.hint) && r.chan === "#c", "a hint, and the channel");
r = deal("amy", "10", "9", "10", "K", "7");
ok(!/First hand/.test(r.message), "not again");
B.stand({ nick: "amy" });

console.log("how hands end");
let b = credits("amy");
deal("amy", "10", "10", "10", "7", "9"); r = B.stand({ nick: "amy" }); // 17 against 19
ok(r.outcome === "lose" && /amy loses 10 and has \d+ credits left\.$/.test(r.message) && credits("amy") === b - 10, r.message);
b = credits("amy");
deal("amy", "10", "10", "10", "8", "8"); r = B.stand({ nick: "amy" }); // 18 against 18
ok(r.outcome === "push" && /A push: amy gets the 10 back/.test(r.message) && credits("amy") === b, r.message);
b = credits("amy");
deal("amy", "10", "10", "10", "8", "6", "K"); r = B.stand({ nick: "amy" }); // dealer 16 draws a king
ok(r.outcome === "win" && /The dealer has ten and six, then draws king: 26, bust\./.test(r.message) && credits("amy") === b + 10, r.message);
b = credits("amy");
deal("amy", "10", "10", "10", "6", "2", "2", "3"); r = B.stand({ nick: "amy" }); // dealer 12 draws 2, 3: 17
ok(r.outcome === "lose" && /The dealer has ten and two, then draws two and three: 17\./.test(r.message) && credits("amy") === b - 10, r.message);
b = credits("amy");
deal("amy", "10", "10", "10", "6", "8", "K"); r = B.hit({ nick: "amy" });
ok(r.done && r.how === "bust" && /^amy draws a king: ten, six and king, 26\. Bust! amy loses 10/.test(r.message) && credits("amy") === b - 10, r.message);
ok(!/The dealer/.test(r.message), "a bust doesn't wait for the dealer");
b = credits("amy");
deal("amy", "10", "10", "10", "6", "9", "5", "8"); // 16, hits a five: 21 stands by itself
r = B.hit({ nick: "amy" });
ok(r.done && /^amy draws a five: ten, six and five, 21\. The dealer has ten and nine: 19\. amy wins 10/.test(r.message), r.message);
b = credits("amy");
deal("amy", "10", "2", "10", "3", "9", "2", "4", "5"); // 2 3, then 2 4 5: five cards, 16
B.hit({ nick: "amy" }); B.hit({ nick: "amy" });
r = B.hit({ nick: "amy" });
ok(r.done && r.how === "charlie" && /Five cards without busting, a five-card Charlie! amy wins 10/.test(r.message) && credits("amy") === b + 10, r.message);
r = deal("amy", "10", "2", "10", "3", "9", "2", "A"); r = B.hit({ nick: "amy" });
ok(!r.done && /amy draws a two: two, three and two, 7\./.test(r.message), "an ordinary hit asks again: " + r.message);
r = B.hit({ nick: "amy" });
ok(!r.done && /amy draws an ace: two, three, two and ace, soft 18\. `hit or `stand\?$/.test(r.message), r.message);
B.stand({ nick: "amy" });

console.log("blackjacks");
b = credits("amy");
r = deal("amy", "10", "A", "9", "K", "7");
ok(r.done && r.outcome === "blackjack" && /Blackjack! The dealer had nine and seven\. amy wins 15 \(3 to 2\)/.test(r.message) && credits("amy") === b + 15, r.message);
b = credits("amy");
r = deal("amy", "5", "K", "9", "A", "7");
ok(r.net === 7 && credits("amy") === b + 7, "3 to 2 on 5 is 7, rounded down");
b = credits("amy");
r = deal("amy", "10", "A", "A", "K", "Q");
ok(r.outcome === "push" && /the dealer has one too: ace and queen/.test(r.message) && credits("amy") === b, r.message);
b = credits("amy");
r = deal("amy", "10", "9", "A", "9", "K");
ok(r.done && r.how === "dealerBlackjack" && /The dealer turns over a king: blackjack\. amy loses 10/.test(r.message) && credits("amy") === b - 10, r.message);
r = deal("amy", "10", "9", "K", "9", "A");
ok(r.done && r.how === "dealerBlackjack", "under a ten too");
r = deal("amy", "10", "9", "A", "9", "7");
ok(!r.done && B.hand("amy"), "an ace showing without blackjack: play on");
B.stand({ nick: "amy" });
r = deal("amy", "10", "9", "7", "9", "A");
ok(!r.done, "the dealer doesn't look under a seven (the ace stays hidden)");
r = B.stand({ nick: "amy" });
ok(/The dealer has seven and ace: 18\./.test(r.message) && r.outcome === "push", r.message);

console.log("doubling");
b = credits("amy");
r = deal("amy", "10", "6", "10", "5", "7", "K", "10"); // 11 against a ten showing
ok(/`hit, `stand or `double\?/.test(r.message), "11 may double");
r = B.double({ nick: "amy" });
ok(r.done && r.bet === 20 && /^amy doubles to 20 and draws a king: six, five and king, 21\. The dealer has ten and seven: 17\. amy wins 20/.test(r.message) && credits("amy") === b + 20, r.message);
b = credits("amy");
deal("amy", "10", "5", "10", "4", "9", "2"); // 9, draws a two: 11, dealer 19
r = B.double({ nick: "amy" });
ok(r.outcome === "lose" && credits("amy") === b - 20, "a doubled loss costs both bets");
b = credits("amy");
deal("amy", "10", "6", "10", "5", "9", "K");
r = B.hit({ nick: "amy" }); // 21 by hitting, settles
deal("amy", "10", "6", "10", "3", "9", "2");
B.hit({ nick: "amy" });
r = B.double({ nick: "amy" });
ok(!r.ok && /only double on your first two cards/.test(r.message), "not after a hit");
B.stand({ nick: "amy" });
r = deal("amy", "10", "10", "10", "2", "9");
ok(/`hit or `stand\?/.test(r.message) && !/double/.test(r.message), "12 isn't offered a double");
r = B.double({ nick: "amy" });
ok(!r.ok && /only double on a hard 9, 10 or 11/.test(r.message) && B.hand("amy"), "and can't: " + r.message);
B.stand({ nick: "amy" });
r = deal("amy", "10", "A", "10", "9", "9");
ok(!r.ok === false && !B.double({ nick: "amy" }).ok, "nor a soft 20");
B.stand({ nick: "amy" });
W.player("amy").credits = 15;
r = deal("amy", "10", "6", "10", "5", "9");
ok(!/double/.test(r.message) && /doubling takes another 10 credits and you have 5/.test(B.double({ nick: "amy" }).message), "not without the credits");
b = credits("amy");
r = B.stand({ nick: "amy" });
W.player("amy").credits = 200;
b = credits("amy");
deal("amy", "10", "5", "10", "5", "9", "Q");
r = B.double({ nick: "amy" }); // 10, then 20 against 19
ok(r.outcome === "win" && credits("amy") === b + 20, "a doubled win pays both bets");
b = credits("amy");
const st = W.player("amy").bj;
ok(st.doubles === 3 && st.doubleWins === 2, `doubles counted (${st.doubles}, ${st.doubleWins} won)`);

console.log("one hand each, and the commands");
deal("amy", "10", "10", "10", "7", "9");
r = B.deal({ nick: "amy", chan: "#c", bet: "10" });
ok(!r.ok && /already have a hand going: amy has ten and seven, 17, and the dealer shows a ten/.test(r.message), r.message);
ok(/amy has ten and seven, 17/.test(B.show("Amy").message), "`bj hand shows it");
B.stand({ nick: "AMY" });
for (const f of ["hit", "stand", "double", "show"]) {
  const x = B[f]({ nick: "zed" }) ?? {};
  ok(!(f === "show" ? B.show("zed") : x).ok && /zed, you don't have a blackjack hand\. `bj deals one/.test((f === "show" ? B.show("zed") : x).message), `${f} without a hand`);
}
ok(!B.deal({ nick: "bob", chan: "#c", bet: "lots" }).ok && /Bet 1 to 50 credits, like `bj 10/.test(B.deal({ nick: "bob", chan: "#c", bet: "zero" }).message) && !B.hand("bob"), "a bet has to be a number, and nothing's dealt");
ok(deal("bob", "500", "10", "10", "7", "9").bet === undefined && B.hand("bob").bet === 50, "50 at most");
B.stand({ nick: "bob" });
// two people at once, each against their own dealer
t += 1000; stack("10", "10", "9", "7", "10", "10", "8", "9");
B.deal({ nick: "cy", chan: "#c", bet: "10" }); B.deal({ nick: "dee", chan: "#d", bet: "10" });
ok(B.hand("cy").player.join() === "10,9" && B.hand("dee").player.join() === "10,8" && B.hand("dee").chan === "#d", "two hands at once");
ok(B.stand({ nick: "dee" }).outcome === "lose" && B.stand({ nick: "cy" }).outcome === "win", "settled apart");

console.log("the wallet is the slots wallet");
W.player("cy").credits = 4;
r = deal("cy", "20", "10", "10", "7", "9");
ok(B.hand("cy").bet === 4 && credits("cy") === 0, "you can only bet what you have");
B.stand({ nick: "cy" });
r = deal("cy", "", "10", "10", "9", "7");
ok(/^The house spots cy 100 credits\. cy bets 5\./.test(r.message) && credits("cy") === 95, r.message);
B.stand({ nick: "cy" });
W.player("cy").credits = 0;
ok(/tops you up again tomorrow/.test(B.deal({ nick: "cy", chan: "#c", bet: "" }).message) && /tops you up again tomorrow/.test(W.spin({ nick: "cy", bet: "" }).message), "one top-up a day, across both games");
// everything on the table isn't broke: no top-up from the slots until the hand is settled
W.player("fay") ?? W.fund("fay");
W.player("fay").credits = 40;
deal("fay", "40", "10", "10", "7", "9");
r = W.spin({ nick: "fay", bet: "1" });
ok(!r.ok && /your credits are on the blackjack table/.test(r.message) && credits("fay") === 0 && !W.player("fay").topUp, r.message);
B.stand({ nick: "fay" });
ok(credits("fay") === 0 && /The house spots fay 100/.test(W.spin({ nick: "fay", bet: "1" }).message), "settled and lost: now the top-up");
ok(!W.spin({ nick: "gus", bet: "lots" }).ok && !W.player("gus"), "a bad bet leaves no player record");
b = credits("amy");
const sp = W.spin({ nick: "amy", bet: "5" });
ok(sp.ok && W.player("amy").credits === b + sp.net, "slots spends the same credits"); // a losing spin can cost more or less than the bet (a boom, say)
ok(/amy has \d+ credits \(1 spin, .*; \d+ blackjack hands, \d+ won\)/.test(W.credits("amy").message), W.credits("amy").message);

console.log("timeouts and restarts");
deal("eve", "10", "10", "10", "6", "9");
t += 60_000;
ok(B.tick().length === 0, "a minute is fine");
B.hit({ nick: "nobody" });
t += 61_000;
let tk = B.tick();
ok(tk.length === 1 && /^eve went quiet, so eve stands on 16\. The dealer has ten and nine: 19\. eve loses 10/.test(tk[0].message) && tk[0].chan === "#c" && !B.hand("eve"), tk[0]?.message);
deal("eve", "10", "10", "10", "6", "9", "4");
t += 100_000;
B.hit({ nick: "eve" }); // acting resets the clock
t += 100_000;
ok(B.tick().length === 0 && B.hand("eve"), "a hit restarts the two minutes");
b = credits("eve");
{
  const W2 = new Slots({ file, now: () => t, cooldownMs: 0 });
  const B2 = new Blackjack({ wallet: W2, now: () => t });
  ok(B2.hand("eve")?.player.join() === "10,6,4" && W2.player("eve").credits === b, "a restart keeps the hand and the credits");
  const shoeLen = B2.state.shoe.length;
  r = B2.stand({ nick: "eve" });
  ok(r.outcome === "win" && W2.player("eve").credits === b + 20 && B2.state.shoe.length === shoeLen, "and settles it (the dealer's 19 stands)");
}

console.log("the shoe");
{
  const W3 = new Slots({ cooldownMs: 0 }), B3 = new Blackjack({ wallet: W3 });
  B3.shuffle();
  const n = B3.state.shoe.length;
  const counts = Object.fromEntries(RANKS.map((x) => [x, B3.state.shoe.filter((c) => c === x).length]));
  ok(n === 52 * DECKS && RANKS.every((x) => counts[x] === 4 * DECKS), `${DECKS} decks, ${4 * DECKS} of each rank`);
  B3.state.shoe = B3.state.shoe.slice(0, RESHUFFLE_AT - 1);
  B3.deal({ nick: "x", chan: "#c" });
  ok(B3.state.shoe.length === 52 * DECKS - 4, "a short shoe is shuffled before the deal");
  // a natural blackjack ends the hand at once, and then there's nothing to hit: deal until one is still going
  for (let i = 0; i < 50 && !B3.hand("x"); i++) B3.deal({ nick: "x", chan: "#c" });
  B3.state.shoe = [];
  W3.player("x"); B3.hit({ nick: "x" });
  // reshuffled: the hit took one card, and a settled hand lets the dealer draw a few more
  ok(B3.state.shoe.length >= 52 * DECKS - 10, "an empty shoe mid-hand is shuffled too");
}

console.log("credits are never made or lost");
{
  const W4 = new Slots({ cooldownMs: 0 }), B4 = new Blackjack({ wallet: W4 });
  let bad = 0, net = {}, start = {};
  const acts = ["hit", "stand", "double", "hit"];
  for (let i = 0; i < 20000; i++) {
    const nick = `p${i % 7}`;
    const f = W4.fund(nick);
    if (f.broke) { W4.player(nick).topUp = ""; continue; }
    start[nick] ??= 100;
    const before = W4.player(nick).credits;
    let x = B4.deal({ nick, chan: "#c", bet: String(1 + (i % 60)) });
    if (!x.ok) continue;
    let guard = 0;
    while (!x.done && guard++ < 20) x = B4[acts[(i + guard) % 4]]({ nick });
    if (!x.done) { bad++; continue; }
    const after = W4.player(nick).credits;
    if (after - before !== x.net || after < 0 || !Number.isInteger(after)) bad++;
  }
  const sane = Object.values(W4.state.players).every((p) => p.bj.hands === p.bj.wins + p.bj.losses + p.bj.pushes && p.credits >= 0);
  ok(bad === 0 && sane && !Object.keys(B4.hands).length, `20000 random hands: every credit accounted for, stats add up (${bad} bad)`);
}

console.log("boards and forgetting");
ok(/^Blackjack, most hands won: 1\. amy \d+ of \d+/.test(B.board().message), B.board().message);
deal("amy", "10", "10", "10", "6", "9");
ok(B.forget("Amy") === "blackjack hand" && !B.hand("amy") && B.forget("amy") === "", "forget drops an open hand");
ok(W.forget("amy") === "slots and blackjack credits" && !W.player("amy"), "and the slots side the credits");
ok(JSON.parse(fs.readFileSync(file, "utf8")).players.cy.bj.hands >= 3, "saved with the credits");

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "all blackjack tests passed");
process.exit(fails ? 1 : 0);
