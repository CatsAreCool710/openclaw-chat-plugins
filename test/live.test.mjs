// OpenClaw may load a plugin twice and retire a copy: the newest answers, and turns go through a live one
import { liveApi, runTurn, pristine } from "../packages/chat-games/lib/live.js";
let fails = 0; const ok = (c, m) => { console.log(`${c ? "  OK" : "  BAD"} ${m}`); if (!c) fails++; };
const make = (name) => { const a = { name, hooks: {}, tools: {}, retired: false, ran: 0, on(n, f) { a.hooks[n] = f; }, registerTool(t) { a.tools[t.name] = t; },
  runtime: { subagent: { run: async () => { if (a.retired) throw new Error('Plugin "x" runtime is no longer active'); a.ran++; return { runId: a.name }; } } } }; return a; };
const reg = (raw) => { const api = liveApi(raw, "x"); const games = { owner: raw.name }; api.on("hook", () => games.owner); api.registerTool({ name: "t", execute: async () => games.owner }); };
const one = make("one"), two = make("two");
reg(one); ok(one.hooks.hook() === "one", "one copy answers for itself");
reg(two); ok(one.hooks.hook() === "two" && two.hooks.hook() === "two", "both copies answer from the newest");
ok((await one.tools.t.execute()) === "two", "tools too");
two.retired = true; ok((await runTurn("x", {})).runId === "one", "the newest is retired: the turn goes through the other");
two.retired = false; one.retired = true; reg(two); ok((await runTurn("x", {})).runId === "two", "and the other way round");
two.retired = true; let e; try { await runTurn("x", {}); } catch (x) { e = x; } ok(/no longer active/.test(e?.message), "none left: it says so");
const lib = { list: [1, 2], map: { a: 1 } }; pristine(lib); lib.list.push(3); lib.map.b = 2; pristine(lib);
ok(lib.list.join() === "1,2" && Object.keys(lib.map).join() === "a", "shared lists go back to how they shipped");
console.log(fails ? `${fails} FAILED` : "all live-copy tests passed"); process.exit(fails ? 1 : 0);
