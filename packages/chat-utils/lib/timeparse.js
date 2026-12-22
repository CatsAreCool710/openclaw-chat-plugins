// Natural time parsing and time zones ("in 20 minutes", "tomorrow at 9am", "eastern", "UTC+2").
// fixed arguments. The reminder runs as a tool-less agent turn (so reminder text can't make it do
// anything) and is announced to IRC. Limits keep the channel from being spammed.


const low = (s) => String(s ?? "").toLowerCase();
const nickOk = (s) => /^[A-Za-z_\[\]\\`^{}|][\w\-\[\]\\`^{}|]{0,31}$/.test(String(s ?? ""));
const oneLine = (s, max) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

// Offset (minutes) of an IANA zone at a given instant, e.g. -540 for AKST.
function tzOffsetMin(t, timeZone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(t)).map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return Math.round((asUtc - Math.floor(t / 1000) * 1000) / 60_000);
}
// UTC ms for a wall-clock time in a zone.
function zonedToUtc(y, mo, d, h, mi, timeZone) {
  let guess = Date.UTC(y, mo, d, h, mi);
  for (let i = 0; i < 2; i++) guess = Date.UTC(y, mo, d, h, mi) - tzOffsetMin(guess, timeZone) * 60_000;
  return guess;
}
function wallParts(t, timeZone) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" })
      .formatToParts(new Date(t)).map((x) => [x.type, x.value]),
  );
  return { y: +p.year, mo: +p.month - 1, d: +p.day, h: +p.hour % 24, mi: +p.minute, wd: p.weekday };
}

// Returns UTC ms or null. Understands "20m", "1h30m", "in 2 hours", "90 minutes", "6pm",
// "at 18:30", "tomorrow at 9am", "tomorrow 9:15am", and ISO timestamps.
// exact: a clock time is just that ("9:00" is the morning, for converting between zones)
export function parseWhen(when, now, timeZone = "UTC", { exact = false } = {}) {
  const s = low(when).trim().replace(/^in\s+/, "").replace(/\s+from now$/, "");
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}t\d{2}:\d{2}/.test(s)) {
    // no zone written on it: it's in the asker's
    const m = /^(\d{4})-(\d{2})-(\d{2})t(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(s);
    if (m) return zonedToUtc(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], timeZone);
    const t = Date.parse(when);
    return Number.isFinite(t) ? t : null;
  }
  const units = { s: 1e3, sec: 1e3, secs: 1e3, second: 1e3, seconds: 1e3, m: 6e4, min: 6e4, mins: 6e4, minute: 6e4, minutes: 6e4,
    h: 36e5, hr: 36e5, hrs: 36e5, hour: 36e5, hours: 36e5, d: 864e5, day: 864e5, days: 864e5 };
  const sr = s.replace(/\band\b|,/g, " ").replace(/\s+/g, " ").trim();
  const rel = [...sr.matchAll(/(?:^|\s|(?<=[a-z]))(\d+(?:\.\d+)?|half an?|an?)\s*([a-z]+)/g)];
  if (rel.length && rel.every((m) => units[m[2]]) &&
      rel.map((m) => m[0]).join("").replace(/\s/g, "") === sr.replace(/\s/g, "")) {
    let total = 0;
    for (const m of rel) total += (m[1].startsWith("half") ? 0.5 : /^an?$/.test(m[1]) ? 1 : Number(m[1])) * units[m[2]];
    return total > 0 ? now + total : null;
  }
  const clock = s.match(/^(?:(today|tomorrow|tonight)\s*)?(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?:\s+(today|tomorrow|tonight))?$/);
  if (clock) {
    let h = Number(clock[2]);
    const mi = Number(clock[3] ?? 0);
    const ap = clock[4]?.[0];
    const day = clock[1] ?? clock[5];
    if (mi > 59 || h > 23 || (ap && (h < 1 || h > 12))) return null;
    if (ap === "p" && h < 12) h += 12;
    if (ap === "a" && h === 12) h = 0;
    if (!ap && day === "tonight" && h < 12) h += 12;
    const w = wallParts(now, timeZone);
    let t = zonedToUtc(w.y, w.mo, w.d + (day === "tomorrow" ? 1 : 0), h, mi, timeZone);
    if (!exact && !/^(?:at\s+)?0/.test(s) && !ap && !day && t <= now && h < 12 && zonedToUtc(w.y, w.mo, w.d, h + 12, mi, timeZone) > now)
      t = zonedToUtc(w.y, w.mo, w.d, h + 12, mi, timeZone); // "at 6" in the afternoon means 6pm
    else if (t <= now && day !== "tomorrow") t = zonedToUtc(w.y, w.mo, w.d + 1, h, mi, timeZone);
    return t;
  }
  return null;
}

const ZONE_ALIASES = {
  alaska: "America/Anchorage", akst: "America/Anchorage", akdt: "America/Anchorage",
  hawaii: "Pacific/Honolulu", hst: "Pacific/Honolulu",
  pacific: "America/Los_Angeles", pst: "America/Los_Angeles", pdt: "America/Los_Angeles", pt: "America/Los_Angeles",
  mountain: "America/Denver", mst: "America/Denver", mdt: "America/Denver", arizona: "America/Phoenix",
  central: "America/Chicago", cst: "America/Chicago", cdt: "America/Chicago", ct: "America/Chicago",
  eastern: "America/New_York", est: "America/New_York", edt: "America/New_York", et: "America/New_York",
  atlantic: "America/Halifax", newfoundland: "America/St_Johns",
  uk: "Europe/London", britain: "Europe/London", london: "Europe/London", gmt: "UTC", bst: "Europe/London",
  ireland: "Europe/Dublin", cet: "Europe/Berlin", cest: "Europe/Berlin", germany: "Europe/Berlin", france: "Europe/Paris",
  netherlands: "Europe/Amsterdam", spain: "Europe/Madrid", italy: "Europe/Rome", sweden: "Europe/Stockholm",
  finland: "Europe/Helsinki", eet: "Europe/Helsinki", india: "Asia/Kolkata", ist: "Asia/Kolkata",
  japan: "Asia/Tokyo", jst: "Asia/Tokyo", china: "Asia/Shanghai", singapore: "Asia/Singapore",
  sydney: "Australia/Sydney", melbourne: "Australia/Melbourne", aest: "Australia/Sydney", perth: "Australia/Perth",
  "new zealand": "Pacific/Auckland", nz: "Pacific/Auckland", nzst: "Pacific/Auckland", brazil: "America/Sao_Paulo",
  utc: "UTC", z: "UTC",
};
// Accepts an IANA zone ("Europe/Berlin"), a common name ("eastern", "uk") or "UTC+2"-style offsets.
export function resolveZone(z) {
  if (!z) return null;
  const s = String(z).trim();
  const alias = ZONE_ALIASES[s.toLowerCase()];
  if (alias) return alias;
  const off = s.match(/^(?:utc|gmt)\s*([+-])\s*(\d{1,2})$/i);
  if (off) {
    const h = Number(off[2]);
    if (h > 14) return null;
    // Etc/GMT signs are inverted: UTC+2 is Etc/GMT-2
    return h === 0 ? "UTC" : `Etc/GMT${off[1] === "+" ? "-" : "+"}${h}`;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: s });
    return s;
  } catch {
    return null;
  }
}

// Next occurrence of a repeating reminder, keeping the same wall-clock time in its zone.
export function nextRepeat(at, repeat, timeZone = "UTC", after = at) {
  const w = wallParts(at, timeZone);
  let k = 0, t = at;
  do {
    k += repeat === "weekly" ? 7 : 1;
    t = zonedToUtc(w.y, w.mo, w.d + k, w.h, w.mi, timeZone);
    if (repeat === "weekdays") {
      const wd = wallParts(t, timeZone).wd;
      if (wd === "Sat" || wd === "Sun") continue;
    }
  } while (t <= after || (repeat === "weekdays" && ["Sat", "Sun"].includes(wallParts(t, timeZone).wd)));
  return t;
}

export function describe(t, now, timeZone = "UTC") {
  const w = wallParts(t, timeZone), n = wallParts(now, timeZone);
  const hh = w.h % 12 || 12, ap = w.h < 12 ? "am" : "pm";
  const time = `${hh}:${String(w.mi).padStart(2, "0")}${ap}`;
  const sameDay = w.y === n.y && w.mo === n.mo && w.d === n.d;
  const tomorrow = new Date(Date.UTC(n.y, n.mo, n.d + 1));
  const isTomorrow = w.y === tomorrow.getUTCFullYear() && w.mo === tomorrow.getUTCMonth() && w.d === tomorrow.getUTCDate();
  const mins = Math.round((t - now) / 60_000);
  const rel = mins < 90 ? `in ${mins} minute${mins === 1 ? "" : "s"}` : null;
  return rel ? `${rel} (${time})` : `${sameDay ? "today" : isTomorrow ? "tomorrow" : w.wd} at ${time}`;
}
