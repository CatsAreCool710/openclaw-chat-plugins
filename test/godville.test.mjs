// godville: hero lookups by god name, and saved god names.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Godville, describeHero } from "../packages/chat-utils/lib/godville.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gv-"));

const zeus = { name: "Zeus", godname: "Zeus", gender: "male", level: 32, max_health: 224, motto: "For Godville!", clan: "", clan_position: "",
  alignment: "neutral", bricks_cnt: 197, pet: { pet_name: "Sandy ", pet_class: "Talking donkey", pet_level: "" }, ark_completed_at: null, arena_won: 1, arena_lost: 0 };
let calls = 0;
const fakeFetch = async (url) => {
  calls++;
  const god = decodeURIComponent(url.split("/").pop());
  if (god.toLowerCase() === "zeus") return new Response(JSON.stringify(zeus), { status: 200, headers: { "content-type": "application/json" } });
  return new Response("<html>not found</html>", { status: 404 });
};

console.log("godville");
ok(describeHero(zeus) === "Zeus's hero is Zeus, level 32, neutral, with 224 max health. Motto: \"For Godville!\". Pet: Sandy, a talking donkey. Temple: 197 of 1000 bricks. Arena: 1 won, 0 lost. (Public profile only: Godville doesn't share his current health, quest or diary.)", "hero described in a sentence");
ok(describeHero({ ...zeus, bricks_cnt: 1000, motto: "", pet: null, arena_won: 0, ark_completed_at: "2025-03-01T10:00:00Z", clan: "Pigeons", clan_position: "leader" })
  .includes("Temple: built. Ark: finished 2025-03-01. Clan: Pigeons (leader)."), "temple, ark and clan; empty fields left out");
// Sam's god, as the API returned it
const jt = { name: "Brightwing", godname: "Sam Example", gender: "male", level: 69, max_health: 372, motto: "Beep bop boop bop!", clan: "Musicians of Godville",
  clan_position: "follower", alignment: "neutral", bricks_cnt: 1000, wood_cnt: 609, temple_completed_at: "2023-03-29T04:05:29-08:00",
  pet: { pet_name: "Sneezy ", pet_class: "Sun dog", pet_level: "" }, ark_completed_at: null, arena_won: 1, arena_lost: 0, savings: "2M, 507k" };
ok(describeHero(jt).startsWith("Sam Example's hero is Brightwing, level 69, neutral, with 372 max health. Motto: \"Beep bop boop bop!\". Pet: Sneezy, a sun dog. Temple: built 2023-03-29. Ark: 609 of 1000 wood. Savings: 2M, 507k gold. Arena: 1 won, 0 lost. Clan: Musicians of Godville (follower)."), "temple date, ark wood and savings");
const G = new Godville({ file: path.join(dir, "gv.json"), fetchImpl: fakeFetch });
ok((await G.lookup("zeus")).ok && (await G.lookup("Zeus")).ok && calls === 1, "lookups are cached (case doesn't matter)");
ok((await G.lookup("NoSuchGod")).message.startsWith("Godville has no god called NoSuchGod."), "unknown god");
ok(G.setGod("Sam", "Zeus").ok && new Godville({ file: path.join(dir, "gv.json") }).godOf("SAM") === "Zeus", "saved god names persist");
ok(G.forgetNick("sam") === "Godville god name" && !G.godOf("Sam"), "forget me");
let t = 0;
const L = new Godville({ fetchImpl: fakeFetch, now: () => t, maxRequests: 3 });
for (const g of ["Zeus", "a", "b"]) await L.lookup(g);
ok((await L.lookup("c")).message.startsWith("Godville only allows a few lookups every 10 minutes"), "stays under Godville's request limit");
t += 2 * 60_000;
ok((await L.lookup("Zeus")).message.includes("(From 2 minutes ago: Godville's lookup limit is used up for now.)"), "at the limit, an older copy is better than nothing");
t += 9 * 60_000;
ok((await L.lookup("Zeus")).ok && !(await L.lookup("Zeus")).message.includes("From"), "the limit frees up after 10 minutes");
const down = new Godville({ fetchImpl: async () => { throw new Error("ECONNREFUSED"); } });
ok((await down.lookup("Zeus")).message.startsWith("Couldn't reach Godville"), "Godville down");

fs.rmSync(dir, { recursive: true });
console.log(fails ? `${fails} FAILED` : "all godville tests passed");
process.exit(fails ? 1 : 0);
