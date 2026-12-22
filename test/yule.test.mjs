// December reindeer, elf swears, the hatchet, and music for the fish.
import { makeOutdoor } from "../packages/chat-games/lib/outdoor.js";
import { musicKind } from "../packages/chat-games/lib/fishing.js";
import { cussesIn, SwearJar } from "../packages/chat-games/lib/swearjar.js";
let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const DEC = new Date(2026, 11, 22).getTime(), JUL = new Date(2026, 6, 1).getTime();
let t = DEC, q = [];
const rand = () => (q.length ? q.shift() : 0.5);
const mk = (o = {}) => makeOutdoor({ file: "", rand, now: () => t, ducks: { reindeer: true, ...o } });
const visit = (O, ...r) => { q = r; const a = O.ducks.release("#c"); O.ducks.announced("#c"); return a; };
{
  const O = mk();
  let a = visit(O, 0.1, 0.05);
  ok(/glowing red nose/.test(a.text) && O.ducks.visitor("#c").name === "reindeer", a.text);
  t += 3000; q = [0.1];
  let r = O.ducks.bang("#c", "amy", 50);
  ok(r.coin === 25 && /1 reindeer shot, and 25 slots credits for the glowing nose/.test(r.facts), r.facts);
  a = visit(O, 0.1, 0.3);
  ok(/elfed.up/i.test(a.text), a.text);
  q = [0.6]; r = O.ducks.bang("#c", "amy");
  ok(/missed/.test(r.facts) && O.ducks.here("#c"), "an elfed-up one is harder to hit");
  q = [0.8]; r = O.ducks.befriend("#c", "bob", 0);
  ok(r.coin === 0 && !/credits/.test(r.facts) && /reindeer friend/.test(r.facts), `and easier to befriend; no credits left, none promised: ${r.facts}`);
  a = visit(O, 0.9);
  ok(/🦆/.test(a.text) && a.art, "the rest are still ducks");
  q = [0.9, 0.1]; r = O.ducks.hatchet("#c", "cy");
  ok(/comes back like a boomerang/.test(r.facts), r.facts);
  r = O.ducks.hatchet("#c", "cy");
  ok(r.quiet && /fetching the hatchet/.test(r.message), r.message);
  q = [0.1]; r = O.ducks.hatchet("#c", "dee", 50);
  ok(r.coin === 10 && /1 hatchet hit/.test(r.facts) && !O.ducks.here("#c"), r.facts);
  ok(O.ducks.hatchet("#c", "dee").quiet, "nothing there: nothing thrown");
  ok(/1 reindeer shot/.test(O.ducks.stats("amy").message), O.ducks.stats("amy").message);
  t = JUL; ok(/🦆/.test(visit(O, 0.1, 0.05).text), "no reindeer in July");
  t = DEC; ok(/🦆/.test(visit(mk({ reindeer: false }), 0.1).text), "or when they're switched off");
}
{
  ok(cussesIn("that's elfing awesome, elf you!", DEC).length === 2, "elf swears count in December");
  ok(!cussesIn("that's elfing awesome, elf you!", JUL).length, "and not in July");
  ok(!cussesIn("the elf on the shelf saw himself", DEC).length, "a plain elf is fine");
  const J = new SwearJar({ file: "", now: () => t }); J.heard("amy", "elf you then! lol");
  ok(J.state.total === 5, "a nickel each");
}
{
  ok(musicKind('"Fishfuck" by "Gwar"') === "loud" && musicKind("some old country") === "mellow" && musicKind("disco") === "party", "kinds of music");
  const F = mk().fish;
  let r = F.music("amy", '"Loud Song" by "Gwar"');
  ok(r.ok && /headbanging/.test(r.message), r.message);
  ok(F.music("amy", "disco").quiet, "one song at a time");
  q = [0.5, 0.99]; r = F.cast("amy", { chan: "#c" });
  ok(/to the sound of "Loud Song" by "Gwar"/.test(r.message), r.message);
  t += 60_000; q = [0.5]; r = F.cast("amy", { chan: "#c" });
  ok(!/sound of/.test(r.message) && F.music("amy", "disco").quiet, "it lasts one cast, and the next song waits a bit");
  F.music("bob", "country"); q = [0.01]; r = F.cast("bob", { chan: "#c" });
  ok(!/Nothing but|nibbled|eyes the bait/.test(r.message), "mellow music always brings something");
  F.gulls.set("#c", { nick: "amy", at: t }); q = [0.1];
  ok(/one tail feather/.test(F.hatchet("#c", "amy").message) && !F.gullHere("#c") && F.hatchet("#c", "amy") === null, "a hatchet at the gull");
}
console.log(fails ? `${fails} FAILED` : "all yule tests passed"); process.exit(fails ? 1 : 0);
