// check_later: scheduled follow-up turns.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LaterChecks, checkPrompt } from "../packages/chat-utils/lib/later.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "later-"));
let t = Date.UTC(2026, 11, 2, 20, 0);
const S = "agent:main:irc:group:#c";
const L = new LaterChecks({ file: path.join(dir, "later.json"), now: () => t });

console.log("check_later");
let r = L.add({ sessionKey: S, nick: "Alex", minutes: 1, what: "the laptop's CPU and RAM again" });
ok(r.ok && r.message === `Okay: I'll check back in 1 minute on "the laptop's CPU and RAM again" (check 1).`, "scheduled");
ok(!L.add({ sessionKey: S, nick: "J", minutes: 0, what: "x" }).ok && !L.add({ sessionKey: S, nick: "J", minutes: 500, what: "x" }).ok, "1 to 180 minutes");
ok(!L.add({ sessionKey: S, nick: "J", minutes: 5, what: "   " }).ok && !L.add({ nick: "J", minutes: 5, what: "x" }).ok, "needs something to check and a conversation");
L.add({ sessionKey: S, nick: "amy", minutes: 5, what: "a" }); L.add({ sessionKey: S, nick: "amy", minutes: 5, what: "b" }); L.add({ sessionKey: S, nick: "amy", minutes: 5, what: "c" });
ok(!L.add({ sessionKey: S, nick: "Amy", minutes: 5, what: "d" }).ok && L.add({ sessionKey: S, nick: "boss", isOwner: true, minutes: 5, what: "e" }).ok, "3 per person; owners aren't limited");
ok(L.list({ nick: "alex" }).message.startsWith(`1: "the laptop's CPU and RAM again" for Alex in 1 minute`), "list your own");
ok(!L.cancel({ id: "2", nick: "Alex" }).ok && L.cancel({ id: "#2", nick: "amy" }).ok, "only yours (or an owner) can be cancelled");
ok(new LaterChecks({ file: path.join(dir, "later.json"), now: () => t }).list({ all: true }).message.includes("for boss"), "kept across restarts");
t += 61_000;
let d = L.takeDue();
ok(d.due.length === 1 && d.due[0].nick === "Alex" && !L.list({ nick: "Alex" }).message.includes("CPU"), "due checks are taken once");
ok(checkPrompt(d.due[0], t).startsWith(`[scheduled check] 1 minute ago, Alex asked you to check back on this: "the laptop's CPU and RAM again". Do it now, using your tools`), "the follow-up turn's prompt");
t += 60 * 60_000;
d = L.takeDue();
ok(d.due.length === 0 && d.stale.length === 3, "checks missed by a long way (gateway down) are dropped, not fired late");
L.add({ sessionKey: S, nick: "zoe", minutes: 9, what: "z" });
ok(L.forgetNick("zoe") === "1 scheduled checks" && !L.list({ all: true }).message.includes("zoe"), "forget me");

fs.rmSync(dir, { recursive: true });
console.log(fails ? `${fails} FAILED` : "all check_later tests passed");
process.exit(fails ? 1 : 0);
