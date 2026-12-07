// Braille tool: dot numbers and code names everywhere; real liblouis translations where it's installed.
import { execFileSync } from "node:child_process";
import { Braille, cellDots, dotsText, resolveCode } from "../packages/chat-utils/lib/braille.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };

console.log("dots and codes");
ok(cellDots("⠓") === "125" && cellDots("⠠") === "6" && cellDots("⠀") === "" && cellDots("a") === null, "cell to dot numbers");
ok(cellDots("⣿") === "12345678", "8-dot cell");
ok(dotsText("⠠⠓⠊⠀⠮") === "6 125 24 / 2346", "dots per word");
ok(resolveCode().key === "ueb2" && resolveCode("Grade 1").key === "ueb1" && resolveCode("EBAE").key === "ebae2", "default and aliases");
ok(resolveCode("../../etc/passwd") === null && resolveCode("x.ctb; rm -rf /") === null, "no paths or junk as table names");

console.log("with a fake liblouis");
const seen = [];
const fake = new Braille({ run: async (args, input) => { seen.push({ args, input }); return args[1].startsWith("unicode.dis") ? "⠠⠓⠊" : ",hi"; } });
const r = await fake.translate({ text: "Hi" });
ok(r.startsWith("UEB contracted (grade 2): ⠠⠓⠊") && /ASCII braille: ,hi/.test(r) && /dots: 6 125 24/.test(r), "print to braille: cells, ASCII and dots");
ok(seen.every((s) => Array.isArray(s.args) && s.args.length === 2), "arguments passed as a list, no shell");
seen.length = 0;
await fake.translate({ text: "⠠⠓⠊ ⠮" });
ok(seen[0].args[0] === "--backward" && seen[0].input.startsWith("⠠⠓⠊⠀⠮"), "braille cells are read back automatically, spaces become blank cells");
seen.length = 0;
await fake.translate({ text: ",hi", direction: "from_braille" });
ok(seen[0].args[1] === "en-ueb-g2.ctb", "ASCII braille read back with the plain table");
ok(/too long/.test(await fake.translate({ text: "x".repeat(500) })) && /Give me some text/.test(await fake.translate({ text: " " })), "empty and too long");
ok(/don't know the braille code/.test(await fake.translate({ text: "hi", code: "klingon" })), "unknown code");
const missing = new Braille({ bin: "lou_translate_not_here" });
ok(/isn't installed/.test(await missing.translate({ text: "hi" })), "liblouis missing says so");

let have = false;
try { execFileSync("lou_translate", ["--version"], { stdio: "ignore" }); have = true; } catch {}
if (have) {
  console.log("real liblouis");
  const b = new Braille();
  const g2 = await b.translate({ text: "Hello, the tent is warm today." });
  console.log("   ", g2);
  ok(g2.includes("⠠⠓⠑⠇⠇⠕⠂ ⠮ ⠞⠢⠞ ⠊⠎ ⠺⠜⠍ ⠞⠙⠲") && /ASCII braille: ,hello1 \! t5t is w>m td4/.test(g2), "UEB grade 2");
  const g1 = await b.translate({ text: "the", code: "ueb1" });
  ok(g1.includes("⠞⠓⠑") && /dots: 2345 125 15/.test(g1), "UEB grade 1");
  const back = await b.translate({ text: "⠠⠓⠑⠇⠇⠕⠂ ⠮ ⠞⠢⠞" });
  ok(/read back as print: Hello, the tent/.test(back), "braille cells back to print");
  const asc = await b.translate({ text: ",hello1 ! t5t", direction: "from_braille" });
  ok(/Hello, the tent/.test(asc), "ASCII braille back to print");
  const de = await b.translate({ text: "Hallo", code: "de-g2.ctb" });
  ok(/^de-g2\.ctb: ⠓/.test(de), "another language's table by name");
} else console.log("  (liblouis not installed here: real translations skipped)");

console.log(fails ? `${fails} FAILED` : "all braille tests passed");
process.exit(fails ? 1 : 0);
