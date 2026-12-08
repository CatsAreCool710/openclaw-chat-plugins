// Nicks that are also object-prototype names (__proto__ and constructor are legal on IRC) get their
// own records like anyone else, and never leak into everyone's.
import { Slots } from "../packages/chat-games/lib/slots.js";
import { Blackjack } from "../packages/chat-games/lib/blackjack.js";
import { makeOutdoor } from "../packages/chat-games/lib/outdoor.js";
import { SwearJar } from "../packages/chat-games/lib/swearjar.js";
import { Streaks } from "../packages/chat-games/lib/streaks.js";
import { Counters } from "../packages/chat-games/lib/extras.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const clean = () => ({}).credits === undefined && ({}).nick === undefined && ({}).roots === undefined && ({}).creel === undefined && Object.credits === undefined;

for (const bad of ["__proto__", "constructor", "__PROTO__"]) {
  console.log(bad);
  const W = new Slots({ cooldownMs: 0 }), B = new Blackjack({ wallet: W });
  ok(W.spin({ nick: bad, bet: "5" }).ok && W.spin({ nick: "alice", bet: "5" }).ok, "slots spins");
  ok(Object.hasOwn(W.state.players, `${bad.toLowerCase()}⁣`) && W.player("alice") !== W.player(bad) && W.player("alice").nick === "alice" && W.player(bad).nick === bad, "its own slots record");
  B.state.shoe = Array(100).fill("7"); // no blackjack on the deal, so the hand stays open
  B.deal({ nick: bad, chan: "#c", bet: "5" });
  ok(B.hand(bad) && !B.hand("alice"), "its own blackjack hand");
  const od = makeOutdoor({ file: "", rand: () => 0.5, fish: { nothingChance: 0 } });
  od.fish.cast(bad); od.fish.cast("amy"); od.fish.cast("bob");
  const ps = od.store.state.fish.players;
  ok(ps.amy.creel !== ps.bob.creel && Object.hasOwn(ps.bob, "creel") && JSON.parse(JSON.stringify(ps.bob)).creel?.length === 1, "fishing creels stay apart and save");
  const j = new SwearJar({ file: "" });
  let threw = false;
  try { j.heard(bad, "well damn"); j.heard("amy", "damn it"); } catch { threw = true; }
  ok(!threw, "the swear jar counts it");
  const s = new Streaks({ file: "" });
  try { s.played?.(bad); s.add?.(bad); } catch { ok(false, "streaks"); }
  const c = new Counters({ file: "" });
  c.add(bad, "oracle"); c.add("amy", "oracle");
  ok(c.state.players.amy.oracle === 1, "counters stay apart");
  ok(clean(), "nothing leaked onto every object");
}
console.log("every counter the games send is kept");
{
  const c = new Counters({ file: "" });
  for (const f of ["madlibWords", "pollVotes", "wordleWins", "hangmanWins", "unscrambleWins", "curdled", "duckPecks", "someAddonThing"]) c.add("amy", f);
  ok(c.state.players.amy.madlibWords === 1 && c.state.players.amy.pollVotes === 1 && c.state.players.amy.someAddonThing === 1, "madlib words, poll votes, word game wins, an add-on's");
  c.add("amy", "nick"); c.add("amy", "__proto__"); c.add("amy", "Bad Name");
  ok(c.state.players.amy.nick === "amy" && !Object.hasOwn(c.state.players.amy, "Bad Name"), "but not nonsense");
}
console.log("forgetting a nick reaches polls, fish tags, gifts and a live bingo round");
{
  const { Polls } = await import("../packages/chat-games/lib/polls.js");
  const { Bingo } = await import("../packages/chat-games/lib/bingo.js");
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "forget-"));
  const P = new Polls({ file: path.join(tmp, "polls.json") });
  P.start({ chan: "#c", by: "Amy", question: "pie or cake?", options: ["pie", "cake"] });
  P.vote({ chan: "#c", nick: "amy", choice: "1" }); P.vote({ chan: "#c", nick: "bob", choice: "2" });
  ok(P.forget("AMY") === "poll votes" && !Object.hasOwn(P.polls["#c"].votes, "amy") && P.polls["#c"].votes.bob === 1 && P.polls["#c"].by === "someone", "polls: the vote and the authorship");
  const od = makeOutdoor({ file: "", rand: () => 0.5, fish: { nothingChance: 0 } });
  od.fish.cast("amy"); od.fish.cast("bob");
  od.fish.give("amy", "bob", "", { present: () => true });
  od.fish.cast("amy"); od.fish.release("amy");
  od.forget("amy");
  const s = od.store.state.fish;
  ok(s.tagged.every((t) => t.by !== "amy") && s.players.bob.creel.every((f) => !f.from || f.from === "someone"), "fish tags and gifts");
  const B = new Bingo({ file: "", rand: (n) => 0 });
  B.start({ chan: "#c", by: "amy" });
  const phrase = B.get("#c").cells[0].phrase;
  B.heard({ chan: "#c", nick: "amy", text: `well ${phrase} then` });
  B.forget("amy");
  const r = B.get("#c");
  ok(r.cells.every((c) => !c.by || c.by === "someone") && r.by === "someone" && !Object.hasOwn(r.lastFind, "amy"), "bingo: the live round");
}
console.log(fails ? `${fails} FAILED` : "all safe-key tests passed");
process.exit(fails ? 1 : 0);
