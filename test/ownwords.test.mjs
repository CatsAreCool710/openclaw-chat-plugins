import { mustOf, toldWrong } from "../packages/chat-games/lib/ownwords.js";
let fails = 0;
const ok = (c, m) => { console.log(`  ${c ? "OK " : "BAD"} ${m}`); if (!c) fails++; };
const g = "amy casts a line and reels in... a sockeye salmon, 9.5 pounds! That's amy's best yet.";
const m = mustOf(g, { names: ["amy", "bob"] });
ok(m.names.join() === "amy" && m.numbers.join() === "9.5", "names and numbers picked out");
ok(toldWrong("Well look at amy, hauling up a 9.5 pound sockeye like she owns the river. New best!", m) === "", "a free telling passes");
ok(/9\.5/.test(toldWrong("Well look at amy, hauling up a fat sockeye salmon. New best!", m)), "a lost number fails");
ok(/amy/.test(toldWrong("A 9.5 pound sockeye salmon, new best!", m)), "a lost name fails");
ok(/made up 12/.test(toldWrong("amy lands a 9.5 pound sockeye salmon after 12 minutes", m)), "a made-up number fails");
ok(toldWrong("amy, 9.5 out of ten for style", m) !== "", "something else entirely fails");
const w = mustOf("amy throws the pike at bob and misses. It slaps the dock. `fish for another.", { names: ["amy", "bob"] });
ok(toldWrong("amy nails it, the pike lands a direct hit on bob, `fish for more", w) !== "", "a miss told as a hit fails");
ok(toldWrong("amy hurls the pike at bob and misses by a mile, slapping the dock. `fish for another", w) === "", "a miss told as a miss passes");
ok(/`fish/.test(toldWrong("amy hurls the pike at bob and misses, slapping the dock", w)), "a lost command fails");
ok(toldWrong("amy bought two beers", mustOf("amy buys 2 beers.", { names: ["amy"] })) === "", "a spelled-out number counts");
ok(toldWrong("sammy bought 2 beers", mustOf("sam buys 2 beers.", { names: ["sam"] })) !== "", "part of another nick doesn't count");
{ const b = mustOf("ann gets a 7 out of 10.", { names: ["ann"], bit: true }); ok(!toldWrong("ann, 7 out of 10, and that's 3 more than the fence got.", b) && toldWrong("ann gets a 9 out of 10.", b) === "left out 7", "a bit may make up numbers, not change them"); }
{ const b = mustOf("amy says the line and the bot can't resist.", { names: ["amy"], bit: true }); ok(toldWrong("Oh amy, that wins the whole evening.", b) === "", "a bit isn't a miss told as a hit"); }
{ const N = { nicknames: { samuel: ["sam"] }, names: ["samuel", "amy"] }, m = mustOf("samuel reels in a boot.", N);
  ok(toldWrong("Sam, you reeled in a boot. Classy.", m) === "", "a nickname counts as the name"); ok(toldWrong("samuelcat reels in a soggy boot", m) === "", "so does a cat name");
  ok(/left out/.test(toldWrong("Somebody reeled in a boot.", m)) && /left out/.test(toldWrong("The same boot, reeled in again.", m)), "leaving them out is still wrong"); }
console.log(fails ? `${fails} FAILED` : "all ownwords tests passed"); process.exit(fails ? 1 : 0);
