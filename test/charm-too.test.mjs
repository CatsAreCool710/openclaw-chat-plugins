// two people befriending the same visitor: the second one counts too, once, and only for a moment
import { Ducks } from "../packages/chat-games/lib/outdoor.js";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
let fails = 0; const ok = (c, l) => { if (!c) fails++; console.log(`  ${c ? "ok  " : "FAIL"} ${l}`); };
let t = 1e9; const store = { state: { ducks: { chans: {}, players: {} } }, save() {} };
const D = new Ducks(store, { now: () => t, rand: () => 0 }); const come = (kind) => { store.state.ducks.chans["#c"] = { chan: "#c", on: true, nextAt: 9e15, duck: { at: t, spotted: t, ...(kind ? { kind } : {}) } }; };
come(); D.charm("#c", "amy", 0); ok(D.charmToo("#c", "bob")?.name === "duck" && D.friendsOf("bob") === 1 && D.friendsOf("amy") === 1, "both have it");
ok(D.charmToo("#c", "bob") === null && D.charmToo("#c", "amy") === null, "nobody twice");
come("reindeer"); D.charm("#c", "amy", 0); ok(D.charmToo("#c", "bob")?.name === "reindeer" && store.state.ducks.players.bob.deerFriends === 1, "a reindeer counts as one");
come(); D.charm("#c", "amy", 0); t += 16_000; ok(D.charmToo("#c", "cat") === null, "too late");
console.log(fails ? `${fails} FAILED` : "all charm-too tests passed"); process.exit(fails ? 1 : 0);
