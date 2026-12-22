// Exact maths, unit conversion, world time and countdowns for a chat bot. No eval: a small
// shunting-yard parser over numbers, + - * / % ^, parentheses and a few named functions.
import { resolveZone, parseWhen } from "./timeparse.js";

const FUNCS = {
  sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil,
  ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp,
  sin: (x) => Math.sin((x * Math.PI) / 180), cos: (x) => Math.cos((x * Math.PI) / 180), tan: (x) => Math.tan((x * Math.PI) / 180),
};
const CONSTS = { pi: Math.PI, e: Math.E };
const PREC = { "+": 1, "-": 1, "*": 2, "/": 2, "%": 2, "^": 3, "u-": 2.5 };

function fmt(n) {
  if (!Number.isFinite(n)) return String(n);
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return n.toLocaleString("en-US");
  const r = Number(n.toPrecision(15));
  return Math.abs(r) >= 1e15 || (Math.abs(r) < 1e-6 && r !== 0) ? r.toExponential(6) : r.toLocaleString("en-US", { maximumFractionDigits: 8 });
}

export function calculate(expr) {
  let s = String(expr ?? "").toLowerCase().trim();
  if (!s || s.length > 200) return { ok: false, text: "Give me a maths expression (up to 200 characters)." };
  s = s.replace(/×|x(?=\s*[\d(])/g, "*").replace(/÷/g, "/").replace(/\*\*/g, "^").replace(/,(?=\d{3}\b)/g, "");
  // "15% of 80" -> (15/100)*80
  s = s.replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*/g, "($1/100)*");
  const tokens = s.match(/(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?|log(?:2|10)(?=\s*\()|[a-z]+|[-+*/%^()]/g);
  if (!tokens || tokens.join("") !== s.replace(/\s+/g, "")) return { ok: false, text: "I can only do numbers, + - * / % ^, brackets and sqrt, abs, round, floor, ceil, ln, log, sin, cos, tan, pi, e." };
  const out = [], ops = [];
  let prev = null;
  for (const t of tokens) {
    if (prev in FUNCS && t !== "(") return { ok: false, text: `Put brackets after ${prev}, like ${prev}(16).` };
    if (/^[\d.]/.test(t)) out.push(Number(t));
    else if (t in CONSTS) out.push(CONSTS[t]);
    else if (t in FUNCS) ops.push(t);
    else if (t === "(") ops.push(t);
    else if (t === ")") {
      while (ops.length && ops.at(-1) !== "(") out.push(ops.pop());
      if (!ops.length) return { ok: false, text: "Unbalanced brackets." };
      ops.pop();
      if (ops.length && ops.at(-1) in FUNCS) out.push(ops.pop());
    } else if (t in PREC) {
      const op = t === "-" && (prev === null || (prev in PREC) || prev === "(") ? "u-" : t;
      if (op === "+" && (prev === null || prev in PREC || prev === "(")) { prev = t; continue; }
      while (op !== "u-" && ops.length && ops.at(-1) in PREC && (PREC[ops.at(-1)] > PREC[op] || (PREC[ops.at(-1)] === PREC[op] && op !== "^" && op !== "u-")))
        out.push(ops.pop());
      ops.push(op);
    } else return { ok: false, text: `I don't know "${t}".` };
    prev = t;
  }
  while (ops.length) {
    const o = ops.pop();
    if (o === "(") return { ok: false, text: "Unbalanced brackets." };
    out.push(o);
  }
  const st = [];
  for (const t of out) {
    if (typeof t === "number") st.push(t);
    else if (t === "u-") { if (!st.length) return { ok: false, text: "That doesn't add up." }; st.push(-st.pop()); }
    else if (t in FUNCS) { if (!st.length) return { ok: false, text: `${t} needs a number.` }; st.push(FUNCS[t](st.pop())); }
    else {
      const b = st.pop(), a = st.pop();
      if (a === undefined || b === undefined) return { ok: false, text: "That doesn't add up." };
      st.push(t === "+" ? a + b : t === "-" ? a - b : t === "*" ? a * b : t === "/" ? a / b : t === "%" ? a % b : a ** b);
    }
  }
  if (st.length !== 1 || !Number.isFinite(st[0])) return { ok: false, text: st.length === 1 ? "That's not a finite number (dividing by zero?)." : "That doesn't add up." };
  return { ok: true, value: st[0], text: `${String(expr).trim()} = ${fmt(st[0])}` };
}

// ---------------- units ----------------
const U = {};
const def = (dim, factor, ...names) => { for (const n of names) U[n] = { dim, factor }; };
def("length", 1, "m", "meter", "meters", "metre", "metres");
def("length", 1000, "km", "kilometer", "kilometers", "kilometre", "kilometres");
def("length", 0.01, "cm", "centimeter", "centimeters");
def("length", 0.001, "mm", "millimeter", "millimeters");
def("length", 1609.344, "mi", "mile", "miles");
def("length", 0.9144, "yd", "yard", "yards");
def("length", 0.3048, "ft", "foot", "feet");
def("length", 0.0254, "in", "inch", "inches");
def("length", 1852, "nmi", "nautical mile", "nautical miles");
def("mass", 1, "kg", "kilogram", "kilograms", "kilo", "kilos");
def("mass", 0.001, "g", "gram", "grams");
def("mass", 1e-6, "mg", "milligram", "milligrams");
def("mass", 0.45359237, "lb", "lbs", "pound", "pounds");
def("mass", 0.028349523125, "oz", "ounce", "ounces");
def("mass", 6.35029318, "st", "stone", "stones");
def("mass", 907.18474, "ton", "tons", "short ton");
def("mass", 1000, "tonne", "tonnes", "metric ton");
def("volume", 1, "l", "liter", "liters", "litre", "litres");
def("volume", 0.001, "ml", "milliliter", "milliliters", "millilitre", "millilitres");
def("volume", 3.785411784, "gal", "gallon", "gallons");
def("volume", 0.946352946, "qt", "quart", "quarts");
def("volume", 0.473176473, "pt", "pint", "pints");
def("volume", 0.2365882365, "cup", "cups");
def("volume", 0.0295735295625, "floz", "fl oz", "fluid ounce", "fluid ounces");
def("volume", 0.01478676478125, "tbsp", "tablespoon", "tablespoons");
def("volume", 0.00492892159375, "tsp", "teaspoon", "teaspoons");
def("speed", 1, "m/s", "mps");
def("speed", 1 / 3.6, "km/h", "kph", "kmh");
def("speed", 0.44704, "mph");
def("speed", 0.514444, "knot", "knots", "kn");
def("data", 1, "b", "byte", "bytes");
def("data", 1e3, "kb", "kilobyte", "kilobytes");
def("data", 1e6, "mb", "megabyte", "megabytes");
def("data", 1e9, "gb", "gigabyte", "gigabytes");
def("data", 1e12, "tb", "terabyte", "terabytes");
def("data", 1024, "kib");
def("data", 1024 ** 2, "mib");
def("data", 1024 ** 3, "gib");
def("data", 1024 ** 4, "tib");
def("time", 1, "s", "sec", "secs", "second", "seconds");
def("time", 60, "min", "mins", "minute", "minutes");
def("time", 3600, "h", "hr", "hrs", "hour", "hours");
def("time", 86400, "day", "days");
def("time", 604800, "week", "weeks");
def("time", 31557600, "year", "years");
def("area", 1, "m2", "sq m", "square meter", "square meters");
def("area", 1e6, "km2", "sq km", "square kilometer", "square kilometers");
def("area", 0.09290304, "ft2", "sq ft", "square foot", "square feet");
def("area", 4046.8564224, "acre", "acres");
def("area", 10000, "ha", "hectare", "hectares");
const TEMPS = { c: "c", celsius: "c", "°c": "c", f: "f", fahrenheit: "f", "°f": "f", k: "k", kelvin: "k" };

export function convertUnits(value, from, to) {
  const v = Number(value);
  const f = String(from ?? "").toLowerCase().trim(), t = String(to ?? "").toLowerCase().trim();
  if (!Number.isFinite(v)) return { ok: false, text: "Give me a number to convert." };
  if (TEMPS[f] && TEMPS[t]) {
    const toK = { c: (x) => x + 273.15, f: (x) => (x - 32) * 5 / 9 + 273.15, k: (x) => x }[TEMPS[f]](v);
    const r = { c: toK - 273.15, f: (toK - 273.15) * 9 / 5 + 32, k: toK }[TEMPS[t]];
    return { ok: true, value: r, text: `${fmt(v)} ${from} = ${fmt(Number(r.toFixed(2)))} ${to}` };
  }
  const a = U[f], b = U[t];
  if (!a || !b) return { ok: false, text: `I don't know the unit "${!a ? from : to}".` };
  if (a.dim !== b.dim) return { ok: false, text: `Can't turn ${a.dim} into ${b.dim}.` };
  const r = (v * a.factor) / b.factor;
  return { ok: true, value: r, text: `${fmt(v)} ${from} = ${fmt(r)} ${to}` };
}

// ---------------- time ----------------
export function timeIn(zone, now = Date.now()) {
  const tz = resolveZone(zone);
  if (!tz) return { ok: false, text: `I don't know the time zone or place "${zone}". Try a region like "eastern", "uk" or "Europe/Berlin".` };
  const d = new Date(now);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(d);
  return { ok: true, tz, text: `It's ${time} in ${tz.replace(/^Etc\//, "").replace(/_/g, " ")}.` };
}

// "6pm eastern" -> that moment in another zone
export function convertTime(when, fromZone, toZone, now = Date.now()) {
  const a = resolveZone(fromZone), b = resolveZone(toZone);
  if (!a || !b) return { ok: false, text: `I don't know the time zone "${!a ? fromZone : toZone}".` };
  const t = parseWhen(when, now, a, { exact: true });
  if (!t) return { ok: false, text: `I didn't get the time "${when}".` };
  const f = (tz) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(t));
  return { ok: true, text: `${f(a)} is ${f(b)}.` };
}

const NAMED = { christmas: [12, 25], xmas: [12, 25], "christmas eve": [12, 24], "new year": [1, 1], "new year's eve": [12, 31], "new years eve": [12, 31], "new year eve": [12, 31], "new years": [1, 1], "new year's": [1, 1],
  halloween: [10, 31], valentines: [2, 14], "valentine's": [2, 14], "valentines day": [2, 14], "st patricks": [3, 17], "independence day": [7, 4] };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function countdown(target, zone = "UTC", now = Date.now()) {
  const tz = resolveZone(zone) || "UTC";
  const s = String(target ?? "").toLowerCase().trim().replace(/[?!.]+$/, "").replace(/^(the\s+)?(next\s+)?/, "");
  let mo, d, y;
  const named = NAMED[s] || NAMED[s.replace(/\s+day$/, "")];
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const md = s.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/) || s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3})[a-z]*(?:\s+(\d{4}))?$/);
  if (named) [mo, d] = named;
  else if (iso) [y, mo, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (md) {
    const [m1, m2] = /^\d/.test(md[1]) ? [md[2], md[1]] : [md[1], md[2]];
    mo = MONTHS.indexOf(m1) + 1; d = Number(m2); y = md[3] ? Number(md[3]) : undefined;
  }
  if (!mo || mo < 1 || !d || d > 31) return { ok: false, text: `I didn't get the date "${target}". Try "December 25", "2027-03-01" or "Christmas".` };
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now)).split("-").map(Number);
  const todayUtc = Date.UTC(local[0], local[1] - 1, local[2]);
  // (February 30 isn't a date; February 29 is, in a leap year)
  if (new Date(Date.UTC(y ?? 2028, mo - 1, d)).getUTCDate() !== d) return { ok: false, text: `There's no ${target}.` };
  let year = y ?? local[0];
  let t = Date.UTC(year, mo - 1, d);
  while (!y && (t < todayUtc || new Date(t).getUTCDate() !== d)) t = Date.UTC(++year, mo - 1, d);
  const days = Math.round((t - todayUtc) / 86_400_000);
  const label = new Date(t).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
  if (days < 0) return { ok: true, days, text: `${label} was ${-days} day${days === -1 ? "" : "s"} ago.` };
  return { ok: true, days, text: days === 0 ? `${label} is today!` : `${days} day${days === 1 ? "" : "s"} until ${label} (${Math.floor(days / 7)} weeks and ${days % 7} days).` };
}

// Moon phase by the synodic month from a known new moon (2000-01-06 18:14 UTC). Accurate to
// within about a day, which is what chat needs.
export function moonPhase(when = Date.now()) {
  const t = typeof when === "number" ? when : Date.parse(when);
  if (!Number.isFinite(t)) return { ok: false, text: "I didn't get that date." };
  const synodic = 29.530588853;
  const age = ((((t - Date.UTC(2000, 0, 6, 18, 14)) / 86_400_000) % synodic) + synodic) % synodic;
  const illum = Math.round(((1 - Math.cos((2 * Math.PI * age) / synodic)) / 2) * 100);
  const names = [
    [1.84566, "new moon"], [5.53699, "waxing crescent"], [9.22831, "first quarter"], [12.91963, "waxing gibbous"],
    [16.61096, "full moon"], [20.30228, "waning gibbous"], [23.99361, "last quarter"], [27.68493, "waning crescent"], [99, "new moon"],
  ];
  const name = names.find(([lim]) => age < lim)[1];
  const toFull = ((14.765 - age) + synodic) % synodic;
  const toNew = synodic - age;
  return {
    ok: true, age, illumination: illum,
    text: `The moon is ${/^(new|full|first|last)/.test(name) ? "at" : "a"} ${name}, about ${illum}% lit (${age.toFixed(1)} days old). Next full moon in about ${Math.round(toFull)} day${Math.round(toFull) === 1 ? "" : "s"}, next new moon in about ${Math.round(toNew)}.`,
  };
}
