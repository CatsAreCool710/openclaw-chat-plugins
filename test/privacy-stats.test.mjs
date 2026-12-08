// Private stories (started in a DM) stay in DMs; every game's stats come out in one shape.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Campaigns } from "../packages/chat-games/lib/campaigns.js";
import { buildStats, playerLine, gameCsv, writeStats, EXTRAS } from "../packages/chat-games/lib/stats.js";
import { privateWith } from "../packages/shared.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "privstats-"));
const C = new Campaigns({ file: path.join(dir, "stories.json"), now: () => Date.UTC(2026, 11, 7) });

console.log("which conversation");
ok(privateWith({ sessionKey: "agent:main:irc:direct:storm" }) === "storm", "a per-peer DM key");
ok(privateWith({ sessionKey: "agent:main:irc:direct:storm!storm@host" }) === "storm", "a DM key with a full mask");
ok(privateWith({ sessionKey: "agent:main:main", requesterSenderId: "Jeremiah!j@h" }) === "Jeremiah", "the shared main DM session");
ok(privateWith({ sessionKey: "agent:main:irc:group:#a11y-offtopic" }) === "", "a channel isn't private");

console.log("private stories");
const dm = { private: true, nick: "storm" };
let x = C.start({ chan: "#c", by: "storm", title: "Night Work", where: dm });
ok(x.ok && /private story/.test(x.message), x.message);
ok(C.start({ chan: "#c", by: "storm", title: "Open Road" }).ok, "a channel story");
ok(!/Night Work/.test(C.list({ nick: "storm" }).message) && /Open Road/.test(C.list({ nick: "storm" }).message), "the channel list leaves out the private one");
ok(/private; storm/.test(C.list({ nick: "storm", where: dm }).message), "his DM lists it, marked private");
ok(!C.load({ nick: "storm", title: "Night Work" }).ok, "it can't be loaded in the channel");
ok(!C.load({ nick: "storm", title: "Night Work", where: { private: true, nick: "amy" } }).ok, "or in someone else's DM");
ok(/^Private story "Night Work"/.test(C.load({ nick: "storm", title: "Night Work", where: dm }).message), "it loads in his DM");
ok(!/Night Work/.test(C.context({ nicks: ["storm"] })), "the channel's story note doesn't mention it");
ok(/private story going: "Night Work"/.test(C.context({ nicks: ["storm"], where: dm })), "his DM's note does");
ok(!C.update({ nick: "storm", by: "storm", title: "Night Work", scene: "x" }).ok, "it can't be saved from the channel");
x = C.update({ nick: "storm", by: "storm", title: "Open Road", privacy: "private" });
ok(!x.ok || /make a story private from a private message/.test(x.message), "made private only from a DM");
x = C.update({ nick: "storm", by: "storm", title: "Open Road", privacy: "private", where: dm });
ok(/made it private/.test(x.message), x.message);
x = C.update({ nick: "storm", by: "storm", title: "Open Road", privacy: "shared", where: dm });
ok(/shared it again/.test(x.message), x.message);
ok(C.start({ by: "storm", title: "Told Openly", where: dm, private: false }).ok && /Told Openly/.test(C.list({ nick: "storm" }).message), "a DM story can be shared from the start");
ok(C.forget("storm") && C.everything().length === 0, "forget removes private ones too");

console.log("owners manage their stories");
{
  const M = new Campaigns({ file: path.join(dir, "own.json") });
  M.start({ chan: "#c", by: "storm", title: "Old Name", players: ["amy"] });
  ok(/storm started it/.test(M.load({ nick: "storm" }).message), "the starter owns it");
  ok(/Only storm/.test(M.manage({ nick: "amy", by: "amy", newTitle: "Amy's Now" }).message), "a co-player can't rename it");
  let r = M.manage({ nick: "storm", by: "storm", newTitle: "The Quiet Dagger" });
  ok(r.ok && /renamed "Old Name" to "The Quiet Dagger"/.test(r.message), r.message);
  ok(M.load({ nick: "storm", title: "the quiet dagger" }).ok, "found by its new name");
  r = M.manage({ nick: "storm", by: "storm", addPlayers: ["bob"], newOwner: "amy" });
  ok(/added bob, amy owns it now/.test(r.message), r.message);
  ok(/bob left/.test(M.manage({ nick: "bob", by: "bob", removePlayers: ["bob"] }).message), "anyone can leave");
  M.end({ nick: "amy", by: "amy", outcome: "they won" });
  ok(/reopened/.test(M.manage({ nick: "amy", by: "amy", title: "The Quiet Dagger", reopen: true }).message), "reopened after it ended");
  M.forget("amy");
  ok(/players: storm./.test(M.load({ nick: "storm" }).message), "forgetting the owner hands it back");
  ok(/only player/.test(M.manage({ nick: "storm", by: "storm", removePlayers: ["storm"] }).message), "the last player can't leave; they end it");
}

console.log("stats in one shape");
fs.writeFileSync(path.join(dir, "trivia.json"), JSON.stringify({ players: { amy: { nick: "Amy", points: 12, answered: 6, bestStreak: 3 }, bob: { nick: "bob", points: 30, answered: 15, bestStreak: 5 } } }));
fs.writeFileSync(path.join(dir, "outdoor.json"), JSON.stringify({ fish: { players: { amy: { nick: "Amy", casts: 9, fish: 4, junk: 1, total: 22.5, best: { name: "pike", lbs: 11.2 } } }, records: { pike: { nick: "Amy", lbs: 11.2, at: 1 } } },
  ducks: { players: { amy: { nick: "Amy", shot: 2, friends: 0, misses: 1 } } } }));
fs.writeFileSync(path.join(dir, "parlor.json"), JSON.stringify({ bomb: { amy: { nick: "Amy", sent: 1, defused: 2, boom: 1 } } }));
const C2 = new Campaigns({ file: path.join(dir, "stories.json") });
C2.start({ chan: "#c", by: "Amy", title: "Shared Tale" });
C2.start({ by: "Amy", title: "Secret Tale", where: { private: true, nick: "Amy" } });
// an add-on fills in its own extras (a pet, here)
EXTRAS.push((data, out) => out.pets.push({ kind: "goldfish", chan: "#c", nick: "Amy" }));
const s = buildStats(dir, { help: { prefix: "`" } });
EXTRAS.pop();
const trivia = s.games.find((g) => g.key === "trivia");
ok(trivia.players.map((p) => p.nick).join() === "bob,Amy", "boards are ranked");
ok(s.games.find((g) => g.key === "ducks").players[0].values.best === null, "a missing fastest duck is null, not 0");
ok(s.stories.length === 1 && s.stories[0].title === "Shared Tale", "private stories never reach the export");
const line = playerLine(s, "amy");
ok(/^Amy\. Level \d+, [\w ]+ \(\d+ XP, #\d of \d\)\. Trivia: points 12, answered right 6, best streak 3 \(#2 of 2\)/.test(line) && /biggest 11\.2 lb pike/.test(line) && /Fish records: pike 11\.2 lb/.test(line) &&
  /a pet goldfish in #c/.test(line) && /"Shared Tale"/.test(line) && !/Secret/.test(line), line);
ok(/^No game stats/.test(playerLine(s, "zed")), "nobody");
ok(gameCsv(trivia).startsWith("Player,Points,Answered right,Best streak\nbob,30,15,5\n"), "CSV");
writeStats(dir, { help: { prefix: "`" } });
ok(JSON.parse(fs.readFileSync(path.join(dir, "stats.json"), "utf8")).help.prefix === "`", "stats.json written with the help");

console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
