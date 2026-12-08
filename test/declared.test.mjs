// Every CONSTANT_NAME the chat-games plugin uses is declared or imported somewhere in the file. A
// prompt piece like FISH_EMOJI that goes missing only fails when that game's moment comes up.
import fs from "node:fs";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
for (const f of ["packages/chat-games/index.js"]) {
  const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
  const used = new Set([...src.matchAll(/\$\{([A-Z][A-Z0-9_]{2,})\}|\b([A-Z][A-Z0-9_]{3,})\b(?=\.[A-Za-z_]|[[(])/g)].map((m) => m[1] ?? m[2]));
  const declared = (n) => new RegExp(String.raw`\b(?:const|let|var|function|class)\s+${n}\b|,\s*${n}\s*=[^=]|\b${n}\s*(?:,|\})[^;]*\bfrom\b|\bas\s+${n}\b|\{[^}]*\b${n}\b[^}]*\}\s*=`).test(src);
  const missing = [...used].filter((n) => !declared(n) && !(n in globalThis));
  ok(!missing.length, `${f}: every constant is declared${missing.length ? ` (missing: ${missing.join(", ")})` : ""}`);
}
console.log(fails ? `${fails} FAILED` : "all declared tests passed");
process.exit(fails ? 1 : 0);
