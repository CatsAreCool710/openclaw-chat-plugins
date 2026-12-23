// add-on hooks on the ducks and the fishing: calling something in, a truce, and a lucky cast
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { makeOutdoor, VISITORS } from "../packages/chat-games/lib/outdoor.js";
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? "OK " : "BAD"} ${m}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "summon-"));
VISITORS.push({ key: "yak", name: "yak", emoji: "🐂", hit: 1, friend: 1, credits: 5, in: ["A yak."], out: ["Gone."], shot: ["got the yak"], miss: ["missed"], befriend: ["befriended the yak"], snub: ["no"] });
const o = makeOutdoor({ file: path.join(dir, "o.json") }), D = o.ducks;
ok(D.summon("#c", "yak").why === "off", "not where ducks are off");
D.toggle("#c", "on", "ann");
ok(D.summon("#c", "gnu").why === "none" && !D.here("#c"), "only something that exists");
ok(D.truce("#c", 60_000) === false, "no truce over nothing");
ok(D.summon("#c", "yak").ok && D.visitor("#c").name === "yak" && D.summon("#c", "yak").why === "here", "one at a time");
ok(D.truce("#c", 60_000) && /Hands off the yak, bob/.test(D.bang("#c", "bob", 100).message) && D.hatchet("#c", "bob", 100).quiet && D.here("#c"), "a truce stops guns and hatchets");
const r = D.befriend("#c", "bob", 100); ok(r.ok && !D.here("#c"), `but not friends: ${r.facts}`);
o.fish.nothingChance = 1; ok(o.fish.luck("bob", { tune: "thunder" }), "luck");
const c = o.fish.cast("bob", { chan: "#c" }) ?? {}; ok(!/Nothing but cold water|nibbled|nothing bites/.test(c.message ?? "") , `never empty: ${c.message}`);
// a lucky cast beats a grudge, and a gifted tune doesn't use up their own music turn
ok(!o.fish.music("cam", "polka").quiet, "cam's own tune plays"); o.fish.luck("dee", { tune: "thunder" }); o.fish.cast("dee", { chan: "#c" }); ok(o.fish.music("dee", "polka").ok, "a gift leaves their own music alone");
D.summon("#c", "yak"); D.befriend("#c", "eve", 100);
{ const c = o.store.state.ducks.chans["#c"]; c.fell = { nick: "Eve", at: Date.now() }; o.forget("eve"); ok(!c.fell, "forget: the duck they shot forgets them too"); }
// anything shot can be raised, as what it was, and takes two shots; hatchets count, a second raising doesn't
{ const C = "#undead"; D.set?.(C, true); o.store.state.ducks.chans[C] = { chan: C, on: true, nextAt: 0, duck: null }; const c = o.store.state.ducks.chans[C]; let who = 0;
  const until = (f, done) => { for (let i = 0; i < 400; i++) { const r = f("n" + who++); if (done(r)) return r; } return {}; };
  const gone = () => !c.duck;
  D.summon(C, "yak"); until((n) => D.bang(C, n, 100), gone); let r = D.raise(C); ok(r.ok && r.name === D.visitor(C).name && r.name !== "duck" && /undead .* pumpkin/.test(D.visitor(C).what), `raised: ${D.visitor(C)?.what}`);
  r = until((n) => D.bang(C, n, 100), () => c.duck?.headless); ok(/pumpkin clean off the undead/.test(r.message) && c.duck, r.message);
  until((n) => D.bang(C, n, 100), gone); ok(D.raise(C).why === "none", "only once");
  c.duck = { at: Date.now(), spotted: Date.now(), kind: "reindeer" }; until((n) => D.hatchet(C, n, 100), gone); r = D.raise(C); ok(r.ok && r.name === "reindeer", "a hatcheted reindeer too");
  until((n) => D.befriend(C, n, 100), gone); ok(D.raise(C).why === "none", "not after it's been befriended");
  c.duck = { at: Date.now(), spotted: Date.now() }; until((n) => D.bang(C, n, 100), gone); r = D.raise(C); ok(r.name === "duck" && D.visitor(C).what === "an undead duck with a pumpkin for a head", "ducks as before"); }
fs.rmSync(dir, { recursive: true, force: true }); console.log(fails ? `${fails} FAILED` : "all summon tests passed"); process.exit(fails ? 1 : 0);
