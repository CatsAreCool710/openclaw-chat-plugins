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
fs.rmSync(dir, { recursive: true, force: true }); console.log(fails ? `${fails} FAILED` : "all summon tests passed"); process.exit(fails ? 1 : 0);
