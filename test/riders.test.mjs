// Junk that comes up with something attached: a bomb, or whatever an add-on says can hang on to it.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { makeOutdoor } from "../packages/chat-games/lib/outdoor.js";
let fails = 0; const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rd-"));
let t = 1e12, seed = 11; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const run = (specials, opts = {}) => {
  const F = makeOutdoor({ file: path.join(dir, `${Math.floor(rand() * 1e9)}.json`), now: () => t, rand, fish: { cooldownMs: 0, nothingChance: 0, ...opts } }).fish;
  let junk = 0, ride = [], bad = 0;
  for (let i = 0; i < 4000; i++) {
    const r = F.cast("amy", { specials });
    if (r.junk) { ride.push(r); if (!/reels in\.\.\. an? .+, and there's a bomb tied to it!/.test(r.message) || r.special !== "bomb" || !F.find("amy", r.junk.replace(/^an? /, ""))) bad++; }
    else if (/Not exactly dinner|Rare!/.test(r.message)) junk++;
  }
  return { junk, ride, bad };
};
const a = run({ bomb: true }); ok(a.ride.length > 20 && !a.bad, `${a.ride.length} with a bomb, and they keep the junk: ${a.ride[0]?.message}`);
ok(!run({}).ride.length, "never while there's no room for a bomb"); ok(!run({ bomb: true }, { riderChance: 0 }).ride.length, "or when it's off");
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "all fine"); process.exit(fails ? 1 : 0);
