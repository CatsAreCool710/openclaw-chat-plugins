// Fishing tricks: the bite, the fight, thieves, tangles, bait, specials, keep/release/give, the
// species collection; and achievements across games.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Fishing, SPECIES, CATCHES, SPECIALS, COINS } from "../packages/chat-games/lib/fishing.js";
import { Achievements, announceLine, ACHIEVEMENTS } from "../packages/chat-games/lib/achievements.js";
import { buildStats } from "../packages/chat-games/lib/stats.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fishtricks-"));
let t = Date.UTC(2026, 11, 7, 20);
let seq = [], i = 0;
const rand = () => (i < seq.length ? seq[i++] : 0.5);
const roll = (...xs) => { seq = xs; i = 0; };
const store = { state: {}, saved: 0, save() { this.saved++; } };
const F = new Fishing(store, { rand, now: () => t, thiefChance: 0.25, biteChance: 0.5 });
const C = "#c";
const timed = { chan: C, timed: true };
const sockeye = 0.01; // the first in the weighted list
// a roll inside a catch's slice of the weighted list (no specials or coins offered)
const sliceOf = (name, extra = []) => { const list = [...CATCHES, ...extra]; const total = list.reduce((a, c) => a + c.w, 0); let before = 0;
  for (const c of list) { if (c.name === name) return (before + c.w / 2) / total; before += c.w; } throw new Error(name); };
const king = sliceOf("king salmon");
// a cast's announcement goes out right away (the wait for a bite starts then)
const cast0 = F.cast.bind(F); F.cast = (...a) => { const r = cast0(...a); if (r.waiting) F.arm(C, r.message); return r; };
const reel0 = F.reel.bind(F); F.reel = (...a) => { const r = reel0(...a); if (/^Fish on/.test(r?.message ?? "")) F.arm(C, r.message); return r; };
const later = (ms) => { t += ms; return F.tick(); };

console.log("the bite");
roll(0.5, sockeye, 0.5, 0.1); // something, a sockeye, its weight, bites (0.1 < 0.5)
let x = F.cast("amy", timed);
ok(x.waiting && /waits for a bite\. When it nibbles, say reel\./.test(x.message), x.message);
ok(F.cast("amy", timed).quiet, "one line at a time");
ok(/yanks too soon/.test(F.reel(C, "amy").message), "reeling before the nibble loses it");
ok(store.state.fish.players.amy.lost === 1, "counted as got away");
t += 31_000; roll(0.5, sockeye, 0.5, 0.1, 0);
F.cast("amy", timed);
let posts = later(16_000);
ok(posts.length === 1 && /amy, something's nibbling at your line\.\.\. reel!/.test(posts[0].text), posts[0]?.text);
F.arm(C, posts[0].text); // the bot's announcement goes out
roll(0.9); // no thief
x = F.reel(C, "amy");
ok(/amy sets the hook and reels in a sockeye salmon, [\d.]+ pounds \([\d.]+ kg\)!/.test(x.message), x.message);
t += 31_000; roll(0.5, sockeye, 0.5, 0.1, 0);
F.cast("amy", timed); F.arm(C, later(16_000)[0].text);
posts = later(13_000);
ok(/Too slow, amy: it stole the bait/.test(posts[0]?.text), "too slow");
{ const a = store.state.fish.players.amy;
  ok(a.bites === 2 && a.hooked === 1 && a.missed === 1 && a.early === 1 && a.fish === 1, `bites counted apart from catches: ${JSON.stringify(a)}`);
  ok(/2 bites \(1 hooked, 1 missed\), yanked too soon 1 time/.test(F.stats("amy").message), F.stats("amy").message); }

console.log("a big one fights");
t += 31_000; roll(0.5, king, 0.5, 0); // big: always a bite (no bite roll)
F.cast("bob", timed); F.arm(C, later(16_000)[0].text);
ok(/Fish on, bob!/.test(F.reel(C, "bob").message), "fish on");
ok(F.reel(C, "bob").quiet, "wait for it to move");
for (const [call, ans] of [[0.2, "slack"], [0.8, "reel"]]) {
  roll(call, 0); // the call (under 0.5 it runs, over it tires), then which words say so
  posts = later(5_000);
  ok(posts.length === 1 && /bob: It's/.test(posts[0].text), posts[0]?.text);
  F.arm(C, posts[0].text);
  ok((ans === "slack" ? F.reel(C, "bob") : F.slack(C, "bob")).silent, "the wrong move a moment after the call is ignored, not a snap");
  t += 2000;
  roll(0.5, 0.9); // the gap before the next call; no thief
  x = ans === "slack" ? F.slack(C, "bob") : F.reel(C, "bob");
}
ok(/bob fights it all the way in and lands a king salmon/.test(x.message), x.message);
t += 31_000; roll(0.5, king, 0.5, 0);
F.cast("bob", timed); F.arm(C, later(16_000)[0].text); F.reel(C, "bob");
roll(0.2, 0); posts = later(5_000); // it runs...
ok(F.reel(C, "bob").silent, "a reel before the run is announced doesn't count");
F.arm(C, posts[0].text); t += 2000;
ok(/The line snaps!/.test(F.reel(C, "bob").message), "reeling when it runs snaps the line");
t += 31_000; roll(0.5, king, 0.5, 0);
F.cast("bob", timed); F.arm(C, later(16_000)[0].text); F.reel(C, "bob");
roll(0.8, 0); posts = later(5_000);
ok(/Say reel!$/.test(posts[0]?.text), "the first tire says reel: " + posts[0]?.text);
F.arm(C, posts[0].text); t += 2000; roll(0.5, 0.9); F.reel(C, "bob");
roll(0.8, 0); posts = later(5_000);
ok(posts[0] && !/Say reel/.test(posts[0].text), "the second doesn't say it again: " + posts[0]?.text);
F.arm(C, posts[0].text); t += 2000; roll(0.5, 0.9); F.reel(C, "bob");

console.log("thieves");
t += 31_000; roll(0.5, sockeye, 0.9, 0.9, 0.1); // instant (no bite), heavy enough, thief comes
x = F.cast("cal", timed);
ok(x.thief === "bald eagle" || x.thief === "seagull", x.message);
const before = store.state.fish.players.cal.fish;
x = F.shoo(C, "dee");
ok(/dee shoos the .* off, and cal keeps the sockeye salmon/.test(x.message) && store.state.fish.players.cal.fish === before + 1 && store.state.fish.players.dee.saves === 1, x.message);
t += 31_000; roll(0.5, sockeye, 0.9, 0.9, 0.1);
F.arm(C, F.cast("cal", timed).message);
posts = later(19_000);
ok(/Nobody shooed it/.test(posts[0]?.text) && store.state.fish.players.cal.stolen === 1, posts[0]?.text);

console.log("tangled lines");
t += 31_000;
x = F.cast("amy", { ...timed, target: "bob" });
ok(x.tangle && /tug of war/i.test(x.message), x.message);
F.arm(C, x.message);
for (let n = 0; n < 4; n++) F.tug(C, "amy");
F.tug(C, "bob");
ok(F.tug(C, "zed") === null, "only the two can tug");
roll(sockeye, 0.5);
posts = later(16_000);
ok(/amy wins the tug of war against bob, 4 tugs to 1, and lands a sockeye/.test(posts[0]?.text) && store.state.fish.players.amy.tugWins === 1, posts[0]?.text);
ok(F.tug(C, "bob")?.silent === true, "a tug just after the whistle gets no reply");
ok(F.tug(C, "zed") === null, "someone who wasn't in it still gets told");
t += 31_000;
x = F.cast("amy", { ...timed, target: "bob" });
F.arm(C, x.message);
for (let n = 0; n < 6; n++) F.tug(C, "amy");
posts = later(16_000);
ok(/bob never tugged back.*amy reels in nothing/.test(posts[0]?.text) && store.state.fish.players.amy.tugWins === 1, posts[0]?.text);

console.log("tangling with the bot");
t += 31_000;
x = F.cast("amy", { ...timed, target: "Delaney", botNick: "Delaney" });
ok(x.tangle && /across Delaney's line/.test(x.message), "the bot's line tangles too: " + x.message);
F.arm(C, x.message);
F.tangles.get(C).botRate = 0.6; // this test's rand is always 0.5
posts = [];
for (let s_ = 0; s_ < 17; s_++) { t += 1000; posts.push(...F.tick()); }
const bt = F.tangles.get(C) ?? null;
ok(!bt && /^amy never tugged back.*Delaney reels in nothing/.test(posts.at(-1)?.text), "it tugs by itself: " + posts.at(-1)?.text);
t += 31_000;
x = F.cast("amy", { ...timed, target: "Delaney", botNick: "Delaney" });
F.arm(C, x.message);
F.tangles.get(C).botRate = 0.6;
for (let n = 0; n < 40; n++) F.tug(C, "amy");
posts = [];
for (let s_ = 0; s_ < 17; s_++) { t += 1000; posts.push(...F.tick()); }
ok(/^amy wins the tug of war against Delaney, 40 tugs to \d+, and lands/.test(posts.at(-1)?.text), "a quick human wins: " + posts.at(-1)?.text);

console.log("clocks wait for the announcement");
t += 31_000; roll(0.5, sockeye, 0.5, 0.1, 0);
F.cast("amy", timed);
posts = later(16_000);
ok(posts[0]?.cue && F.waiting(C), "a bite is an announcement, waiting to go out");
ok(later(15_000).length === 0, "its clock hasn't started while the bot is still talking");
posts = later(6_000);
ok(posts.length === 1 && posts[0].fallback && /nibbling/.test(posts[0].text) && !F.waiting(C), "nothing in 20 seconds: posted plainly, and the clock starts");
ok(/Too slow, amy/.test(later(13_000)[0]?.text), "then the usual 12 seconds");
t += 31_000; roll(0.5, sockeye, 0.5, 0.1, 0);
F.cast("amy", timed); posts = later(16_000);
later(10_000);
ok(F.arm(C, `Ooh, something's up! "${posts[0].text}"`).length === 1, "the bot's message (quoted, with its own words) starts the clock");
ok(F.arm(C, posts[0].text).length === 0, "only once");
ok(later(11_000).length === 0 && /Too slow/.test(later(2_000)[0]?.text), "12 seconds from the announcement, not from the bite");
t += 31_000; roll(0.5, sockeye, 0.9, 0.9, 0.1);
x = F.cast("cal", timed);
ok(x.thief && later(19_000).length === 0, "a thief waits for its announcement too");
F.arm(C, x.message.toUpperCase());
ok(later(17_000).length === 0 && /Nobody shooed it/.test(later(2_000)[0]?.text), "18 seconds to shoo from when it's said");

console.log("bait and specials");
ok(/baits up with herring, good for 5 casts/.test(F.bait("eve", "fish").message), "herring");
ok(!F.bait("eve", "marshmallows").ok, "unknown bait");
t += 31_000; roll(0.5, 0.999);
x = F.cast("eve", { specials: { bottle: true } });
ok(x.special === "bottle" && /message in a bottle/.test(x.message), x.message);
F.bait("eve", "cheese");
for (let n = 0; n < 4; n++) { t += 31_000; roll(0.9); F.cast("eve"); }
t += 31_000; roll(0.9);
ok(/last of the cheese/.test(F.cast("eve").message), "bait runs out");

console.log("keep, release, give, the collection");
t += 31_000; roll(0.5, sockeye, 0.5);
F.cast("gus");
x = F.release("gus");
ok(/lets the sockeye salmon go/.test(x.message) && store.state.fish.players.gus.released === 1 && store.state.fish.tagged.length === 1, x.message);
t += 31_000; roll(0.5, sockeye, 0.5, 0.1, 0.5); // a sockeye; the tagged one (0.1 < 0.35); growth
x = F.cast("hal");
ok(/gus's tag on its fin/.test(x.message), x.message);
ok(!F.release("gus").ok, "only your last catch");
x = F.give("hal", "gus", "sockeye");
ok(/hal gives gus a sockeye salmon/.test(x.message) && /from hal/.test(F.creel("gus").message), x.message);
ok(!F.give("hal", "gus", "halibut").ok, "you can only give what you have");
ok(/landed 1 of \d+ species: sockeye salmon/.test(F.collection("hal").message), F.collection("hal").message);
ok(/species/.test(F.stats("amy").message), F.stats("amy").message);
ok(F.expects(C, "nobody").line === false, "expects");

console.log("achievements");
fs.writeFileSync(path.join(dir, "outdoor.json"), JSON.stringify({ fish: { players: { amy: { nick: "amy", casts: 60, fish: 50, junk: 1, total: 100, species: { "sockeye salmon": 3 } } }, records: {} } }));
fs.writeFileSync(path.join(dir, "parlor.json"), JSON.stringify({ bomb: { bob: { nick: "bob", sent: 0, defused: 10, boom: 0 } } }));
const A = new Achievements({ file: path.join(dir, "ach.json"), now: () => t });
ok(A.check(buildStats(dir)).length === 0, "the first check only records what people have");
ok(A.export().earned.amy["fish-50"] && A.export().earned.bob["bomb-10"], "but it records them");
const o = JSON.parse(fs.readFileSync(path.join(dir, "outdoor.json"), "utf8"));
o.fish.players.amy.released = 10;
fs.writeFileSync(path.join(dir, "outdoor.json"), JSON.stringify(o));
const fresh = A.check(buildStats(dir));
ok(fresh.length === 1 && fresh[0].list[0].id === "fish-release", JSON.stringify(fresh));
ok(announceLine(fresh[0]) === "🏅 Achievement: amy earned Catch and release (let 10 fish go)!", announceLine(fresh[0]));
ok(A.check(buildStats(dir)).length === 0, "never twice");
ok(new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length, "ids are unique");
ok(SPECIES.length === 11, "11 species");

console.log("the shotgun doesn't always work");
{
  const G = "#gun";
  const thief = (name) => F.thieves.set(G, { chan: G, nick: "cal", c: { name: "pink salmon" }, lbs: 4, tag: "", thief: { name, upTo: 10, verb: "flies off" }, armed: true, deadline: t + 18_000 });
  thief("seagull");
  roll(0.1, 0); // a miss, the first miss line
  let x = F.bang(G, "dee");
  ok(x.missed && /^BOOM! dee misses by a mile\..* It's still going for the pink salmon: shoo it!$/.test(x.message) && F.thieves.has(G), x.message);
  ok(/dee is out of shells/.test(F.bang(G, "dee").message), "one shot each");
  roll(0.9); // a hit
  x = F.bang(G, "eve");
  ok(!x.missed && /^BOOM! eve takes a shotgun to the seagull/.test(x.message) && !F.thieves.has(G) && store.state.fish.players.dee.gullMisses === 1, x.message);
  thief("brown bear");
  roll(0.1); // it grabs the fish
  x = F.bang(G, "dee");
  ok(/swats cal's pink salmon off the dock/.test(x.message) && !F.thieves.has(G), x.message);
  thief("brown bear");
  roll(0.9);
  ok(/barely flinches/.test(F.bang(G, "dee").message) && F.thieves.has(G), "or it just gets annoyed");
  F.thieves.delete(G);
  F.gulls.set(G, { nick: "cal", at: t });
  roll(0.1, 0.99);
  x = F.bang(G, "eve");
  ok(x.missed && /It's still eyeing the bait\.$/.test(x.message) && F.gulls.has(G), x.message);
  roll(0.9);
  ok(/blasts the seagull that was eyeing the bait/.test(F.bang(G, "fay").message) && !F.gulls.has(G), "the bait gull, hit");
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "all fishing trick tests passed");
process.exit(fails ? 1 : 0);
