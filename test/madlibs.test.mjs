// Mad Libs.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MadLibs, TEMPLATES, parseTemplate, askFor } from "../packages/chat-games/lib/madlibs.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ml-"));

console.log("mad libs");
ok(TEMPLATES.length >= 10 && TEMPLATES.every((t) => parseTemplate(t.text).length >= 8), "built-in stories, each with plenty of blanks");
ok(askFor("adjective") === "Give me an adjective." && askFor("exclamation") === "Give me an exclamation." && askFor("verb, past tense") === "Give me a verb, past tense.", "prompts read naturally");
let t = 0;
const M = new MadLibs({ file: path.join(dir, "ml.json"), now: () => t, rand: () => 0 });
let r = M.start({ chan: "#c", by: "jer" });
ok(r.ok && r.message.includes('"The Job Interview" with 11 blanks') && r.message.endsWith("Blank 1 of 11: Give me an adjective."), "start: title, blank count, first prompt");
ok(!M.start({ chan: "#c", by: "x" }).ok, "one at a time per channel");
ok(M.looksLikeWord("#c", "sweaty") && M.looksLikeWord("#c", "Danny DeVito") && !M.looksLikeWord("#c", "what do we do now?") && !M.looksLikeWord("#other", "sweaty"), "spots words, not questions");
const words = ["sweaty", "thong", "rubber chicken", "greasy", "Danny DeVito", "Walmart", "napping", "sneezed", "Holy crap", "42", "pickles"];
for (const [i, w] of words.entries()) { r = M.word({ chan: "#c", nick: i % 2 ? "dane" : "jer", word: w }); if (i === 4) M.save(); }
ok(r.done && r.message.startsWith('Here\'s "The Job Interview": I showed up to my job interview wearing a sweaty thong and carrying a rubber chicken.'), "finished story revealed");
ok(r.message.includes("My salary is 42 pickles a week.") && r.message.endsWith("(Words by jer, dane.)"), "every blank filled in order, word givers credited");
ok(!M.game("#c"), "game over after the reveal");
M.start({ chan: "#c", by: "jer" });
ok(M.skip("#c").message.startsWith("Got it: something."), "skip fills a blank with something");
ok(new MadLibs({ file: path.join(dir, "ml.json"), now: () => t }).status("#c").message.includes("1 of 11 blanks filled"), "kept across restarts");
ok(M.stop("#c").message.includes("stopped with 1 of 11 blanks filled. Game over."), "stop");
ok(!M.start({ chan: "#c", by: "jer", template: "Too {few} blanks {here}" }).ok, "own template needs at least 3 blanks");
r = M.start({ chan: "#c", by: "jer", title: "Pirate Wedding", template: "The {adjective} pirate married a {noun} on a {vehicle}." });
ok(r.ok && r.message.includes('"Pirate Wedding" with 3 blanks'), "the bot's own template, for any theme");
t += 46 * 60_000;
ok(!M.game("#c"), "an abandoned Mad Lib times out");

fs.rmSync(dir, { recursive: true });
console.log(fails ? `${fails} FAILED` : "all madlibs tests passed");
process.exit(fails ? 1 : 0);
