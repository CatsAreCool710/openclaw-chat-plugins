// Credits from other games: coins fished up, and the wallet's daily cap for each kind of bonus.
import { Fishing, CATCHES, COINS } from "../packages/chat-games/lib/fishing.js";
import { Slots, BONUS_CAPS, START } from "../packages/chat-games/lib/slots.js";
import { Achievements } from "../packages/chat-games/lib/achievements.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
let t = Date.UTC(2026, 11, 8, 20);
let seq = [], i = 0;
const rand = () => (i < seq.length ? seq[i++] : 0.5);
const roll = (...xs) => { seq = xs; i = 0; };
const store = { state: {}, save() {} };
const F = new Fishing(store, { rand, now: () => t, cooldownMs: 0 });
const slice = (name, coins) => {
  const list = [...CATCHES, ...COINS.filter((c) => c.coin <= coins)];
  const total = list.reduce((a, c) => a + c.w, 0);
  let before = 0;
  for (const c of list) { if (c.name === name) return (before + c.w / 2) / total; before += c.w; }
  return null;
};

console.log("fishing up coins");
roll(0.5, slice("gold 25-credit coin", 50));
let r = F.cast("amy", { specials: { coins: 50 } });
ok(r.coin === 25 && /gold 25-credit coin! That's 25 credits for the slots wallet\./.test(r.message), r.message);
ok(store.state.fish.players.amy.coins === 1 && store.state.fish.players.amy.goldCoins === 1 && !store.state.fish.players.amy.creel.length, "counted, and not in the creel");
ok(slice("gold 25-credit coin", 10) === null, "only coins that fit what's left of today's cap are offered");
roll(0.5, 0.9999);
r = F.cast("bob", { specials: { coins: 0 } });
ok(!r.coin, `no room left: no coins at all (${r.message})`);
const w = COINS.reduce((a, c) => a + c.w, 0), all = [...CATCHES, ...COINS].reduce((a, c) => a + c.w, 0);
const ev = (COINS.reduce((a, c) => a + c.w * c.coin, 0) / all) * 0.85; // a cast catches something 85% of the time
ok(ev > 0.1 && ev < 0.35 && w / all < 0.03, `about a fifth of a credit a cast on average (${ev.toFixed(2)}), coins in under 3% of catches`);

console.log("tech junk has its own line");
roll(0.5, slice("ESP32 dev board", 0));
r = F.cast("cy", {});
ok(/ESP32 dev board\. Its blue LED is still blinking/.test(r.message) && !/Not exactly dinner/.test(r.message), r.message);

console.log("the wallet's daily caps");
const S = new Slots({ file: "", now: () => t, day: (x) => new Date(x).toISOString().slice(0, 10) });
ok(S.bonusLeft("amy", "fish") === BONUS_CAPS.fish, "a full cap to start");
ok(S.bonus("amy", "fish", 25) === 25 && S.player("amy").credits === START + 25, "paid in, on top of the starting credits");
ok(S.bonus("amy", "fish", 50) === BONUS_CAPS.fish - 25 && S.bonus("amy", "fish", 5) === 0, "capped for the day");
ok(S.bonus("amy", "bingo", 10) === 10, "each kind has its own cap");
ok(S.bonus("amy", "jar", 30) === 30 && S.bonus("amy", "jar", 30) === BONUS_CAPS.jar - 30 && S.bonus("amy", "jar", 1) === 0, "swear jar getaways: capped too");
ok(S.bonus("amy", "nonsense", 10) === 0 && S.bonus("amy", "bingo", -5) === 0 && S.bonus("amy", "bingo", "x") === 0, "nothing for an unknown kind or a bad amount");
t += 24 * 3600_000;
ok(S.bonusLeft("amy", "fish") === BONUS_CAPS.fish && S.bonus("amy", "fish", 5) === 5, "a new day, a new cap");
ok(S.player("amy").bonusTotal === BONUS_CAPS.fish + 15 + BONUS_CAPS.jar, `the total is kept (${S.player("amy").bonusTotal})`);

console.log("bingo catchphrases");
{
  const A = new Achievements({ file: "" });
  const stats = (said) => ({ games: [{ key: "bingo", players: [{ nick: "amy", values: { finds: 1 } }] }], bingoSaid: { amy: said } });
  A.check(stats({ dude: 3 })); // the first check only records
  const got = A.check(stats({ dude: 10, ...Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`p${i}`, 1])) }));
  const ids = got.flatMap((x) => x.list.map((a) => a.id));
  ok(ids.includes("bingo-catch") && ids.includes("bingo-variety"), `the same square 10 times, and 25 different ones: ${ids}`);
}

console.log(fails ? `${fails} FAILED` : "all coin tests passed");
process.exit(fails ? 1 : 0);
