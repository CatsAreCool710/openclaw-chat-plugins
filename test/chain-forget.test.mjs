// "forget me" while a chain is going: their name is out of its ending too
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import * as C from "../packages/chat-games/lib/chain.js";
let fails = 0; const ok = (c, m) => { console.log(`  ${c ? "OK " : "BAD"} ${m}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cf-")); const Chain = Object.values(C).find((x) => typeof x === "function" && /class/.test(String(x)));
const c = new Chain({ file: path.join(dir, "c.json") });
const G = { chan: "#c", by: "amy", used: new Set(["moon", "nectar"]), last: "nectar", letter: "r", lastNick: "Zed", at: Date.now(), deadline: Date.now() + 9e5, turnMs: 9e5, count: 1, who: { zed: { nick: "Zed", n: 1 } } };
c.live.set("#c", G); ok(c.forget("zed") === "word chain stats", "playing counts, even with no stats yet");
const end = c.stop("#c", "amy").message; ok(!/zed/i.test(end) && /1 word/.test(end), end);
fs.rmSync(dir, { recursive: true, force: true }); console.log(fails ? `${fails} FAILED` : "all chain-forget tests passed"); process.exit(fails ? 1 : 0);
