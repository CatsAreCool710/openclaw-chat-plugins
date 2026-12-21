// Fishing: eating, cooking and throwing what's in the creel, the seagull war (Boss Gull, cannon,
// Alka-Seltzer, bribes, grabbing the gull) and the inventory line.
import { Fishing } from "../packages/chat-games/lib/fishing.js";
import { ACHIEVEMENTS } from "../packages/chat-games/lib/achievements.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
let t = Date.UTC(2026, 11, 20, 20);
let seq = [], i = 0;
const rand = () => (i < seq.length ? seq[i++] : 0.5);
const roll = (...xs) => { seq = xs; i = 0; };
const store = { state: {}, save() {} };
const F = new Fishing(store, { rand, now: () => t, thiefChance: 1, biteChance: 0 });
const C = "#c";
const P = () => store.state.fish.players;
const put = (nick, item) => { F.creel(nick); (P()[nick] ??= { nick, casts: 0, fish: 0, junk: 0, total: 0, best: null, species: {}, creel: [] }).creel.push({ at: t, lbs: 0, ...item }); };
F.stats("x"); // sets up the store

console.log("eat, cook, throw");
put("amy", { name: "old rubber boot", junk: true });
put("amy", { name: "sockeye salmon", lbs: 6 });
P().amy.total = 6;
ok(F.find("amy", "boot")?.name === "old rubber boot" && F.find("amy", "the sockeye")?.name === "sockeye salmon" && !F.find("amy", "halibut"), "find a creel item by a word");
roll(0.9); // not burnt; picks a dish
let r = F.cook("amy", "sockeye");
ok(r.ok && /cooks the 6 pound sockeye salmon into/.test(r.message) && P().amy.creel.some((f) => f.dish) && P().amy.total === 0, `cook: ${r.message}`);
ok(/plate of/.test(F.creel("amy").message) && /dish/.test(F.creel("amy").message), "the dish shows in the creel");
r = F.eat("amy", "salmon");
ok(r.ok && !P().amy.creel.some((f) => f.dish) && P().amy.meals === 1, `eat the dish: ${r.message}`);
r = F.eat("amy", "boot");
ok(r.ok && /boot/.test(r.message) && P().amy.junkEaten === 1, `eat junk: ${r.message}`);
ok(F.eat("amy", "boot").quiet, "nothing left to eat");
ok(F.cook("amy", "").quiet, "nothing to cook");
put("amy", { name: "sockeye salmon", lbs: 6 });
roll(0.01); // burnt
r = F.cook("amy", "fish");
ok(/charcoal/.test(r.message) && P().amy.creel[0].junk && P().amy.burnt === 1, `burnt: ${r.message}`);
put("amy", { name: "old rubber boot", junk: true });
roll(0.5);
r = F.throwIt("amy", "boot");
ok(r.ok && /hurls the old rubber boot out over the water: \d+ feet! That sets the mark/.test(r.message), `throw into the water: ${r.message}`);
put("amy", { name: "old rubber boot", junk: true });
roll(0.99);
r = F.throwIt("amy", "boot");
ok(/new channel record for throwing an old rubber boot/.test(r.message), `a record: ${r.message}`);
ok(/old rubber boot, \d+ feet by amy/.test(F.throwBoard().message), "the throw board");
put("amy", { name: "old rubber boot", junk: true });
roll(0.5, 0.1, 0.1, 0.1); // distance, hits, body part, lands in their creel
r = F.throwIt("amy", "boot", "bob", { present: () => true });
ok(/hits bob square in the/.test(r.message) && /bob's creel/.test(r.message) && P().bob.creel.some((f) => f.name === "old rubber boot" && f.from === "amy"), `hits: ${r.message}`);
ok(F.throwIt("bob", "boot", "bob").quiet && F.throwIt("bob", "boot", "carl", { present: () => false }).quiet, "not at yourself, not at someone away");
ok(/old rubber boot/.test(F.inventory("bob")) && F.inventory("nobody") === "", "inventory line");

console.log("the newest catch, not the record");
put("dan", { name: "king salmon", lbs: 85.4, at: t - 60_000 });
put("dan", { name: "sockeye salmon", lbs: 9.5, at: t });
roll(0.9);
r = F.cook("dan", "salmon");
ok(/9.5 pound sockeye salmon/.test(r.message) && F.find("dan", "king"), `cook salmon takes the newest: ${r.message}`);
put("dan", { name: "pink salmon", lbs: 3, at: t + 1 });
r = F.eat("dan", "");
ok(/3 pound pink salmon|pink salmon/.test(r.message) && F.find("dan", "king"), `a bare eat takes the newest: ${r.message}`);
ok(F.find("dan", "biggest").name === "king salmon", "biggest still means biggest");

console.log("the seagull war");
const land = (nick, boss = false) => { roll(0.5, 0.01, 0.6, 0.5, 0.0, boss ? 0.01 : 0.5); const x = F.cast(nick, { chan: C, timed: true }); t += 40_000; return x; };
r = land("amy");
ok(r.thief === "seagull" && F.gullHere(C), `a seagull after the catch: ${r.message}`);
roll(0.1);
r = F.cannon(C, "bob");
ok(/KABOOM! bob fires grapeshot and the seagull is gone/.test(r.message) && /amy keeps the sockeye salmon/.test(r.message) && !F.gullHere(C), `cannon: ${r.message}`);
r = land("amy");
roll(0.1);
r = F.seltzer(C, "amy");
ok(/Alka-Seltzer/.test(r.message) && /amy keeps/.test(r.message), `seltzer: ${r.message}`);
r = land("amy");
put("amy", { name: "soggy fishing regulations booklet", junk: true });
r = F.bribe(C, "amy", "booklet");
ok(/offers the soggy fishing regulations booklet/.test(r.message) && !F.find("amy", "booklet"), `bribe: ${r.message}`);
r = land("amy");
roll(0.1, 0.5);
r = F.grab(C, "bob");
ok(/grabs the seagull mid-heist/.test(r.message) && F.find("bob", "seagull"), `grab: ${r.message}`);
roll(0.9);
r = F.cook("bob", "seagull");
ok(/seagull roast|beach chicken|seagull wings|seagull pot pie/.test(r.message), `cook the gull: ${r.message}`);
r = land("amy", true);
ok(/Boss Gull/.test(r.message), `the Boss Gull: ${r.message}`);
ok(/doesn't shoo/.test(F.shoo(C, "bob").message) && F.gullHere(C), "the Boss Gull doesn't shoo");
roll(0.9);
r = F.bang(C, "bob");
ok(/One more hit/.test(r.message) && F.gullHere(C), `first hit: ${r.message}`);
roll(0.9);
r = F.bang(C, "carl");
ok(/BOOM!/.test(r.message) && !F.gullHere(C) && P().carl.bossGulls === 1, `second hit: ${r.message}`);
r = F.warStatus();
ok(/gulls 0, channel 5/.test(r.message) && /Boss Gull has been beaten 1 time/.test(r.message) && /cannon 1/.test(r.message), `war: ${r.message}`);
ok(F.cannon(C, "bob") === null && F.grab(C, "bob") === null, "nothing to fire at");
ok(new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length && ACHIEVEMENTS.some((a) => a.id === "fish-boss"), "new achievements");

console.log(fails ? `${fails} FAILED` : "all fishing creel tests passed");
process.exit(fails ? 1 : 0);
