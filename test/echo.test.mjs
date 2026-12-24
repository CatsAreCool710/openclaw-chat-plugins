// The bot's own sentence repeating the game text (replies like ones seen in a channel).
import { dropEchoes, dropHonestly, dropSlights, splitAtGameTexts } from "../packages/chat-games/lib/echo.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const is = (a, b, l) => ok(a === b, `${l}: ${a}`);

const duck = "amy: 7.6 seconds. That's 2 ducks shot. A new personal best!";
is(dropEchoes(`🦆💥 Bang! That casino duck didn't stand a chance — amy put it down in 7.6 seconds. ${duck} Seven seconds, boss — you went from a near miss to fastest trigger finger in one duck.`, [duck]),
  `🦆💥 Bang! ${duck} Seven seconds, boss — you went from a near miss to fastest trigger finger in one duck.`, "the time said twice");
const d2 = "amy: 51.3 seconds. That's 1 duck shot.";
is(dropEchoes(`🦆 Duck down — amy dropped the snowbound one in 51.3 seconds with one well-aimed bang. ${d2} Second duck of the night for you, Bob leads at ten, but nobody's counting.`, [d2]),
  `🦆 ${d2} Second duck of the night for you, Bob leads at ten, but nobody's counting.`, "an opening emoji stays");
const cherry = "amy bets 10 and spins: cherry, lemon, lemon. A cherry: your bet back. amy has 95 credits.";
is(dropEchoes(`A lone cherry shows up and hands the ten right back. ${cherry} Not a win, not a loss — the machine's just borrowing your money for a bit.`, [cherry]),
  `${cherry} Not a win, not a loss — the machine's just borrowing your money for a bit.`, "ten for 10");
const c2 = "bob bets 5: cherry, bell, lemon. A cherry: your bet back. bob has 95 credits.";
is(dropEchoes(`${c2} A cherry: your bet back. One cherry out of three — the machine's testing you, Bob.`, [c2]),
  `${c2} One cherry out of three — the machine's testing you, Bob.`, "a game sentence said again");
const trick = "bob bets 5 and spins: cherry, lemon, lemon. A cherry: your bet back. bob has 45 credits. The lights start flashing: your next spin pays double winnings.";
is(dropEchoes(`${trick} Another refund — and the machine's throwing you a bone this time: your next spin pays double winnings. The flashing lights mean business, Bob.`, [trick]),
  `${trick} The flashing lights mean business, Bob.`, "five words in a row");
const cast = "bob casts a line and waits for a bite.";
is(dropEchoes(`${cast} 🎣 Line's back in the water — no reel prompt this time, so whatever's down there gets an honest nibble. Fingers crossed, Bob.`, [cast]),
  `${cast} Fingers crossed, Bob.`, "talking about its prompt");
const plain = "bob: 22.6 seconds. That's 9 ducks shot.";
const fine = `That tiny watering can never touched a leaf. ${plain} Nine down tonight.`;
is(dropEchoes(fine, [plain]), fine, "nothing repeated: left alone");
is(dropEchoes("No game text here, 7.6 seconds.", [plain]), "No game text here, 7.6 seconds.", "no game text in it: left alone");
const g = "amy keeps the pink salmon, 5.9 pounds!";
is(dropEchoes(`${g.slice(0, -1)}, and that's the best of the night`, [g]), `${g.slice(0, -1)}, and that's the best of the night`, "game text without its full stop");

console.log("honestly");
is(dropHonestly("Oh sure. Honestly at this point it might as well order a sandwich."), "Oh sure. At this point it might as well order a sandwich.", "no comma");
is(dropHonestly("Honestly, that's fine."), "That's fine.", "with a comma");
is(dropSlights("You limp-wristed discount lumberjack."), "You discount lumberjack.", "a slight comes off, the insult stays");
is(dropSlights("I am not mincing words about a crippled server."), "I am not mincing words about a crippled server.", "ordinary words stay");
is(dropHonestly("It was, honestly, fine."), "It was, fine.", "in the middle");
is(dropHonestly("I honestly don't know."), "I honestly don't know.", "left alone when it isn't the opener");

console.log("two games in one reply");
const castT = "bob casts a line and waits for a bite.";
const feedT = "cy tosses the duck some bread. It gobbles the lot.";
const both = `🎣 The line is out and the wait begins, ${castT} Here's hoping whatever bites hasn't read the reviews. 🦆 ${feedT} That duck has no manners.`;
const parts = splitAtGameTexts(both, [feedT, castT]);
ok(parts.length === 2 && parts[0] === `🎣 The line is out and the wait begins, ${castT} Here's hoping whatever bites hasn't read the reviews.` &&
  parts[1] === `🦆 ${feedT} That duck has no manners.`, `one message each, lead-ins kept: ${JSON.stringify(parts)}`);
ok(splitAtGameTexts(`Wow. ${castT}`, [castT, feedT]).length === 1, "one game's text: left alone");
ok(splitAtGameTexts(`${castT}${feedT}`, [castT, feedT]).length === 2, "back to back with no sentence between: split at the second");

// its only line of voice shares an amount with the news: it stays (an achievement isn't left bare)
{
  const ach = "🏅 Achievement: amy earned Swear jar patron (put $10 of their own in the swear jar)! That's 10 credits for the slots wallet.";
  const own = "Amy paid ten bucks of her own money into the jar, which is either progress or a cry for help.";
  is(dropEchoes(`${own} ${ach}`, [ach]), `${own} ${ach}`, "the bot's only line, sharing an amount, stays");
  is(dropEchoes(`Swear jar patron, Amy! ${own} ${ach}`, [ach]), `Swear jar patron, Amy! ${ach}`, "with another line of its own left, the amount echo still goes");
}

console.log(fails ? `${fails} FAILED` : "all echo tests passed");
process.exit(fails ? 1 : 0);
