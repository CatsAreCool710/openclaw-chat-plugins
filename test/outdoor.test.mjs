// Snowballs, duck hunt and fishing.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { makeOutdoor, weekKey } from "../packages/chat-games/lib/outdoor.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "outdoor-"));
let t = Date.UTC(2026, 11, 7, 18);
let r = 0.5;
const O = makeOutdoor({ file: path.join(dir, "o.json"), now: () => t, rand: () => r });
const noArt = (s) => !/[<>\\_|]{2,}|o<|。/.test(s);

console.log("snowballs");
r = 0.3;
let x = O.snow.throw({ from: "amy", target: "bob" });
ok(x.ok && /^amy throws a snowball at bob, and /.test(x.message) && x.message.includes("1 hit from 1 throw"), "a hit");
x = O.snow.throw({ from: "amy", target: "bob" });
ok(!x.ok && x.quiet && /packing/.test(x.message), "cooldown between throws");
t += 9000; r = 0.95;
x = O.snow.throw({ from: "amy", target: "bob" });
ok(/but /.test(x.message) && x.message.includes("1 hit from 2 throws"), "a miss");
t += 9000; r = 0.01;
x = O.snow.throw({ from: "amy", target: "bob" });
ok(x.message.includes("CRITICAL HIT!"), "a critical hit");
t += 9000;
ok(O.snow.throw({ from: "amy", target: "Juniper", botNick: "juniper" }).message.includes("sends it straight back"), "throwing at the bot backfires");
t += 9000;
ok(O.snow.throw({ from: "amy", target: "me" }).message.includes("own head"), "throwing at yourself");
t += 9000;
ok(O.snow.throw({ from: "amy", target: "" }).quiet, "no target asks whom");
ok(O.snow.stats("bob").message.startsWith("bob hasn't") && O.snow.stats("amy").message.includes("2 hits from 5 throws"), "personal stats");
ok(/this week: 1\. amy 2/.test(O.snow.stats().message), "weekly board");
ok(weekKey(Date.UTC(2026, 11, 7)) === "2026-12-07" && weekKey(Date.UTC(2026, 11, 13)) === "2026-12-07" && weekKey(Date.UTC(2026, 11, 14)) === "2026-12-14", "weeks start on Monday");

console.log("ducks");
ok(O.ducks.toggle("#c", "").message.startsWith("Ducks are off"), "off by default");
ok(O.ducks.bang("#c", "amy").message.includes("no duck"), "bang with no duck");
ok(O.ducks.toggle("#c", "on", "amy").message.includes("are on"), "switch on");
ok(O.ducks.tick().length === 0, "no duck before its time");
t += 91 * 60_000;
ok(O.ducks.tick().length === 0, "no duck while nobody has talked recently");
O.ducks.heard("#c"); t += 6 * 60_000; O.ducks.heard("#c");
let posts = O.ducks.tick();
ok(posts.length === 1 && posts[0].chan === "#c" && /quack/i.test(posts[0].text) && posts[0].text.includes("`bang") && noArt(posts[0].text), "a duck arrives in plain words");
ok(posts[0].text.startsWith("🦆 ") && /\\_[oOö]</.test(posts[0].art), "with a duck emoji, and the art kept apart");
ok(posts[0].kind === "arrive" && O.ducks.isWaiting("#c"), "spotted, waiting for the announcement");
ok(O.ducks.tick().length === 0, "only one duck at a time");
t += 30_000; // the bot takes a while to say it
ok(/no duck/.test(O.ducks.bang("#c", "amy").message), "can't shoot it before it's announced");
ok(O.ducks.announced("#c") && !O.ducks.isWaiting("#c") && !O.ducks.announced("#c"), "announced once: the clock starts");
t += 4500; r = 0.9;
x = O.ducks.bang("#c", "amy");
ok(/missed/.test(x.message) && O.ducks.hasDuck("#c") && /still here/.test(x.facts) && x.hint, "a miss leaves the duck");
ok(/reloading/.test(O.ducks.bang("#c", "amy").message), "reload after a miss");
r = 0.1;
x = O.ducks.befriend("#c", "bob");
ok(/bob .* in 4\.5 seconds! That's 1 duck friend\./.test(x.message) && !O.ducks.hasDuck("#c"), "someone else befriends it");
ok(x.art.includes("♥") && noArt(x.message), "befriend art is separate");
ok(x.facts === "bob: 4.5 seconds. That's 1 duck friend." && /made friends/.test(x.hint), "facts for the bot to keep, the telling is hers");
ok(O.ducks.bang("#c", "carl").message.includes("no duck"), "too late");
O.ducks.release("#c"); O.ducks.announced("#c"); t += 2000;
x = O.ducks.bang("#c", "carl");
ok(/carl .* in 2\.0 seconds! That's 1 duck shot\./.test(x.message), "a shot");
O.ducks.release("#c"); O.ducks.announced("#c");
t += 9 * 60_000;
posts = O.ducks.tick();
ok(posts.length === 1 && /flew|waddled|left/.test(posts[0].text), "an ignored duck leaves");
ok(posts[0].kind === "leave" && /\\_o>/.test(posts[0].art), "leaving art");
O.ducks.release("#c"); t += 9 * 60_000;
ok(O.ducks.tick().length === 0 && !O.ducks.hasDuck("#c"), "a duck never announced slips away quietly");
ok(O.ducks.artFans().length === 0 && /don't get/.test(O.ducks.duckArt("Kim", "")), "no art fans by default");
ok(/you'll get/.test(O.ducks.duckArt("Kim", "on")) && O.ducks.artFans()[0] === "Kim", "opt in to the art");
O.ducks.duckArt("dan", "on");
ok(/no more/.test(O.ducks.duckArt("dan", "off")) && O.ducks.artFans().length === 1, "opt out");
ok(/Ducks shot: 1\. carl 1\. Duck friends: 1\. bob 1\./.test(O.ducks.stats().message), "duck board");
ok(O.ducks.stats("amy").message.includes("1 miss"), "duck stats");
ok(O.ducks.toggle("#c", "off").message.includes("are off"), "switch off");
O.ducks.heard("#c"); t += 200 * 60_000; O.ducks.heard("#c");
ok(O.ducks.tick().length === 0, "no ducks when off");

console.log("fishing");
r = 0.999; // past the "nothing" chance; the last item in the weighted list (the legend)
x = O.fish.cast("amy");
ok(x.ok && x.legend && /legendary golden halibut, \d+(\.\d)? pounds \([\d.]+ kg\)! The legend is real! That's the first legendary golden halibut caught in here\./.test(x.message) && !/record/.test(x.message), "the legend; a first is not a record");
ok(O.fish.cast("amy").quiet, "cooldown between casts");
t += 31_000; r = 0.05;
x = O.fish.cast("amy");
ok(/The line|nibbled|seagull/.test(x.message), "sometimes nothing bites");
t += 31_000;
let seq = [0.5, 0.01, 0.5], i = 0; r = 0; // nothing-check 0.5 (bite), pick 0.01 (first: sockeye), weight
const O2 = makeOutdoor({ file: path.join(dir, "o2.json"), now: () => t, rand: () => seq[i++ % seq.length] });
x = O2.fish.cast("bob");
ok(/lands a sockeye salmon, \d+(\.\d)? pounds \([\d.]+ kg\)! That's the first sockeye salmon/.test(x.message), "an ordinary fish");
t += 31_000; seq = [0.5, 0.01, 0.9]; i = 0; // same species, heavier
x = O2.fish.cast("cal");
ok(/That's a new channel record for sockeye salmon, beating bob's \d+(\.\d)? pounds!/.test(x.message), "a record beats an earlier catch");
t += 31_000; seq = [0.5, 0.01, 0.0]; i = 0; // same species, lighter
x = O2.fish.cast("cal");
ok(!/record|first|personal best/.test(x.message), "a smaller one is just a fish");
t += 31_000; seq = [0.5, 0.01, 0.99]; i = 0;
x = O2.fish.cast("cal");
ok(/beating cal's own/.test(x.message), "beating your own record");
ok(O.fish.stats("amy").message.includes("biggest a") && O.fish.board().message.startsWith("Biggest catches: 1. amy"), "stats and board");

console.log("forget");
ok(O.forget("kim").includes("duck art setting") && O.ducks.artFans().length === 0, "forget clears the art setting");
ok(/snowball stats, duck stats, fishing stats/.test(O.forget("amy")) && O.fish.stats("amy").message.includes("hasn't"), "forget removes everything");
ok(JSON.parse(fs.readFileSync(path.join(dir, "o.json"), "utf8")).fish.records["legendary golden halibut"] === undefined, "and their records");

if (fails) { console.log(`${fails} failed`); process.exit(1); }
console.log("all outdoor tests passed");
