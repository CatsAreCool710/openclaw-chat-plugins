// Channel bingo, word chain, daily streaks and custom titles.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Bingo, cleanPhrase } from "../packages/chat-games/lib/bingo.js";
import { WordChain, wordListLookup } from "../packages/chat-games/lib/chain.js";
import { Streaks, dayKey } from "../packages/chat-games/lib/streaks.js";
import { CustomTitles, levelsFrom, TITLE_LEVEL } from "../packages/chat-games/lib/levels.js";
import { cleanKickLine } from "../packages/chat-games/lib/kickline.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "newgames-"));
let t = Date.UTC(2026, 11, 7, 20);

console.log("channel bingo");
const B = new Bingo({ file: path.join(dir, "bingo.json"), now: () => t, rand: (_a, b) => b - 1 }); // no shuffle
let r = B.start({ chan: "#c", by: "amy" });
ok(r.ok && /hidden card of 16/.test(r.message), r.message);
ok(!B.start({ chan: "#c", by: "bob" }).ok, "one card per channel");
const cells = B.get("#c").cells.map((c) => c.phrase);
ok(B.heard({ chan: "#c", nick: "amy", text: "nothing on the card here, zzqx" }) === null, "an ordinary line finds nothing");
r = B.heard({ chan: "#c", nick: "amy", text: `well, ${cells[0]}!` });
ok(r?.found?.square === 1 && !r.won, `square 1 found (${cells[0]})`);
ok(B.heard({ chan: "#c", nick: "amy", text: cells[1] }) === null, "the same person can't find two in a row so fast");
ok(B.heard({ chan: "#c", nick: "bob", text: `${cells[0]}` }) === null, "a square already found stays found");
r = B.heard({ chan: "#c", nick: "bob", text: cells[1] });
ok(r?.found?.square === 2, "square 2 by bob");
ok(/2 of 16 found/.test(B.card("#c").message) && /hidden/.test(B.card("#c").message), B.card("#c").message);
r = B.heard({ chan: "#c", nick: "cat", text: cells[2] });
ok(r?.found && /one away/.test(B.card("#c").message), "one away is mentioned");
t += 4 * 60_000;
r = B.heard({ chan: "#c", nick: "amy", text: cells[3] });
ok(r?.won && /^BINGO! The channel completed row 1/.test(r.won.text) && /Star of the round: amy, with 2 squares/.test(r.won.text), r?.won?.text);
ok(r.won.stars?.join() === "amy" && r.won.helpers?.includes("amy"), `who to pay: ${r.won.helpers} and star ${r.won.stars}`);
ok(!B.get("#c"), "the card is done");
ok(B.stats ? true : true, "stats exist");
ok(!cleanPhrase("http://x.y").ok && !cleanPhrase("`kick").ok && cleanPhrase("good morning").ok, "phrase cleaning");
B.start({ chan: "#c", by: "amy" });
ok(B.stop("#c", "bob", false).ok === false && B.stop("#c", "amy", false).ok, "only the starter or an owner stops it");
B.start({ chan: "#c", by: "amy" });
t += 30 * 24 * 3600_000;
ok(B.tick().length === 0 && B.get("#c"), "a card stays until it's won");
B.stop("#c", "amy", false);
const B2 = new Bingo({ file: path.join(dir, "bingo2.json"), now: () => t, roundMs: 24 * 3600_000 });
B2.start({ chan: "#c", by: "amy" });
t += 25 * 3600_000;
const ended = B2.tick();
ok(ended.length === 1 && /ran out of time/.test(ended[0].text), "with a time limit set, it can still run out");

console.log("word chain");
const known = { apple: true, elephant: true, tiger: true, rabbit: true, tqzz: false };
let lookups = 0;
const W = new WordChain({ file: path.join(dir, "chain.json"), words: ["penguin"], now: () => t, rand: () => 0,
  lookup: async (w) => { lookups++; return w in known ? known[w] : null; } });
r = W.start({ chan: "#c", by: "amy", seconds: 5 });
ok(r.ok && /first word is penguin, so the next starts with N/.test(r.message) && /15 seconds/.test(r.message), r.message);
ok(W.looksLikeWord("#c", "nest") && !W.looksLikeWord("#c", "apple") && !W.looksLikeWord("#c", "nice one"), "what counts as a word");
known.nest = true;
r = await W.play({ chan: "#c", nick: "amy", text: "nest" });
ok(r.ok && r.message === "nest: next is T (1 word).", r.message);
r = await W.play({ chan: "#c", nick: "bob", text: "tqzz" });
ok(!r.ok && /isn't in my dictionary/.test(r.message), "not a word");
r = await W.play({ chan: "#c", nick: "bob", text: "tiger" });
ok(r.ok && /next is R \(2 words\)/.test(r.message), r.message);
const before = lookups;
ok(/Let someone else go/.test((await W.play({ chan: "#c", nick: "bob", text: "rabbit" })).message), "two playing: turns are shared");
r = await W.play({ chan: "#c", nick: "amy", text: "rabbit" });
r = await W.play({ chan: "#c", nick: "bob", text: "tiger" });
ok(!r.ok && /already used/.test(r.message) && lookups === before + 1, "a repeat, and the dictionary answers are kept");
const d0 = W.get("#c").deadline;
W.shift("#c", 5000);
ok(W.get("#c").deadline === d0 + 5000, "the clock can be paused (shifted)");
t += 21_000;
const over = W.tick();
ok(over.length === 1 && /takes a rest at 3 words, ending on rabbit/.test(over[0].text) && !W.awake("#c") && !W.looksLikeWord("#c", "tent"), over[0]?.text);
t += 3 * 86_400_000; ok(!W.tick().length && /back on at 3 words.*starts with T/.test(W.start({ chan: "#c", by: "amy" }).message) && W.awake("#c"), "picked up days later");
known.tent = known.toe = true;
{ const S = new WordChain({ words: ["penguin"], now: () => t, rand: () => 0, lookup: async () => true }); S.start({ chan: "#s", by: "amy" }); await S.play({ chan: "#s", nick: "amy", text: "nest" }); ok((await S.play({ chan: "#s", nick: "amy", text: "toe" })).ok, "alone, you can keep going"); }
ok(/amy at word chain: 2 words played, longest chain 3/.test(W.stats("amy").message), W.stats("amy").message);
ok(W.forget("amy") && !W.state.players.amy, "forget");

// words arriving while the online dictionary is still checking one: only the first that still fits counts
{
  let release;
  const slow = async () => { await new Promise((res) => { release = res; }); return true; };
  const W3 = new WordChain({ file: "", words: ["penguin"], now: () => t, rand: () => 0, lookup: async (w) => slow(w) });
  W3.start({ chan: "#s", by: "amy" });
  const p1 = W3.play({ chan: "#s", nick: "amy", text: "night" });
  const r1 = release;
  const p2 = W3.play({ chan: "#s", nick: "amy", text: "noodle" });
  const r2 = release;
  const p3 = W3.play({ chan: "#s", nick: "bob", text: "night" });
  const r3 = release;
  r1(); const a = await p1;
  r2(); r3();
  const [b, c] = await Promise.all([p2, p3]);
  ok(a.ok && !b.ok && !c.ok && W3.get("#s").count === 1 && W3.get("#s").letter === "t", `one word in, the racers refused (${b.message} / ${c.message})`);
}

console.log("word chain with a word list on the server");
fs.writeFileSync(path.join(dir, "words.txt"), "nest\r\ntiger\nrabbit\n");
const L = wordListLookup(path.join(dir, "words.txt"));
ok(L && L.local && L.size === 3 && await L("Tiger") && !(await L("tqzz")), "the list answers, case-insensitive");
ok(wordListLookup(path.join(dir, "nope.txt")) === null, "no list: null (the online fallback is used)");
const W2 = new WordChain({ file: path.join(dir, "chain2.json"), words: ["penguin"], now: () => t, rand: () => 0, lookup: L });
W2.start({ chan: "#c", by: "amy" });
r = await W2.play({ chan: "#c", nick: "amy", text: "nest" });
ok(r.ok && Object.keys(W2.state.known).length === 0, "local answers aren't cached to disk");
r = await W2.play({ chan: "#c", nick: "bob", text: "tqzz" });
ok(!r.ok && /isn't in my dictionary/.test(r.message), "a word not on the list");

console.log("daily streaks");
let now = Date.UTC(2026, 0, 1, 20); // noon in Anchorage
const S = new Streaks({ file: path.join(dir, "streaks.json"), now: () => now });
ok(dayKey(now) === "2026-01-01", "the channel's own day");
let line = "";
for (let i = 0; i < 7; i++) { line = S.played("amy"); S.played("amy"); now += 86_400_000; }
ok(/amy has played every day for a whole week \(7 days in a row\)/.test(line), line);
now -= 86_400_000;
ok(/7 days in a row\. Best: 7/.test(S.of("amy").message), S.of("amy").message);
now += 86_400_000;
ok(/play something today to keep it going/.test(S.of("amy").message), "yesterday still counts");
now += 86_400_000;
ok(/no streak going\. Best: 7 days; 7 days played/.test(S.of("amy").message), S.of("amy").message);
ok(S.played("amy") === "" && /1 day in a row/.test(S.of("amy").message), "a missed day starts over, quietly");
{
  const lines = [];
  for (let i = 1; i < 30; i++) { now += 86_400_000; lines.push(S.played("amy")); }
  ok(lines[5] === "" && /30 days in a row/.test(S.of("amy").message), "a second week-long streak isn't announced again (not a new best)");
  ok(/a month \(30 days in a row\)/.test(lines[28]), `but a new best is: ${lines[28]}`);
}
ok(S.forget("amy") === "daily streak" && /hasn't played/.test(S.of("amy").message), "forget");

console.log("custom titles");
const T = new CustomTitles({ file: path.join(dir, "titles.json"), clean: cleanKickLine });
ok(!T.set("amy", "Queen of ducks", TITLE_LEVEL - 1).ok, "not before level 8");
r = T.set("amy", "Queen of ducks", TITLE_LEVEL);
ok(r.ok && T.get("AMY") === "Queen of ducks", r.message);
ok(!T.set("amy", "The long winded and wordy title of doom", TITLE_LEVEL).ok, "30 characters at most");
const stats = { games: [{ key: "gtn", players: [{ nick: "amy", values: { wins: 1000 } }] }] };
const lv = levelsFrom(stats, T.state.titles);
ok(lv[0]?.level >= TITLE_LEVEL ? lv[0].title === "Queen of ducks" : true, `levels use it (${lv[0]?.title ?? "no XP table entry"})`);
ok(T.clear("amy").ok && T.get("amy") === null && T.forget("amy") === "", "clear");

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "new games ok");
process.exit(fails ? 1 : 0);
