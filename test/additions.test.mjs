// The 2026-12-08 additions: new achievements (levels, top of a board, a trophy count), counters,
// bingo's other spellings and per-phrase finds, lore trivia, fishing junk, the blackjack peek.
import { ACHIEVEMENTS, Achievements, PLAYED } from "../packages/chat-games/lib/achievements.js";
import { Slots } from "../packages/chat-games/lib/slots.js";
import { Blackjack } from "../packages/chat-games/lib/blackjack.js";
import { Bingo, ALSO } from "../packages/chat-games/lib/bingo.js";
import { Trivia, LORE_TRIVIA, EIGHT_BALL } from "../packages/chat-games/lib/games.js";
import { Counters, FIELDS } from "../packages/chat-games/lib/extras.js";
import { CATCHES } from "../packages/chat-games/lib/fishing.js";
import { MOODS } from "../packages/chat-games/lib/wtfw.js";
import { GAMES } from "../packages/chat-games/lib/stats.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };

console.log("achievements");
ok(new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length, `${ACHIEVEMENTS.length} achievements, ids unique`);
const titles = ACHIEVEMENTS.map((a) => a.title.toLowerCase());
ok(new Set(titles).size === titles.length, "titles unique too");
{
  const game = (key, rank, players) => ({ key, rank, players: players.map(([nick, values]) => ({ nick, values })) });
  const stats = {
    games: [
      game("slots", "credits", [["amy", { credits: 500, spins: 3, biggest: 250, tricks: 0, rigWins: 3 }], ["bob", { credits: 90, spins: 1 }]]),
      game("blackjack", "wins", [["amy", { wins: 2, hands: 4, pushes: 10, busts: 0, caughtPeeking: 0 }], ["bob", { wins: 1, hands: 1 }]]),
      game("roulette", "best", [["amy", { pulls: 2, best: 2, misfires: 3 }], ["bob", { pulls: 1, best: 1 }]]),
      game("gtn", "wins", [["amy", { wins: 1 }], ["bob", { wins: 0 }]]),
      game("extras", "oracle", [["bob", { oracle: 9, weather: 25, earlyBirds: 1 }], ["amy", { oracle: 1 }]]),
      game("fish", "total", [["amy", { fish: 3, total: 120, biggest: "116.5 lb Pacific halibut", oddballs: 3 }]]),
    ],
    records: [{ fish: "Pacific halibut", nick: "amy", lbs: 116.5 }],
    levels: [{ nick: "amy", level: 6 }, { nick: "bob", level: 2 }],
  };
  const A = new Achievements({ file: "" });
  A.check({ games: [] }); // the first check only records
  const got = A.check(stats);
  const amy = got.find((x) => x.nick === "amy")?.list.map((a) => a.id) ?? [];
  const bob = got.find((x) => x.nick === "bob")?.list.map((a) => a.id) ?? [];
  for (const id of ["casino", "top-board", "lvl-5", "slots-big", "slots-rig", "bj-push", "rr-misfire", "fish-100", "fish-record", "fish-odd"]) ok(amy.includes(id), `amy: ${id}`);
  ok(!amy.includes("lvl-10") && amy.includes("ach-10") === amy.length >= 10, `not level 10; Trophy shelf only with ten (${amy.length})`);
  ok(bob.includes("weather-25") && bob.includes("early-bird") && !bob.includes("top-board"), "bob: weather and early bird; first on one board isn't three");
  // a trophy count, from what's just been earned
  const B2 = new Achievements({ file: "" });
  B2.check({ games: [] });
  B2.state.earned.amy = Object.fromEntries(ACHIEVEMENTS.filter((a) => !a.meta).slice(0, 9).map((a) => [a.id, { at: 1 }]));
  const g2 = B2.check(stats).find((x) => x.nick === "amy")?.list.map((a) => a.id) ?? [];
  ok(g2.includes("ach-10") && !g2.includes("ach-25"), "Trophy shelf counts the ones earned in the same check");
  ok(PLAYED.includes("blackjack") && ACHIEVEMENTS.find((a) => a.id === "all-every").test(Object.fromEntries(PLAYED.map((g) => [g, {}]))), "Renaissance player: every game");
}

console.log("counters, stats labels, lists add-ons can add to");
{
  const c = new Counters({ file: "" });
  for (const f of ["weather", "fortunes", "earlyBirds", "octoberGames"]) c.add("amy", f);
  ok(["weather", "fortunes", "earlyBirds", "octoberGames"].every((f) => FIELDS.includes(f) && c.get("amy", f) === 1), "new counters kept");
  const ex = GAMES.find((g) => g.key === "extras").fields.map(([k]) => k);
  ok(["weather", "fortunes", "earlyBirds", "octoberGames"].every((f) => ex.includes(f)), "and shown");
  ok(CATCHES.some((c) => /FINAL2/.test(c.name) && c.junk) && CATCHES.some((c) => /eSpeak/.test(c.name)), "new fishing junk");
  ok(EIGHT_BALL.includes("Reply hazy. Reboot and ask again.") && !EIGHT_BALL.some((x) => /good ol/i.test(x)) && Array.isArray(MOODS.wet.quips), "8-ball (no channel in-jokes in the public lists)");
  c.addOnce("amy", "earlyBirds", "2026-12-08"); c.addOnce("amy", "earlyBirds", "2026-12-08"); c.addOnce("amy", "earlyBirds", "2026-12-09");
  ok(c.get("amy", "earlyBirds") === 3, "once a day each, kept with the player");
}

console.log("bingo: other spellings, and finds by phrase");
{
  const B = new Bingo({ file: "", rand: (a) => a, findGapMs: 0 });
  B.start({ chan: "#c", by: "amy" });
  const r = B.get("#c");
  r.cells[0].phrase = "dammit"; r.cells[1].phrase = "y'all"; r.cells[2].phrase = "Raspberry Pi"; r.cells[3].phrase = "mate";
  ok(B.heard({ chan: "#c", nick: "amy", text: "oh damn it" })?.found?.phrase === "dammit", "damn it turns over dammit");
  ok(B.heard({ chan: "#c", nick: "amy", text: "hey y’all" })?.found?.phrase === "y'all", "a curly apostrophe works");
  ALSO["raspberry pi"] = ["the rpi"];
  ok(B.heard({ chan: "#c", nick: "bob", text: "the rpi is up" })?.found?.phrase === "Raspberry Pi", "an add-on's other spelling");
  delete ALSO["raspberry pi"];
  ALSO.mate = "mt"; // not a list: ignored, not split into letters
  ok(B.heard({ chan: "#c", nick: "cy", text: "m t" }) === null, "a bad spelling list is ignored");
  delete ALSO.mate;
  ok(B.heard({ chan: "#c", nick: "bob", text: "checkmate, mates" }) === null, "whole words only");
  ok(B.state.players.amy.said.dammit === 1 && B.state.players.amy.said["y'all"] === 1 && B.state.players.bob.said["raspberry pi"] === 1, "finds kept by phrase");
  ok(ALSO["holy cow"].includes("holy crap"), "aliases are a list add-ons can add to");
}

console.log("lore trivia");
{
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lore-"));
  const T = new Trivia({ file: path.join(tmp, "trivia.json"), rand: (a) => a, fetchImpl: async () => { throw new Error("no network in tests"); } });
  let r = await T.ask({ category: "lore" });
  ok(!r.ok && /no channel lore/.test(r.message), "none yet");
  LORE_TRIVIA.push({ question: "What is a group of hedgehogs called?", answer: "a prickle", wrong: ["a herd", "a bundle", "a spike"], feature: "hedgies" },
    { question: "Broken?", answer: "yes" }, { question: "Too many?", answer: "a", wrong: ["b", "c", "d", "e"] });
  const T2 = new Trivia({ file: path.join(tmp, "t2.json"), rand: (a) => a, featureOn: (chan, f) => chan === "#home" && f === "hedgies" });
  r = await T2.ask({ category: "lore", chan: "#elsewhere" });
  ok(!r.ok && /no channel lore/.test(r.message), "an add-on's lore stays where the add-on is on, and broken ones are skipped");
  r = await T2.ask({ category: "lore", chan: "#home" });
  ok(r.ok && /^A channel lore question: .*group of hedgehogs/.test(r.message) && T2.open?.category === "Channel lore", r.message);
  LORE_TRIVIA.length = 0;
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log("blackjack: peeking");
{
  const W = new Slots({ cooldownMs: 0 });
  const B = new Blackjack({ wallet: W, rand: () => 0 });
  B.state.shoe = Array(100).fill("7");
  B.deal({ nick: "amy", chan: "#c", bet: "10" });
  let r = B.peek({ nick: "amy" });
  ok(r.ok && !r.done && /face-down card is a seven/.test(r.message), r.message);
  ok(/watching you very closely/.test(B.peek({ nick: "amy" }).message), "once a hand");
  const B2 = new Blackjack({ wallet: W, rand: () => 1 });
  B2.state.shoe = Array(100).fill("7");
  const c0 = W.player("bob")?.credits ?? 100;
  B2.deal({ nick: "bob", chan: "#c", bet: "10" });
  r = B2.peek({ nick: "bob" });
  ok(r.done && r.outcome === "lose" && /forfeit/.test(r.message) && W.player("bob").credits === c0 - 10 && W.player("bob").bj.caughtPeeking === 1, r.message);
  ok(!B2.hand("bob"), "the hand is over");
  ok(!B.peek({ nick: "cy" }).ok, "no hand, no peek");
}

console.log(fails ? `${fails} FAILED` : "all addition tests passed");
process.exit(fails ? 1 : 0);
