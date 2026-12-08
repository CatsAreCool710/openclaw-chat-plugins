// chat-games add-ons: loading them (and surviving broken ones), calling their hooks, the example add-on.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAddons, hooksFor } from "../packages/chat-games/lib/addons.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const here = path.dirname(fileURLToPath(import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "addons-"));
const warned = [], info = [];
const log = { info: (m) => info.push(m), warn: (m) => warned.push(m) };
const lib = { statGames: [], achievements: [], bingoPhrases: [] };
const host = { dir, prefix: "`", low: (s) => String(s ?? "").toLowerCase(), log, lib, chat: {} };

console.log("loading");
const broken = path.join(dir, "broken.mjs");
fs.writeFileSync(broken, "export default function () { throw new Error('nope'); }\n");
const noId = path.join(dir, "noid.mjs");
fs.writeFileSync(noId, "export default () => ({ commands: {} });\n");
const example = path.join(here, "../packages/chat-games/examples/high-five/index.js");
const A = loadAddons([broken, { path: example, config: { missChance: 0 } }, noId, "", { path: path.join(dir, "missing.mjs") }], host, log);
ok(A.list.length === 1 && A.list[0].id === "highfive", "only the good one loads");
ok(warned.length === 3 && warned.some((w) => /nope/.test(w)) && warned.some((w) => /id/.test(w)), "the broken ones are logged, not thrown");
ok(info.some((m) => /add-on highfive loaded/.test(m)), "the good one is logged too");
ok(lib.statGames[0]?.key === "highfive" && lib.achievements[0]?.id === "highfive-10" && lib.bingoPhrases.includes("high five"), "it added to the shared lists");
ok(loadAddons(undefined, host, log).list.length === 0 && loadAddons("nonsense", host, log).list.length === 0, "no add-ons is fine");

console.log("hooks");
const said = [];
const c = (over = {}) => ({ name: "highfive", arg: "bob", rawArg: "bob", chan: "#c", nick: "amy", on: () => true, say: (m) => { said.push(m); return m; }, ...over });
ok(A.command("highfive", c()) === "amy high-fives bob. Up top!", "a command");
ok(A.command("highfive", c({ on: (f) => f !== "highfive" })) === null, "switched off: chat-games keeps the command");
ok(A.command("nosuch", c()) === null, "not theirs");
ok(A.merged("aliases").hi5 === "highfive" && A.listed("helpGames").join() === "highfive" && /highfive nick/.test(A.merged("help").highfive), "aliases and help");
ok(JSON.parse(fs.readFileSync(path.join(dir, "highfive.json"), "utf8")).players.amy.given === 1, "it keeps its own file");
ok(A.all("forget", "amy").join() === "high fives" && A.all("forget", "amy").length === 0, "forget");

const H = hooksFor([
  { id: "a", busy: () => false, status: () => "a's line", tick: () => { throw new Error("boom"); } },
  { id: "b", busy: (ch) => ch === "#c", status: () => "", rewrite: () => "`x" },
], log);
ok(H.first("busy", "#c") === true && H.first("busy", "#d") === null, "first: the first real answer");
ok(H.all("status").join() === "a's line", "all: only real answers");
ok(H.all("tick").length === 0 && warned.some((w) => /a tick failed/.test(w)), "a hook that throws is logged and skipped");
ok(H.first("rewrite", {}) === "`x" && H.first("nothing") === null, "hooks nobody has");

// async hooks: a failure is logged, never left unhandled (that would take the gateway down); only
// commands may answer later, so an async busy() can't read as "busy" forever
{
  let unhandled = 0;
  const onU = () => unhandled++;
  process.on("unhandledRejection", onU);
  const P = hooksFor([{ id: "z", busy: async () => false, tick: async () => { throw new Error("late boom"); },
    commands: { zz: async () => ({ reply: "later" }), zfail: async () => { throw new Error("cmd boom"); } } }], log);
  ok(P.first("busy", "#c") === null, "an async busy() counts as no answer");
  P.all("tick");
  const r = await P.command("zz", { on: () => true });
  const f = await P.command("zfail", { on: () => true });
  await new Promise((res) => setTimeout(res, 20));
  process.off("unhandledRejection", onU);
  ok(r?.reply === "later" && f === null, "an async command still answers; a failing one is no answer");
  ok(unhandled === 0 && warned.some((w) => /z tick failed: Error: late boom/.test(w)) && warned.some((w) => /returned a promise/.test(w)), "late failures are logged, none unhandled");
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : "all add-on tests passed");
process.exit(fails ? 1 : 0);
