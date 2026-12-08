// Saved story games: the record that lets an adventure carry on across sessions.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Campaigns } from "../packages/chat-games/lib/campaigns.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stories-"));
const file = path.join(dir, "stories.json");
let t = Date.UTC(2026, 11, 7, 21);
const C = new Campaigns({ file, now: () => t, showScenes: 3 });

console.log("starting");
let x = C.start({ chan: "#c", by: "storm", title: "The Dagger Road", character: "Vex: medium build, throws daggers, darts and cards, uses a blowgun, very stealthy.", ending: "He dies, gets super wealthy, or gains a kingdom." });
ok(x.ok && /Started "The Dagger Road" for storm\. Saved so far: character, ending\./.test(x.message), x.message);
ok(!C.start({ by: "storm", title: "the dagger road" }).ok, "no duplicate titles");
ok(/no story going/.test(C.load({ nick: "amy" }).message), "amy has none");

console.log("playing");
x = C.update({ nick: "storm", by: "storm", scene: "Vex pickpockets a tax collector in Rell and escapes over the rooftops.", fields: { location: "Rell, the rooftops", inventory: "6 daggers, a blowgun, 20 darts, a deck of steel cards", money: "40 gold" } });
ok(x.ok && /scene 1; updated location, inventory, money\./.test(x.message), x.message);
ok(/Only storm/.test(C.update({ nick: "storm", by: "amy", scene: "amy cheats" }).message), "others can't write to it");
ok(C.update({ nick: "storm", by: "amy", owner: true, fields: { notes: "owner fix" } }).ok, "an owner can");
x = C.update({ nick: "storm", by: "storm", fields: { notes: "", "Bad Name!": "x" } });
ok(x.ok && /removed notes; skipped Bad Name!/.test(x.message), x.message);
t += 3 * 86_400_000;
for (const s of ["A guard spots him.", "He blowguns the guard to sleep.", "He finds a map to a buried crown."]) C.update({ nick: "storm", by: "storm", scene: s });
x = C.load({ nick: "storm" });
ok(/^Story "The Dagger Road" \(still going\), players: storm\. Started 3 days ago, last played just now, 4 scenes so far\./.test(x.message), x.message.split("\n")[0]);
ok(/character: Vex/.test(x.message) && /ending: He dies/.test(x.message) && /money: 40 gold/.test(x.message), "fields are there");
ok(/Latest scenes \(1 earlier ones are only in "story"\):\n2\. A guard spots him\.\n3\.[^\n]+\n4\. He finds a map/.test(x.message), "only the latest scenes: " + x.message.split("\n").slice(-4).join(" | "));

console.log("several stories, and saved to disk");
C.start({ by: "storm", title: "Space Pirates", players: ["amy"] });
ok(/2 stories going/.test(C.load({ nick: "storm" }).message), "asks which one");
ok(/^Story "Space Pirates"/.test(C.load({ nick: "amy" }).message), "amy plays in it");
ok(/^Story "The Dagger Road"/.test(C.load({ nick: "storm", title: "dagger" }).message), "by part of the title");
const C2 = new Campaigns({ file, now: () => t });
ok(/money: 40 gold/.test(C2.load({ nick: "storm", title: "The Dagger Road" }).message), "it survives a restart");
ok(C2.activeFor(["storm", "bob"]).length === 2, "who has stories going");

console.log("ending");
x = C2.end({ nick: "storm", title: "space", outcome: "Spaced by his own crew.", by: "storm" });
ok(x.ok && /has ended: Spaced/.test(x.message), x.message);
ok(/has ended/.test(C2.update({ nick: "storm", title: "space", by: "storm", scene: "x" }).message), "no saving after the end");
ok(/^Story "Space Pirates" \(ended: Spaced by his own crew\.\)/.test(C2.load({ nick: "amy" }).message.replace("(still going)", "")) || /ended: Spaced/.test(C2.load({ nick: "amy", title: "space" }).message), "still there to look back on");
ok(/"The Dagger Road" \(storm; 4 scenes/.test(C2.list({ nick: "storm" }).message), C2.list({ nick: "storm" }).message);

console.log("cards, settled facts, tone");
const D = new Campaigns({ file: path.join(dir, "d.json"), now: () => t, showScenes: 4, recapAfterHours: 3 });
D.start({ by: "storm", title: "Quiet Dagger", character: "Varrow", tone: "gritty, quiet, a little wry" });
x = D.card({ nick: "storm", by: "storm", name: "Old Mag Vell", keys: ["the fence"], text: "Runs the pawnshop; buys anything, trusts nobody; owes Varrow a favour." });
ok(x.ok && /Added the card for "Old Mag Vell" \(it comes up when someone says Old Mag Vell, the fence, Vell\)/.test(x.message), x.message);
ok(/Only storm/.test(D.card({ nick: "storm", by: "amy", name: "X", text: "y" }).message), "only players make cards");
x = D.update({ nick: "storm", by: "storm", scene: "Varrow sells a stolen ring to Vell.", facts_add: ["The hooded watcher is dead.", "Varrow promised Mag a cut."] });
ok(/2 settled facts added/.test(x.message), x.message);
x = D.load({ nick: "storm" }).message;
ok(/Settled \(always true, never contradict\): 1\. The hooded watcher is dead\. 2\. Varrow promised Mag a cut\./.test(x), "facts on load");
ok(/tone: gritty/.test(x) && /card "Old Mag Vell": Runs the pawnshop/.test(x), "tone, and the card that's in play");
ok(/^Card "Old Mag Vell"/.test(D.load({ nick: "storm", card: "the fence" }).message), "one card by another name");
ok(/1 settled fact removed/.test(D.update({ nick: "storm", by: "storm", facts_remove: ["1"] }).message) && !/watcher is dead/.test(D.load({ nick: "storm" }).message), "a fact removed by number");

console.log("what the bot is told");
x = D.context({ nicks: ["storm"], text: "I go see the fence about the ring" });
ok(/storm has a saved story going: "Quiet Dagger" \(1 scene/.test(x) && /Its tone: gritty/.test(x) && /Settled in it: Varrow promised Mag a cut\./.test(x), "story, tone, facts");
ok(/Card "Old Mag Vell"/.test(x), "the card for what was just said");
ok(/Their character is theirs: never decide what it does/.test(x), "the player owns the character");
ok(!/previously on/.test(x), "no recap right after playing");
ok(D.context({ nicks: ["bob"] }) === "", "nothing for people without stories");
t += 5 * 3_600_000;
ok(/It's been 5 hours since it was last played: .*"previously on" recap/.test(D.context({ nicks: ["storm"] })), "a recap after a break");
ok(!/previously on/.test(D.context({ nicks: ["storm"] })), "only once per break");
ok(!/rewrite fields.story/.test(D.context({ nicks: ["storm"] })), "no rollup yet");
for (let i = 0; i < 2; i++) D.update({ nick: "storm", by: "storm", scene: `scene ${i}` });
ok(/rewrite fields.story so the summary covers everything up to now \(scenes 1 to 3/.test(D.context({ nicks: ["storm"] })), "a rollup nudge");
D.update({ nick: "storm", by: "storm", fields: { story: "Varrow fenced a ring." } });
ok(!/rewrite fields.story/.test(D.context({ nicks: ["storm"] })), "rolled up");
ok(/Removed the card/.test(D.card({ nick: "storm", by: "storm", name: "old mag vell", text: "" }).message), "a card removed");

console.log("the rules dial");
let q = [];
const R = new Campaigns({ file: path.join(dir, "r.json"), now: () => t, rand: () => (q.length ? q.shift() : 0.5) });
R.start({ by: "storm", title: "Dial" });
ok(/pure story: no dice/.test(R.check({ nick: "storm", by: "storm", what: "a throw" }).message), "pure story by default: no dice");
ok(/pure story/.test(R.oracle({ nick: "storm", by: "storm", question: "Is it raining?" }).message), "and no oracle");
ok(/Only storm/.test(R.setRules({ nick: "storm", by: "amy", mode: "crunchy" }).message), "only the player sets the dial");
ok(/now has rules: light, luck: 2 per session/.test(R.setRules({ nick: "storm", by: "storm", mode: "lite", luck: 2 }).message), "light, 2 luck");
q = [0.99, 0.99]; // 6 + 6
x = R.check({ nick: "storm", by: "storm", what: "a dagger at the rope", edge: 2 });
ok(x.ok && /Check for a dagger at the rope: 6 \+ 6 \+ 2 = 14, a clean success/.test(x.message) && /"\(14, success\)"/.test(x.message), x.message);
q = [0, 0.5]; // 1 + 4
x = R.check({ nick: "storm", by: "storm", what: "the lock" });
ok(/1 \+ 4 = 5, a miss: .*Never a dead end/.test(x.message) && /They have 2 luck left/.test(x.message), x.message);
q = [0.5, 0.5]; // 4 + 4
x = R.useLuck({ nick: "storm", by: "storm", how: "reroll" });
ok(/A luck point spent \(1 left\) to reroll\. Check for the lock: 4 \+ 4 = 8, a success at a cost/.test(x.message), x.message);
x = R.useLuck({ nick: "storm", by: "storm", how: "works" });
ok(/\(0 left\): the lock just works after all/.test(x.message), x.message);
ok(/No luck left/.test(R.useLuck({ nick: "storm", by: "storm", how: "works" }).message), "out of luck");
t += 4 * 3_600_000;
ok(/2 of 2 luck left this session/.test(R.setRules({ nick: "storm", by: "storm" }).message), "luck comes back next session");
R.useLuck({ nick: "storm", by: "storm", how: "works" });
ok(/No roll needed: a luck point was spent, so the wall just works/.test(R.check({ nick: "storm", by: "storm", what: "the wall" }).message), "it just works, next time");

console.log("tracking and endings");
ok(/gold: 40\./.test(R.track({ nick: "storm", by: "storm", name: "gold", set: 40 }).message), "gold 40");
ok(/gold: 45 \(was 40\)/.test(R.track({ nick: "storm", by: "storm", name: "gold", change: 5 }).message), "gold +5");
R.track({ nick: "storm", by: "storm", name: "health", set: 3, end: "<= 0", endLabel: "Varrow dies" });
x = R.track({ nick: "storm", by: "storm", name: "health", change: -5 });
ok(x.ending && /health: -2 \(was 3\)\. That reaches an ending they set: Varrow dies\. Ask them whether the story ends here/.test(x.message), x.message);
ok(!R.track({ nick: "storm", by: "storm", name: "health", change: -1 }).ending, "offered once, not again and again");
ok(/isn't tracked any more/.test(R.track({ nick: "storm", by: "storm", name: "gold", remove: true }).message), "gold off");
ok(/Tracked in "Dial": health -3 \(an ending at 0 or less: Varrow dies\)/.test(R.track({ nick: "storm", by: "storm" }).message), "the list");

console.log("the oracle");
q = [0.30]; // 31: a yes at even odds
ok(/Oracle \(even, chaos 5\): "Is the guard asleep\?" Yes\. This is about the world/.test(R.oracle({ nick: "storm", by: "storm", question: "Is the guard asleep?" }).message), "yes");
q = [0.32, 0, 0, 0]; // 33: doubles under chaos, a random event
x = R.oracle({ nick: "storm", by: "storm", question: "Is the ship in port?", likelihood: "likely" });
ok(/Yes\. And a random event: something happens far away that will matter here \(betray \/ an old debt\)/.test(x.message), x.message);
R.update({ nick: "storm", by: "storm", scene: "It all went sideways.", went: "not as expected" });
ok(/chaos 6/.test(R.oracle({ nick: "storm", by: "storm", question: "x?" }).message), "chaos rises when a scene goes sideways");
ok(/Rules: light\. Roll story_check only when/.test(R.context({ nicks: ["storm"] })) && /Tracked: health -3/.test(R.context({ nicks: ["storm"] })), "the bot is told the rules");

console.log("forget");
ok(C2.forget("storm") === "stories" && /no stories/.test(C2.list({ nick: "storm" }).message) && /Space Pirates/.test(C2.list({ nick: "amy" }).message), "forget keeps amy's share");

fs.rmSync(dir, { recursive: true, force: true });
if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log("all story tests passed");
