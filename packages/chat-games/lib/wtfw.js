// `wtfw: the weather, the cheeky way. The facts come from Open-Meteo (free, no key), fetched here so
// the numbers are real; the bot tells it like a cheeky all-caps weather app (a damn or a hell now and then, not a swear fest).
// `wtfw place (or `wtfw set place) remembers your place, so `wtfw alone does it again. Places come the
// way people type them: "Springfield, IL", "London UK", "46580 in usa" (a US ZIP code, via zippopotam.us).
import fs from "node:fs";
import path from "node:path";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const pick = (xs, rand) => xs[Math.floor(rand() * xs.length)];
const US = { al: "alabama", ak: "alaska", az: "arizona", ar: "arkansas", ca: "california", co: "colorado", ct: "connecticut", de: "delaware", fl: "florida", ga: "georgia",
  hi: "hawaii", id: "idaho", il: "illinois", in: "indiana", ia: "iowa", ks: "kansas", ky: "kentucky", la: "louisiana", me: "maine", md: "maryland", ma: "massachusetts",
  mi: "michigan", mn: "minnesota", ms: "mississippi", mo: "missouri", mt: "montana", ne: "nebraska", nv: "nevada", nh: "new hampshire", nj: "new jersey", nm: "new mexico",
  ny: "new york", nc: "north carolina", nd: "north dakota", oh: "ohio", ok: "oklahoma", or: "oregon", pa: "pennsylvania", ri: "rhode island", sc: "south carolina",
  sd: "south dakota", tn: "tennessee", tx: "texas", ut: "utah", vt: "vermont", va: "virginia", wa: "washington", wv: "west virginia", wi: "wisconsin", wy: "wyoming", dc: "district of columbia" };
const COUNTRY = { us: "us", usa: "us", "united states": "us", america: "us", uk: "gb", gb: "gb", england: "gb", scotland: "gb", wales: "gb", britain: "gb", "great britain": "gb",
  canada: "ca", australia: "au", "new zealand": "nz", ireland: "ie", germany: "de", france: "fr", netherlands: "nl", sweden: "se", norway: "no", finland: "fi", denmark: "dk", india: "in",
  japan: "jp", china: "cn", "south korea": "kr", philippines: "ph", indonesia: "id", malaysia: "my", singapore: "sg", thailand: "th", vietnam: "vn", pakistan: "pk", israel: "il", turkey: "tr", egypt: "eg",
  "south africa": "za", nigeria: "ng", kenya: "ke", brazil: "br", argentina: "ar", chile: "cl", colombia: "co", peru: "pe", mexico: "mx", spain: "es", portugal: "pt", italy: "it", greece: "gr", poland: "pl",
  austria: "at", switzerland: "ch", belgium: "be", iceland: "is", czechia: "cz", hungary: "hu", romania: "ro", bulgaria: "bg", croatia: "hr", serbia: "rs", slovenia: "si", slovakia: "sk", estonia: "ee", latvia: "lv", lithuania: "lt", ukraine: "ua" };
const AU = { nsw: "new south wales", vic: "victoria", qld: "queensland", wa: "western australia", sa: "south australia",
  tas: "tasmania", act: "australian capital territory", nt: "northern territory" };
const PROVINCES = { ab: "alberta", bc: "british columbia", mb: "manitoba", nb: "new brunswick", nl: "newfoundland and labrador", ns: "nova scotia", on: "ontario", pe: "prince edward island", qc: "quebec", sk: "saskatchewan", yt: "yukon", nt: "northwest territories", nu: "nunavut" };
// weather codes (WMO), as words
const SKY = (c) => (c === 0 ? "clear" : c === 1 ? "mostly clear" : c === 2 ? "partly cloudy" : c === 3 ? "overcast" : c === 45 || c === 48 ? "fog"
  : c >= 51 && c <= 57 ? "drizzle" : c === 66 || c === 67 ? "freezing rain" : c >= 61 && c <= 65 ? "rain" : c >= 71 && c <= 77 ? "snow"
  : c >= 80 && c <= 82 ? "rain showers" : c === 85 || c === 86 ? "snow showers" : c >= 95 ? "thunderstorms" : "weather");
const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const fromDir = (deg) => COMPASS[Math.round(((Number(deg) % 360) + 360) % 360 / 45) % 8];

// the mood: what it is, mostly, judged in Fahrenheit and mph whatever the units shown
export const MOODS = {
  thunder: { emoji: "⛈️", heads: ["THUNDER. STAY INSIDE.", "THE SKY IS YELLING AGAIN."], quips: ["Unplug something.", "Zeus is in a mood."] },
  snow: { emoji: "❄️", heads: ["IT'S SNOWING. AGAIN.", "MORE DAMN SNOW."], quips: ["Shovel's by the door.", "Pretty for about four minutes."] },
  wet: { emoji: "🌧️", heads: ["IT'S WET OUT.", "GRAB A DAMN UMBRELLA."], quips: ["Your socks are already doomed.", "Ducks are thrilled. Nobody else is."] },
  fog: { emoji: "🌫️", heads: ["WHERE DID EVERYTHING GO?", "IT'S SOUP OUT THERE."], quips: ["Headlights on.", "Somewhere out there is a road."] },
  arctic: { emoji: "🥶", heads: ["IT'S COLD AS HELL.", "YOUR FACE WILL FALL OFF."], quips: ["Your nose hairs just froze together.", "Even the ravens filed a complaint."] },
  freezing: { emoji: "🥶", heads: ["IT'S FREEZING.", "COLD AS HECK."], quips: ["Wear the ugly hat.", "Plug the car in."] },
  cold: { emoji: "🧥", heads: ["IT'S COLD.", "IT'S NIPPY OUT."], quips: ["Jacket. Now.", "Hot cocoa weather, at least."] },
  gale: { emoji: "💨", heads: ["IT'S BLOWING A GALE.", "HOLD ONTO YOUR HAT."], quips: ["Your trash bins are in the next county.", "Umbrellas need not apply."] },
  hell: { emoji: "🔥", heads: ["IT'S HOT AS HELL.", "THE SUN WANTS YOU DEAD."], quips: ["Stay in the shade, you lizard.", "Drink some damn water."] },
  hot: { emoji: "🥵", heads: ["IT'S HOT.", "SWEATY OUT THERE."], quips: ["Shorts, sunscreen, no regrets.", "The asphalt is soft. That's bad."] },
  nice: { emoji: "😎", heads: ["IT'S ACTUALLY NICE.", "GET YOUR BUTT OUTSIDE."], quips: ["Enjoy it, it won't last.", "Go touch some grass."] },
  meh: { emoji: "🤷", heads: ["IT'S MEH.", "IT'S WEATHER, I GUESS."], quips: ["Wear whatever.", "Nothing to see here."] },
};
// `wtffw: the full explicit version
// the explicit version's lines (wtffw); MOODS above keeps to a mild swear, nothing crude
export const RUDE = {
  thunder: { heads: ["IT'S FUCKING THUNDERING.", "THE SKY IS SCREAMING. STAY THE FUCK INSIDE."], quips: ["Unplug your shit.", "Zeus is pissed and he's aiming at you.", "The sky's banging so hard the neighbors are complaining."] },
  snow: { heads: ["IT'S FUCKING SNOWING.", "MORE GODDAMN SNOW."], quips: ["Shovel's by the door, dipshit.", "Pretty for four minutes, then a pain in the ass.", "Mother Nature's blowing her load all over your driveway."] },
  wet: { heads: ["IT'S FUCKING WET.", "IT'S PISSING DOWN."], quips: ["Your socks are fucked.", "Ducks are thrilled. Everyone else can fuck off inside.", "Dripping wet, and not the fun kind."] },
  fog: { heads: ["WHERE THE FUCK DID EVERYTHING GO?", "IT'S FUCKING SOUP OUT THERE."], quips: ["Headlights on, genius.", "Somewhere out there is a road. Good fucking luck.", "Thick, moist and everywhere. Nobody asked for this."] },
  arctic: { heads: ["IT'S FUCKING ARCTIC.", "COLD AS A WITCH'S TIT."], quips: ["Your nose hairs just froze together.", "Even the ravens are saying fuck this.", "Cold enough to shrink everything that matters. Wear the long johns."] },
  freezing: { heads: ["IT'S FUCKING FREEZING.", "COLD AS SHIT."], quips: ["Wear the ugly fucking hat.", "Plug the damn car in.", "Nipples could cut glass out there."] },
  cold: { heads: ["IT'S FUCKING COLD.", "IT'S NIPPY AS HELL."], quips: ["Jacket. Now. Jesus.", "Shit-ass cocoa weather.", "Shrinkage weather. Plan accordingly."] },
  gale: { heads: ["IT'S FUCKING BLOWING.", "HOLD ONTO YOUR SHIT."], quips: ["Your trash bins are in the next fucking county.", "Umbrellas can go fuck themselves.", "It's blowing like it's getting paid by the hour."] },
  hell: { heads: ["IT'S HOT AS FUCKING HELL.", "THE SUN WANTS YOU FUCKING DEAD."], quips: ["Stay in the shade, you sweaty lizard.", "Drink some goddamn water.", "Hot, sticky and sweaty, and not the fun kind."] },
  hot: { heads: ["IT'S FUCKING HOT.", "SWEATY AS BALLS."], quips: ["Swamp-ass season.", "The asphalt is soft. That's fucked.", "Hot enough that everything's sticking to everything."] },
  nice: { heads: ["IT'S FUCKING NICE.", "GET YOUR ASS OUTSIDE."], quips: ["Enjoy it, it won't fucking last.", "Go touch some grass, damn it.", "Weather this nice should come with a cigarette after."] },
  meh: { heads: ["IT'S FUCKING MEH.", "IT'S WEATHER. WHO GIVES A SHIT."], quips: ["Wear whatever the hell you want.", "Nothing to see here. Fuck off.", "Like bad sex: over before you notice, and nobody's impressed."] },
};
// A different take each time, so the reports don't all land on the same joke. A regular's own
// signature style can be one of them (config wtfwSignature): one big comparison, say.
export const ANGLES = {
  roast: "roast the person who asked for choosing to live there",
  psa: "a mock-serious public safety announcement",
  sports: "a sports commentator calling the weather like a big game",
  nature: "a hushed nature-documentary narrator",
  review: "a one-star review of the sky",
  roommate: "the weather as a terrible roommate",
  advice: "practical advice gone wrong: what to wear, what not to lick, what to plug in",
  conspiracy: "a weather conspiracy theory",
  oldtimer: "a grumpy old-timer who's seen worse",
  breakup: "a breakup text to the season",
  horoscope: "a horoscope for the day based on the forecast",
};
// Styles people can ask for by name ("wtffw fargo drunk", "wtffw pirate style"); never picked at
// random. config wtfwStyles adds more: { key: { names: ["..."], how: "..." } }.
export const STYLES = {
  drunk: { names: ["drunk", "wasted", "hammered", "tipsy"], how: "as a very drunk weather reporter: slurring, losing the thread, oversharing, hiccuping, but somehow still getting every number right" },
  igor: { names: ["igor", "henchman", "minion"], how: "as Igor, the hunchbacked lab assistant, reporting the weather to his master: \"Yesss, master\", a lightning storm would please the master, the villagers and their torches" },
  catlady: { names: ["cat lady", "crazy cat lady", "catlady", "cat"], how: "as a crazy cat lady who relates all of it to her many cats, by name, and what each of them thinks of the weather" },
  pirate: { names: ["pirate"], how: "as a salty pirate captain reading the skies: arr, the sea, the crew, the rum" },
  noir: { names: ["noir", "detective"], how: "as a hard-boiled film noir detective narrating the weather like a case that went bad" },
  trucker: { names: ["trucker", "cb", "cb radio"], how: "as a trucker on the CB radio, all handles and road slang, ten-four good buddy" },
  shakespeare: { names: ["shakespeare", "bard", "olde"], how: "as an overwrought Shakespearean soliloquy, thee and thou and woe" },
  sportscaster: { names: ["play by play", "announcer"], how: "as a screaming play-by-play announcer calling the weather's big moment" },
  aussie: { names: ["aussie", "australian", "ocker", "bogan"], how: "as a laid-back Aussie bloke leaning on the ute: strewth, she'll be right, mate, arvo, a scorcher or a bit brisk, everything with a shortened name" },
  british: { names: ["british", "brit", "english"], how: "as a very British forecaster apologizing for the weather: mustn't grumble, bit nippy, a spot of rain, put the kettle on, deep understatement about anything terrible" },
  scottish: { names: ["scottish", "scots", "glaswegian"], how: "as a blunt Scot who has seen worse: dreich, baltic, taps aff the moment it's mild, wee, aye right" },
  irish: { names: ["irish"], how: "as an Irish neighbor over the wall: grand soft day, thank God, desperate altogether, there's fierce drying out or there isn't" },
  kiwi: { names: ["kiwi", "new zealander", "nz"], how: "as a relaxed Kiwi: sweet as, yeah nah, chilly bin, jandals, a bit of a southerly, four seasons in one day" },
  canadian: { names: ["canadian", "canuck"], how: "as a painfully polite Canadian: sorry about the weather, eh, toque, double-double, plugging in the car, it's a dry cold" },
  southern: { names: ["southern", "southerner", "dixie"], how: "as a front-porch Southerner with a glass of sweet tea: bless its heart, fixin' to, y'all, hotter than a two-dollar pistol, everybody buying bread and milk at the first snowflake" },
  texan: { names: ["texan"], how: "as a big-hatted Texan to whom all of it is bigger here: howdy, y'all, reckon, blue northers, and if you don't like it, wait five minutes" },
  midwestern: { names: ["midwestern", "midwesterner", "minnesotan"], how: "as a Midwesterner who won't leave the doorway: ope, you betcha, not too bad, could be worse, watch out for deer" },
  newyorker: { names: ["new yorker", "newyorker", "brooklyn"], how: "as an impatient New Yorker in traffic: fuhgeddaboudit, what am I, the weatherman? I'm walkin' here" },
  grandma: { names: ["grandma", "granny", "nana"], how: "as a worried grandma on the phone: have you eaten, wear a hat, call your mother" },
};
// The one-big-comparison signature (config wtfwSignature.comparison): the word is picked here from the
// real weather, so the model only has to finish the sentence.
const COMPARE = { thunder: ["LOUDER", "WILDER"], snow: ["COLDER", "WHITER"], arctic: ["COLDER"], wet: ["WETTER"], fog: ["THICKER", "MURKIER"], gale: ["WINDIER"],
  freezing: ["COLDER"], cold: ["COLDER"], hell: ["HOTTER"], hot: ["HOTTER"], nice: ["NICER", "CLEARER"], meh: ["DULLER", "GRAYER"] };
// openers and jokes she leaned on too hard
const WORN = "frozen balls, frozen tits or nipples, the sky dumping, blowing or finishing its load, the sky cumming, Mother Nature's load, shrinkage";

// both kinds of units, the place's own first: "25°F (-4°C)". The UK measures wind in miles, too.
const FAHRENHEIT = new Set(["US", "PR", "GU", "VI", "AS", "MP"]);
export function units(cc) {
  const f = FAHRENHEIT.has(String(cc ?? "").toUpperCase()), miles = f || String(cc ?? "").toUpperCase() === "GB", r = (n) => Math.round(n) + 0;
  return {
    fahrenheit: f, miles,
    temp: (c) => { const a = `${r(c * 9 / 5 + 32)}°F`, b = `${r(c)}°C`; return f ? `${a} (${b})` : `${b} (${a})`; },
    speed: (kmh) => { const a = `${r(kmh / 1.609344)} mph`, b = `${r(kmh)} km/h`; return miles ? `${a} (${b})` : `${b} (${a})`; },
  };
}

function moodOf({ code, feelsF, mph }) {
  if (code >= 95) return "thunder";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if (feelsF <= -20) return "arctic";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "wet";
  if (code === 45 || code === 48) return "fog";
  if (mph >= 30) return "gale";
  if (feelsF <= 10) return "freezing";
  if (feelsF <= 40) return "cold";
  if (feelsF >= 95) return "hell";
  if (feelsF >= 85) return "hot";
  if (feelsF >= 60 && code <= 2) return "nice";
  return "meh";
}

export class Wtfw {
  constructor({ signature = null, styles = {}, file, fetchImpl = globalThis.fetch, rand = Math.random, now = () => Date.now(), cacheMs = 10 * 60_000, timeoutMs = 8000 } = {}) {
    Object.assign(this, { file, fetchImpl, rand, now, cacheMs, timeoutMs });
    // { nick, how, examples }: "sam style" and so on
    this.signature = signature?.nick ? signature : null;
    this.angles = { ...ANGLES };
    this.styles = { ...STYLES, ...Object.fromEntries(Object.entries(styles ?? {}).filter(([, v]) => v?.how).map(([k, v]) => [k, { names: [k, ...(v.names ?? [])], how: v.how }])) };
    if (this.signature) this.angles.signature = `${this.signature.nick} style: ${this.signature.how ?? "the way they'd tell it"}` +
      (this.signature.examples?.length ? ` (theirs, for the shape only, never reused: ${this.signature.examples.map((x) => `"${x}"`).join(", ")})` : "");
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.places ??= {}; // nick -> { name, lat, lon, cc }
    this.cache = new Map(); // "lat,lon,units" -> { at, data }
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  async #json(url) {
    const r = await this.fetchImpl(url, { signal: AbortSignal.timeout(this.timeoutMs), headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }
  // "Springfield, IL", "London UK", "Paris, France", "46580 in usa": the best match, or null
  async geocode(query) {
    let q = String(query).replace(/\s+/g, " ").trim();
    // a US ZIP code
    const zip = /^(\d{5})(?:-\d{4})?(?:\s+(?:in\s+)?(?:the\s+)?(?:us|usa|united states|america))?$/i.exec(q);
    if (zip) {
      const z = await this.#json(`https://api.zippopotam.us/us/${zip[1]}`).catch(() => null);
      const p = z?.places?.[0];
      return p ? { name: `${p["place name"]}, ${p.state}`, lat: Number(p.latitude), lon: Number(p.longitude), cc: "US" } : null;
    }
    // "London UK", "Springfield in Missouri": a known state or country on the end works without a comma
    if (!q.includes(",") && !Object.values(US).includes(low(q)) && !COUNTRY[low(q)]) { // (not "New Mexico": Mexico is no part of it)
      const w = q.split(" ");
      for (const n of [3, 2, 1]) {
        if (w.length <= n) continue;
        const tail = low(w.slice(-n).join(" ")).replace(/\./g, "");
        const head = w.slice(0, -n).join(" ").replace(/\s+(?:in|the|in the)$/i, "");
        if (head && (US[tail] || Object.values(US).includes(tail) || AU[tail] || Object.values(AU).includes(tail) || PROVINCES[tail] || Object.values(PROVINCES).includes(tail) || COUNTRY[tail])) { q = `${head}, ${tail}`; break; }
      }
    }
    const [city, ...rest] = q.split(",").map((x) => x.trim()).filter(Boolean);
    if (!city) return null;
    const qual = low(rest.join(" ").replace(/\./g, "")).replace(/^(?:in\s+)?(?:the\s+)?/, "");
    // a US state first ("Portland, OR"), then a Canadian province, then a country by code or name
    // ("Berlin, DE", "Tbilisi, Georgia"): many of the short codes are more than one of them
    const st = US[qual] ?? (Object.values(US).includes(qual) ? qual : null);
    const prov = PROVINCES[qual] ?? (Object.values(PROVINCES).includes(qual) ? qual : null);
    const au = AU[qual] ?? (Object.values(AU).includes(qual) ? qual : null);
    const tries = !qual ? [["", () => true]] : [
      ...(st ? [["us", (x) => low(x.admin1) === st]] : []),
      ...(prov ? [["ca", (x) => low(x.admin1).normalize("NFD").replace(/[\u0300-\u036f]/g, "") === prov]] : []),
      ...(au ? [["au", (x) => low(x.admin1) === au]] : []),
      ...(COUNTRY[qual] ? [[COUNTRY[qual], (x) => low(x.country_code) === COUNTRY[qual]]] : []),
      ...(qual.length === 2 && !COUNTRY[qual] ? [[qual, (x) => low(x.country_code) === qual]] : []),
      ...(qual.length > 2 && !COUNTRY[qual] ? [["", (x) => [x.admin1, x.admin2, x.country].some((v) => low(v).startsWith(qual))]] : []),
    ];
    let x = null;
    for (const [cc, fits] of tries) {
      const res = (await this.#json(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=10&language=en&format=json${cc ? `&countryCode=${cc.toUpperCase()}` : ""}`)).results ?? [];
      x = res.find(fits) ?? null;
      if (x) break;
    }
    if (!x) return null;
    const where = x.country_code === "US" ? x.admin1 : x.country;
    return { name: where && (where !== x.name || x.country_code === "US") ? `${x.name}, ${where}` : x.name, lat: x.latitude, lon: x.longitude, cc: x.country_code, ...(x.timezone ? { tz: x.timezone } : {}) };
  }
  async forecast(place) {
    const us = place.cc === "US";
    const key = `${place.lat},${place.lon},${us}`;
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < this.cacheMs) return hit.data;
    const units = us ? "&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch" : "&wind_speed_unit=kmh";
    const data = await this.#json(`https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
      "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m" +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max${units}&timezone=auto&forecast_days=2`);
    this.cache.set(key, { at: this.now(), data });
    return data;
  }
  // the report: { ok, facts, headline, emoji, quip, place } or { ok: false, message }
  // featureOn(f): whether an add-on's quip tagged { text, feature } may be used here
  async report({ nick, query = "", remember = true, explicit = false, featureOn = () => true } = {}) {
    const k = low(nick);
    let place = null;
    const q = String(query ?? "").replace(/[\u0000-\u001f]/g, "").trim().replace(/^set\s+/i, "").slice(0, 80);
    try {
      if (q) {
        place = await this.geocode(q);
        if (!place) return { ok: false, message: `${nick}: I can't find a ${explicit ? "fucking " : ""}place called "${q}". Try a city, and its state or country.` };
        if (remember) { this.state.places[k] = { ...place, nick }; this.save(); }
      } else {
        place = this.state.places[k];
        if (!place) return { ok: false, needsPlace: true, message: `${nick}: wtfw where? Say it with a place (a city, and its state or country), and I'll remember it for you.` };
      }
      const d = await this.forecast(place);
      const c = d.current ?? {}, day = d.daily ?? {};
      // (fetched in the place's own units, so that number is the service's own; the other is worked out)
      const us = place.cc === "US", u = units(place.cc);
      const temp = (n) => u.temp(us ? (Number(n) - 32) * 5 / 9 : Number(n));
      const r = (n) => Math.round(Number(n));
      const toF = (n) => (us ? Number(n) : Number(n) * 9 / 5 + 32);
      const mood = moodOf({ code: Number(c.weather_code), feelsF: toF(c.apparent_temperature), mph: us ? Number(c.wind_speed_10m) : Number(c.wind_speed_10m) / 1.609 });
      const m = MOODS[mood];
      const pp = (i) => (Number(day.precipitation_probability_max?.[i]) >= 10 ? `, ${r(day.precipitation_probability_max[i])}% chance of ${toF(day.temperature_2m_min?.[i]) >= 41 ? "rain" : "rain or snow"}` : "");
      const wind = r(c.wind_speed_10m) ? `wind ${u.speed(Number(c.wind_speed_10m) * (us ? 1.609344 : 1))} from the ${fromDir(c.wind_direction_10m)}` : "no wind";
      const feels = Math.abs(r(c.apparent_temperature) - r(c.temperature_2m)) >= 3 ? `, feels like ${temp(c.apparent_temperature)}` : "";
      const facts = `${place.name}: ${temp(c.temperature_2m)}${feels}, ${SKY(Number(c.weather_code))}, ${wind}. ` +
        `Today high ${temp(day.temperature_2m_max?.[0])}, low ${temp(day.temperature_2m_min?.[0])}${pp(0)}. ` +
        `Tomorrow ${SKY(Number(day.weather_code?.[1]))}, high ${temp(day.temperature_2m_max?.[1])}, low ${temp(day.temperature_2m_min?.[1])}${pp(1)}.`;
      const lines = explicit ? RUDE[mood] : m;
      const quips = lines.quips.map((q) => (typeof q === "string" ? q : typeof q?.text === "string" && (!q.feature || featureOn(q.feature)) ? q.text : null)).filter(Boolean);
      return { ok: true, explicit, place: place.name, mood, emoji: m.emoji, headline: pick(lines.heads, this.rand), quip: quips.length ? pick(quips, this.rand) : "", facts };
    } catch (e) {
      return { ok: false, error: String(e?.message ?? e), message: `${nick}: the weather service is down. Go look out a ${explicit ? "fucking" : "damn"} window.` };
    }
  }
  // What she said around the facts last time (headline and her own line), for the next prompt to avoid.
  noteSaid(text, facts) {
    const own = String(text ?? "").replace(String(facts ?? ""), " … ").replace(/\s+/g, " ").trim().slice(0, 220);
    if (!own || own === "…") return;
    this.state.recent = [...(this.state.recent ?? []), own].slice(-8);
    this.save();
  }
  recent(n = 5) { return (this.state.recent ?? []).slice(-n); }
  // a take not used in the last few reports (a signature style about one time in six)
  angle(want) {
    const used = this.state.angles ?? [];
    let key = want && this.angles[want] ? want : null;
    if (!key) {
      const fresh = Object.keys(this.angles).filter((k) => k !== "signature" && !used.slice(-4).includes(k));
      key = this.signature && this.rand() < 1 / 6 && !used.slice(-2).includes("signature") ? "signature" : pick(fresh, this.rand);
    }
    this.state.angles = [...used, key].slice(-8);
    this.save();
    return { key, text: this.angles[key] };
  }
  // "wtffw fargo sam style", "wtffw sam": the place without the style words, and whether they asked
  styleAsked(arg) {
    const a = String(arg ?? "");
    // a named style ("fargo drunk", "drunk style", "like a pirate", "as igor")
    for (const [key, st] of Object.entries(this.styles)) {
      const names = st.names.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")).join("|");
      const m = new RegExp(String.raw`(?:^|\s+)(?:(?:in|like|as)\s+)?(?:an?\s+|the\s+)?(?:${names})(?:[\s-]+(?:style|way|voice|mode|version))?$`, "i").exec(a);
      if (m) return { place: a.slice(0, m.index).trim(), asked: false, style: key };
    }
    if (!this.signature) return { place: a, asked: false };
    const n = this.signature.nick.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = new RegExp(String.raw`(?:^|\s+)(?:(?:in\s+)?(?:the\s+)?(?:${n}(?:'s)?[\s-]*(?:style|way|voice)|style of ${n})|like ${n}|${n})$`, "i").exec(a);
    return m ? { place: a.slice(0, m.index).trim(), asked: true } : { place: a, asked: false };
  }
  // the prompt lines about variety: the take, and what not to repeat
  variety(want, { mood, explicit = false } = {}) {
    if (want === "signature" && this.signature?.comparison) return this.#comparison(mood, explicit);
    const st = this.styles[want];
    if (st) return { angle: want, text: `This time, tell it ${st.how}.${this.recent().length ? ` Don't reuse the openers or jokes of your last few reports: ${this.recent().map((x) => `"${x}"`).join("; ")}.` : ""}` };
    const a = this.angle(want);
    if (a.key === "signature" && this.signature?.comparison) return this.#comparison(mood, explicit, true);
    const past = this.recent();
    return { angle: a.key, text: `This time, the take is ${a.text}. Don't lean on the worn-out ones (${WORN}).` +
      (past.length ? ` Your last few reports said: ${past.map((x) => `"${x}"`).join("; ")}. Don't reuse their openers, jokes or images.` : "") };
  }
  // one short, blunt comparison and nothing else: exact, because "a big comparison" alone comes back
  // as a rambling simile. `only` tells the caller to leave out the general advice, which fights it.
  #comparison(mood, explicit, noted = false) {
    if (!noted) this.angle("signature");
    const word = pick(COMPARE[mood] ?? ["COLDER"], this.rand), past = this.recent(), sg = this.signature;
    return { angle: "signature", only: true, text: `The headline is one sentence in exactly this shape: "IT'S ${word} THAN ...", finished in 3 to 9 words, then stop: no "and", "because" or second half. ` +
      `${sg.how ? `${sg.how}. ` : ""}${explicit ? "Make it filthy or rude, a real barroom one-liner that makes people groan" : "Make it cheeky, but keep it clean enough for a mild swear at most"}: ` +
      `one plain, real thing everyone knows is ${word.toLowerCase()} or can picture at once, not a surreal scene. Adults only: never anything about kids or teenagers. ` +
      (sg.examples?.length ? `The shape (never reuse these): ${sg.examples.map((x) => `"${x}"`).join(", ")}. ` : "") +
      `Your own line at the end is under 12 words, in the same blunt voice. Don't name ${sg.nick} or mention a style or edition.` +
      (past.length ? ` Not these again: ${past.map((x) => `"${x}"`).join("; ")}.` : "") };
  }
  // the plain version (no bot voice): headline, facts, quip
  static plain(r) { return `${r.emoji} ${r.headline} ${r.facts} ${r.quip}`; }
  // someone's saved place (for "wtffw for sam")
  // set (or, with null, clear) someone's saved place: { name, lat, lon, cc, tz? }
  setPlace(nick, place) {
    const k = low(String(nick ?? "").replace(/^@/, ""));
    if (!k) return false;
    if (place) this.state.places[k] = { name: place.name, lat: place.lat, lon: place.lon, cc: place.cc, ...(place.tz ? { tz: place.tz } : {}), nick };
    else delete this.state.places[k];
    this.save();
    return true;
  }
  placeOf(nick) { return this.state.places[low(String(nick ?? "").replace(/^@/, ""))] ?? null; }
  styleNames() { return Object.values(this.styles).map((s) => s.names[0]); }
  forget(nick) {
    if (!this.state.places[low(nick)]) return "";
    delete this.state.places[low(nick)];
    this.save();
    return "weather place";
  }
}
