// feeding whatever's visiting, everybody's own standing with it, and the add-on hooks around that
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { makeOutdoor, VISITORS, feedParse, namesIt } from "../packages/chat-games/lib/outdoor.js";
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? "OK " : "BAD"} ${m}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vfeed-"));
VISITORS.push({ key: "yak", name: "bin yak", emoji: "🐂", hit: 1, friend: 0.3, credits: 5, likes: /hay/i, in: ["A yak."], out: ["Gone."], shot: ["got the yak"], miss: ["missed"], befriend: ["befriended the yak"], snub: ["no"] });
let t = 1e12, q = []; const o = makeOutdoor({ file: path.join(dir, "o.json"), now: () => t, rand: () => (q.length ? q.shift() : 0.5) }), D = o.ducks;
D.toggle("#c", "on", "ann"); const come = () => { D.boot("#c"); D.summon("#c", "yak"); t += 10_000; };
for (const [raw, food, named] of [["sweet potato pie", "sweet potato pie", false], ["the reindeer a carrot", "carrot", true], ["it some moss", "moss", false], ["carrot to the reindeer", "carrot", true], ["reindeer cookies.", "cookies", true], ["a carrot to it", "carrot", false], ["the reindeer", "", true], ["", "", false]]) { const r = feedParse(raw, "reindeer"); ok(r.food === food && r.named === named, `"${raw}" -> ${JSON.stringify(r)}`); }
ok(feedParse("the bin chicken a chip", "bin chicken").food === "chip" && feedParse("the chicken a chip", "bin chicken").food === "chip" && !namesIt("bob", "reindeer") && namesIt("at the reindeer!", "reindeer") && namesIt("that damn bear", "bear"), "names");
ok(D.feed("#c", "amy", "hay").quiet, "nothing here"); come();
ok(D.feed("#c", "amy", "").quiet, "feed it what?");
let r = D.befriend("#c", "amy", 100); ok(/still here\. Feeding it something might help\./.test(r.facts), r.facts);
r = D.feed("#c", "amy", "pie"); ok(r.ok && /feeds the bin yak pie\. It likes amy better now, so making friends/.test(r.facts), r.facts);
ok(D.feed("#c", "amy", "pie").quiet, "still chewing"); t += 8000;
let took = 0; r = D.feed("#c", "amy", "hay", { take: () => { took++; return ""; } }); ok(/favorite/.test(r.facts) && took === 1, r.facts); t += 8000;
r = D.feed("#c", "amy", "salmon", { take: () => "a sockeye salmon" }); ok(/feeds the bin yak a sockeye salmon/.test(r.facts) && /gone now/.test(r.hint), r.facts); t += 8000;
ok(/full/.test(D.feed("#c", "amy", "hay", { take: () => { took++; } }).message) && took === 1, "full, and nothing taken");
q = [0.85]; r = D.befriend("#c", "bob", 100); ok(!r.coin && D.here("#c"), "somebody else gets no credit for it"); t += 8000;
q = [0.85]; r = D.befriend("#c", "amy", 100); ok(r.coin === 5 && !D.here("#c"), `amy's friend: ${r.facts}`);
come(); q = [0.05]; r = D.feed("#c", "amy", "soap"); ok(/spits it out/.test(r.facts) && D.here("#c"), r.facts); t += 8000;
q = [0.95]; r = D.feed("#c", "amy", "pie", { left: 100 }); ok(r.coin === 5 && /they're friends/.test(r.facts) && !D.here("#c"), r.facts);
come(); ok(D.coax("#c", "amy", -0.2) && (q = [0.2], !D.befriend("#c", "amy", 9).coin), "an insult costs you"); D.feed("#c", "bob", "pie"); o.forget("bob"); ok(!o.store.state.ducks.chans["#c"].duck.fed.bob, "forget");
ok(D.charm("#c", "amy", 9).coin === 5 && D.charm("#c", "amy", 9) === null, "charmed, once"); come(); ok(D.boot("#c") && !D.here("#c") && D.raise("#c").why === "none" && !D.boot("#c"), "seen off");
D.release("#c"); ok(D.isWaiting("#c") && !D.out("#c") && D.feed("#c", "amy", "x").quiet, "not before it's announced"); D.announced("#c"); ok(D.out("#c").name === "duck" && /favorite/.test(D.feed("#c", "amy", "stale bread").facts), "a duck likes bread");
console.log(fails ? `${fails} FAILED` : "all visitor feeding tests passed"); process.exit(fails ? 1 : 0);
