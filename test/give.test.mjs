// Giving a fish: in plain words, and exactly the one just caught (`give nick last).
import { Fishing, plainGive, CATCHES } from "../packages/chat-games/lib/fishing.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log("plain words");
const cases = [
  ["give to sam", { to: "sam", what: "last" }],
  ["give it to sam", { to: "sam", what: "last" }],
  ["I'll give it to Sam.", { to: "Sam", what: "last" }],
  ["gives the fish to @sam", { to: "sam", what: "last" }],
  ["hand it over to sam!", { to: "sam", what: "last" }],
  ["give my rainbow trout to sam", { to: "sam", what: "rainbow trout" }],
  ["give sam the fish", { to: "sam", what: "last" }],
  ["give sam it", { to: "sam", what: "last" }],
];
for (const [said, want] of cases) ok(same(plainGive(said), want), `"${said}" -> ${JSON.stringify(plainGive(said))}`);
for (const said of ["give me a break", "give it up", "I'd give anything to know", "give up on it", "give a shout to everyone in the room tonight", "hand me the remote", "give it to me", "give it to you", "hand it to everyone"])
  ok(plainGive(said) === null, `left alone: "${said}"`);

console.log("the last catch, exactly");
let t = Date.UTC(2026, 11, 8, 20);
let seq = [], i = 0;
const rand = () => (i < seq.length ? seq[i++] : 0.5);
const roll = (...xs) => { seq = xs; i = 0; };
const store = { state: {}, save() {} };
const F = new Fishing(store, { rand, now: () => t, cooldownMs: 0 });
const total = CATCHES.reduce((a, c) => a + c.w, 0);
const at = (name) => { let b = 0; for (const c of CATCHES) { if (c.name === name) return (b + c.w / 2) / total; b += c.w; } };
roll(0.5, at("rainbow trout"), 0.99); // a big one first
F.cast("amy", {});
t += 1000;
roll(0.5, at("rainbow trout"), 0.01); // then a small one: the last catch
F.cast("amy", {});
const creel = store.state.fish.players.amy.creel;
const small = Math.min(...creel.map((f) => f.lbs)), big = Math.max(...creel.map((f) => f.lbs));
const r = F.give("amy", "bob", "last", {});
ok(r.ok && r.message.includes(`${small} pounds`), `the one just caught, not the bigger trout: ${r.message}`);
ok(creel.length === 1 && creel[0].lbs === big && store.state.fish.players.bob.creel[0].lbs === small, "the big one stays");
ok(!F.give("amy", "bob", "last", {}).ok, "and only once");
ok(!F.release("amy").ok, "a fish given away can't be released after");

console.log(fails ? `${fails} FAILED` : "all give tests passed");
process.exit(fails ? 1 : 0);
