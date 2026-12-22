// `wtfw: the cheeky weather. Open-Meteo is faked here; the numbers and words are checked, and the moods.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { units } from "../packages/chat-games/lib/wtfw.js";
import { Wtfw, MOODS, RUDE, ANGLES } from "../packages/chat-games/lib/wtfw.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wtfw-"));
const file = path.join(dir, "wtfw.json");
const places = {
  springfield: [
    { name: "Springfield", admin1: "Illinois", country: "United States", country_code: "US", latitude: 39.8, longitude: -89.6 },
    { name: "Springfield", admin1: "Missouri", country: "United States", country_code: "US", latitude: 37.2, longitude: -93.3 },
  ],
  paris: [{ name: "Paris", admin1: "Île-de-France", country: "France", country_code: "FR", latitude: 48.85, longitude: 2.35 }],
  richmond: [
    { name: "Richmond", admin1: "Virginia", country: "United States", country_code: "US", latitude: 36.8, longitude: -76.3 },
    { name: "Richmond", admin1: "England", country: "United Kingdom", country_code: "GB", latitude: 50.8, longitude: -1.09 },
  ],
  "new york": [{ name: "New York", admin1: "New York", country: "United States", country_code: "US", latitude: 40.7, longitude: -74 }],
};
let now = { temperature_2m: -25, apparent_temperature: -38, weather_code: 3, wind_speed_10m: 7, wind_direction_10m: 350 };
let calls = [], down = false;
const fetchImpl = async (url) => {
  calls.push(url);
  if (down) throw new Error("ECONNREFUSED");
  const u = new URL(url);
  if (u.hostname === "api.zippopotam.us") return u.pathname === "/us/46580"
    ? { ok: true, json: async () => ({ places: [{ "place name": "Warsaw", state: "Indiana", latitude: "41.24", longitude: "-85.85" }] }) } : { ok: false, status: 404 };
  if (u.hostname.startsWith("geocoding")) {
    const cc = u.searchParams.get("countryCode");
    return { ok: true, json: async () => ({ results: (places[u.searchParams.get("name").toLowerCase()] ?? []).filter((x) => !cc || x.country_code === cc) }) };
  }
  return { ok: true, json: async () => ({ current: now, daily: { weather_code: [3, 71], temperature_2m_max: [-20.4, -10], temperature_2m_min: [-31, -28], precipitation_probability_max: [10, 60] } }) };
};
let t = 0;
const W = new Wtfw({ file, fetchImpl, rand: () => 0, now: () => t });

console.log("a place, and the facts");
let r = await W.report({ nick: "Amy", query: "Springfield, MO" });
ok(r.ok && r.place === "Springfield, Missouri", `the state picks the right one: ${r.place}`);
ok(/countryCode=US/.test(calls[0]), "US places are searched in the US");
ok(r.facts === "Springfield, Missouri: -25°F (-32°C), feels like -38°F (-39°C), overcast, wind 7 mph (11 km/h) from the north. Today high -20°F (-29°C), low -31°F (-35°C), 10% chance of rain or snow. Tomorrow snow, high -10°F (-23°C), low -28°F (-33°C), 60% chance of rain or snow.", r.facts);
ok(r.mood === "arctic" && r.headline === "IT'S COLD AS HELL." && r.emoji === "🥶", `${r.mood}: ${r.headline}`);
ok(/fahrenheit/.test(calls[1]) && /mph/.test(calls[1]), "US: °F and mph");
ok(Wtfw.plain(r).startsWith("🥶 IT'S COLD AS HELL. Springfield, Missouri: -25°F") && Wtfw.plain(r).endsWith("Your nose hairs just froze together."), "the plain version");

console.log("the explicit version");
r = await W.report({ nick: "Amy", query: "Springfield, MO", explicit: true });
ok(r.ok && r.explicit && r.headline === "IT'S FUCKING ARCTIC." && /froze/.test(r.quip) && r.facts.startsWith("Springfield, Missouri: -25°F"), `${r.headline} ${r.quip}`);
ok(/I can't find a fucking place/.test((await W.report({ nick: "x", query: "Nowhereville", explicit: true })).message), "explicit errors too");

console.log("wtfw keeps to a mild swear, wtffw goes all the way");
{
  const clean = Object.values(MOODS).flatMap((m) => [...m.heads, ...m.quips]);
  ok(!clean.some((x) => /fuck|shit|\bass\b|goddamn|sex|nipple|shrink|load|balls/i.test(x)), "no f-words, crude jokes or innuendo in the wtfw lines");
  ok(Object.keys(RUDE).every((k) => MOODS[k]) && Object.values(RUDE).some((m) => m.quips.some((q) => /shrinkage|load/i.test(q))), "wtffw has its innuendo, for every mood wtfw has");
}

console.log("remembered");
calls = [];
r = await W.report({ nick: "amy" });
ok(r.ok && r.place === "Springfield, Missouri" && calls.length === 0, "wtfw alone: the saved place, and a cached forecast");
t += 11 * 60_000;
r = await W.report({ nick: "amy" });
ok(calls.length === 1 && !calls[0].includes("geocoding"), "after ten minutes the forecast is fetched again, the place isn't");
ok(JSON.parse(fs.readFileSync(file, "utf8")).places.amy.name === "Springfield, Missouri", "saved to disk");
ok(!(await W.report({ nick: "bob" })).ok && /wtfw where\?/.test((await W.report({ nick: "bob" })).message), "nothing saved: asks where");

console.log("places the way people type them");
const where = async (q) => { t += 11 * 60_000; return (await W.report({ nick: "pat", query: q })).place; };
ok(await where("46580 in usa") === "Warsaw, Indiana" && await where("46580") === "Warsaw, Indiana" && await where("46580 USA") === "Warsaw, Indiana", "a US ZIP code");
ok(await where("99999") === undefined, "a ZIP code that isn't one");
ok(await where("Richmond UK") === "Richmond, United Kingdom" && await where("Richmond, VA") === "Richmond, Virginia", "no comma needed");
ok(await where("New York NY") === "New York, New York" && await where("Richmond in England") === "Richmond, United Kingdom", "two words, and 'in'");
r = await W.report({ nick: "quin", query: "set Richmond UK" });
ok(r.ok && W.state.places.quin.name === "Richmond, United Kingdom", "wtfw set place");
await W.report({ nick: "dee", query: "Paris", remember: false });
ok(!W.state.places.dee, "opted out: not kept");

console.log("elsewhere: metric, and the moods");
now = { temperature_2m: 31, apparent_temperature: 36, weather_code: 0, wind_speed_10m: 12, wind_direction_10m: 200 };
t += 11 * 60_000;
r = await W.report({ nick: "dee", query: "Paris, France" });
ok(r.place === "Paris, France" && /31°C \(88°F\), feels like 36°C \(97°F\), clear, wind 12 km\/h \(7 mph\) from the south/.test(r.facts) && !/fahrenheit/.test(calls.at(-1)), r.facts);
ok(r.mood === "hell", `36°C feels like hell: ${r.mood}`);
ok(units("GB").speed(16.1) === "10 mph (16 km/h)" && units("GB").temp(-0.4) === "0°C (31°F)" && units("AU").speed(10) === "10 km/h (6 mph)" && units(undefined).temp(20) === "20°C (68°F)", "the UK: miles but Celsius; no country: metric first");
const mood = async (c) => { now = { temperature_2m: 50, apparent_temperature: 50, weather_code: 3, wind_speed_10m: 5, wind_direction_10m: 0, ...c }; t += 11 * 60_000; return (await W.report({ nick: "amy" })).mood; };
ok(await mood({ weather_code: 95 }) === "thunder" && await mood({ weather_code: 73 }) === "snow" && await mood({ weather_code: 63 }) === "wet" && await mood({ weather_code: 45 }) === "fog", "thunder, snow, rain, fog");
ok(await mood({ wind_speed_10m: 40 }) === "gale" && await mood({ apparent_temperature: 5 }) === "freezing" && await mood({ apparent_temperature: 35 }) === "cold", "wind, freezing, cold");
ok(await mood({ apparent_temperature: 72, weather_code: 1 }) === "nice" && await mood({}) === "meh" && await mood({ apparent_temperature: 88 }) === "hot", "nice, meh, hot");
await mood({ apparent_temperature: 51 });
ok(!/feels like/.test((await W.report({ nick: "amy" })).facts), "no feels-like when it's the same");

console.log("when things go wrong");
r = await W.report({ nick: "eve", query: "Springfield, Narnia" });
ok(!r.ok && /can't find a place called "Springfield, Narnia"/.test(r.message), r.message);
ok(!(await W.report({ nick: "eve", query: "Nowhereville" })).ok, "no results");
down = true; t += 11 * 60_000;
r = await W.report({ nick: "amy" });
ok(!r.ok && /look out a damn window/.test(r.message) && /ECONNREFUSED/.test(r.error), r.message);
console.log("an add-on quip for one feature");
down = false;
for (const m of Object.values(MOODS)) m.quips.unshift({ text: "Only where it's on.", feature: "extra" }, { text: 7 });
r = await W.report({ nick: "amy", featureOn: (f) => f === "extra" });
ok(r.quip === "Only where it's on.", `on: ${r.quip}`);
r = await W.report({ nick: "amy", featureOn: () => false });
ok(r.ok && r.quip === MOODS[r.mood].quips[2], `off, and a broken one skipped: ${r.quip}`);
for (const m of Object.values(MOODS)) m.quips.splice(0, 2);
ok(W.forget("AMY") === "weather place" && !W.state.places.amy && W.forget("amy") === "", "forget");

fs.rmSync(dir, { recursive: true, force: true });
console.log("a different take each time");
{
  let x = 0.5;
  const sig = { nick: "sam", how: "one big comparison, \"IT'S COLDER THAN ...\"", examples: ["It's wetter than a fish's sock."] };
  const V = new Wtfw({ file: path.join(dir, "v.json"), fetchImpl, rand: () => x, now: () => t, signature: sig });
  const keys = [];
  for (let i = 0; i < 40; i++) { x = (i * 0.37) % 1; keys.push(V.angle().key); }
  ok(keys.every((k, i) => k === "signature" || !keys.slice(Math.max(0, i - 4), i).includes(k)), "no take repeats within the last four");
  const sigs = keys.filter((k) => k === "signature").length;
  ok(sigs >= 3 && sigs <= 12, `the signature style comes up now and then (${sigs} of 40)`);
  const a = V.angle("signature");
  ok(a.key === "signature" && /^sam style: one big comparison/.test(a.text) && /fish's sock/.test(a.text), "signature style when asked, with its examples");
  ok(JSON.stringify(V.styleAsked("springfield sam style")) === '{"place":"springfield","asked":true}' && V.styleAsked("sam").asked && V.styleAsked("Anchorage like sam").place === "Anchorage", "asked for by name");
  ok(!V.styleAsked("Samsonville").asked && !V.styleAsked("Springfield IL").asked, "place names left alone");
  ok(!new Wtfw({ file: path.join(dir, "n.json"), fetchImpl, rand: () => 0 }).styleAsked("springfield sam").asked, "no signature configured: nothing special");
  ok(Array.from({ length: 30 }, () => new Wtfw({ file: path.join(dir, "n2.json"), fetchImpl, rand: Math.random }).angle().key).every((k) => k !== "signature"), "and never picked");
  const facts = "Nome, Alaska: 7°F, clear, no wind.";
  V.noteSaid(`FROZEN FUCKING SOLID. ${facts} Lick a pole and see.`, facts);
  const v = V.variety();
  ok(/FROZEN FUCKING SOLID\. … Lick a pole and see\./.test(v.text) && !v.text.includes("7°F"), "the last report's own words are passed on, not its numbers");
  ok(/frozen balls/.test(v.text), "the worn-out jokes are named");
  for (let i = 0; i < 12; i++) V.noteSaid(`line ${i} ${facts}`, facts);
  ok(V.recent(10).length === 8, "keeps the last eight");
}
{
  console.log("named styles");
  const C = new Wtfw({ file: null, rand: () => 0, signature: { nick: "sam", comparison: true, examples: ["It's hotter than a stove."] } });
  const cs = C.variety("signature", { mood: "wet", explicit: true });
  ok(cs.only && /"IT'S WETTER THAN \.\.\."/.test(cs.text) && /filthy/.test(cs.text) && /hotter than a stove/.test(cs.text), "the comparison signature: the word comes from the weather");
  ok(/IT'S COLDER THAN/.test(C.variety("signature", { mood: "snow" }).text) && !/filthy/.test(C.variety("signature", { mood: "snow" }).text), "snow is colder, and wtfw stays clean");
  const S = new Wtfw({ file: null, signature: { nick: "sam", how: "x" }, styles: { dialect: { names: ["sams way"], how: "like sam talks" } } });
  const st = (a) => S.styleAsked(a);
  ok(st("springfield drunk").style === "drunk" && st("springfield drunk").place === "springfield", "a style after the place");
  ok(st("like a pirate").style === "pirate" && st("like a pirate").place === "", "a style alone");
  ok(st("paris france as igor").place === "paris france" && st("Springfield IL drunk style").place === "Springfield IL", "as X, X style");
  ok(!st("cat island").style && !st("anchorage").style, "places that only look like one stay places");
  ok(st("springfield sam style").asked && !st("springfield sam style").style, "the signature still works");
  ok(st("springfield sams way").style === "dialect", "styles from config");
  ok(/drunk weather reporter/.test(S.variety("drunk").text) && S.variety("drunk").angle === "drunk", "a style's prompt");
  S.state.places.sam = { name: "Springfield", nick: "sam" };
  ok(S.placeOf("@Sam")?.name === "Springfield" && S.placeOf("nobody") === null, "someone else's saved place");
}
console.log(fails ? `${fails} FAILED` : "all wtfw tests passed");
process.exit(fails ? 1 : 0);
