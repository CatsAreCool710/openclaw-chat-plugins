// Every game's stats in one shape, so anything can show them: the stats site, the player_stats
// tool, a spreadsheet. Each game lists its numbers with a label; each player has a value for each.
// buildStats() reads the games' own save files (never writes them) and returns:
//   { version, generated, games: [{ key, title, fields: [{ key, label, lowerIsBetter? }], rank, players: [{ nick, values }] }],
//     records: [{ fish, nick, lbs, at }], pets: [{ chan, nick }], stories: [...shared stories only], help }
// Private stories are left out entirely: they belong to private messages, not to the channel or the site.
import fs from "node:fs";
import path from "node:path";
import { SPECIES } from "./fishing.js";
import { levelsFrom } from "./levels.js";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

// Add-ons (see lib/addons.js) push their own games onto GAMES, and functions onto EXTRAS:
// f(data, out) reads its save files with data("file.json") and adds to the export (out.pets, ...).
export const EXTRAS = [];
export const GAMES = [
  { key: "trivia", title: "Trivia", file: "trivia.json", rows: (d) => d.players, rank: "points",
    fields: [["points", "Points"], ["answered", "Answered right"], ["bestStreak", "Best streak"]] },
  { key: "words", title: "Word games", file: "wordgames.json", rows: (d) => d.wins, rank: "wins",
    fields: [["wins", "Wins"]] },
  { key: "snowball", title: "Snowballs", file: "outdoor.json", rows: (d) => d.snow, rank: "hits",
    fields: [["hits", "Hits"], ["thrown", "Thrown"], ["crits", "Critical hits"], ["taken", "Times hit"], ["returns", "Thrown back"], ["yellow", "Yellow snowballs landed"],
      ["yellowed", "Hit with yellow snow"], ["things", "Other things thrown"], ["thingHits", "Other things that hit"]] },
  { key: "ducks", title: "Ducks", file: "outdoor.json", rows: (d) => d.ducks?.players, rank: "shot",
    fields: [["shot", "Shot"], ["friends", "Befriended"], ["misses", "Misses"], ["best", "Fastest, in seconds", { lowerIsBetter: true, optional: true }]] },
  { key: "fish", title: "Fishing", file: "outdoor.json", rows: (d) => d.fish?.players, rank: "total",
    fields: [["total", "Pounds kept"], ["fish", "Fish"], ["casts", "Casts"], ["bites", "Bites"], ["hooked", "Hooked"], ["missed", "Bites missed"],
      ["early", "Yanked too soon"], ["teased", "Nibbles that thought better of it"], ["junk", "Junk"], ["biggest", "Biggest", { get: (p) => (p.best ? `${p.best.lbs} lb ${p.best.name}` : ""), text: true }],
      ["species", "Species", { get: (p) => SPECIES.filter((n) => p.species?.[n]).length }], ["legends", "Legends landed"], ["oddballs", "Oddballs (catfish, cuddlefish and co.)"], ["released", "Released"], ["saves", "Saved from thieves"],
      ["stolen", "Lost to thieves"], ["lost", "Got away"], ["tugWins", "Tugs of war won"], ["given", "Fish given"], ["gullsShot", "Seagulls shot"], ["gullMisses", "Shotgun misses"],
      ["gullTheft", "Bait lost to a grudging gull"], ["junkGiven", "Junk given away"], ["tales", "Fish tales told"],
      ["coins", "Coins fished up"], ["coinCredits", "Credits fished up"], ["goldCoins", "Gold coins and doubloons"],
      ["cooked", "Catches cooked"], ["meals", "Dishes eaten"], ["rawEaten", "Fish eaten raw"], ["junkEaten", "Junk eaten"], ["burnt", "Burnt to charcoal"],
      ["thrown", "Things thrown"], ["hits", "Throws that hit someone"], ["hitBy", "Hit by a throw"], ["bossGulls", "Boss Gulls beaten"], ["gullsGrabbed", "Seagulls grabbed bare-handed"]] },
  { key: "bomb", title: "The bomb", file: "parlor.json", rows: (d) => d.bomb, rank: "defused",
    fields: [["defused", "Defused"], ["boom", "Blown up"], ["sent", "Handed out"]] },
  { key: "roulette", title: "Russian roulette", file: "parlor.json", rows: (d) => d.roulette, rank: "best",
    fields: [["best", "Best run"], ["streak", "Current run"], ["pulls", "Pulls"], ["deaths", "Deaths"], ["misfires", "Saved by misfires"]] },
  { key: "20q", title: "20 Questions", file: "parlor.json", rows: (d) => d.twentyq, rank: "wins",
    fields: [["wins", "Wins"]] },
  { key: "quickdraw", title: "Quick-draw duels", file: "duels.json", rows: (d) => d.quickdraw, rank: "wins",
    fields: [["wins", "Won"], ["losses", "Lost"], ["early", "Drew too early"], ["fastest", "Fastest draw, in seconds", { get: (p) => (p.fastest == null ? null : Math.round(p.fastest / 10) / 100), lowerIsBetter: true, optional: true }]] },
  { key: "bombduel", title: "Bomb duels", file: "duels.json", rows: (d) => d.bombduel, rank: "wins",
    fields: [["wins", "Won"], ["losses", "Lost"], ["wires", "Wires cut"]] },
  { key: "rps", title: "Rock paper scissors", file: "rps.json", rows: (d) => d.players, rank: "wins",
    fields: [["wins", "Won"], ["losses", "Lost"], ["ties", "Tied"], ["best", "Best run"]] },
  // only people who've played (a kick alone doesn't put anyone on the board)
  { key: "slots", title: "Slots", file: "slots.json", rows: (d) => Object.fromEntries(Object.entries(d.players ?? {}).filter(([, p]) => p?.spins || p?.bj?.hands)), rank: "credits",
    fields: [["credits", "Credits (shared with blackjack)"], ["bonusTotal", "Credits from fishing, bingo, achievements and the swear jar"], ["spins", "Spins"], ["wins", "Winning spins"], ["biggest", "Biggest win"], ["jackpots", "Jackpots"], ["booms", "Machines blown up"], ["peak", "Most credits ever"], ["tricks", "Machine tricks"], ["kickWins", "Kicks that paid"], ["rigWins", "Rigged and got away with it"], ["rigCaught", "Caught rigging it"]] },
  // blackjack's numbers live on the same player records as the slots credits
  { key: "blackjack", title: "Blackjack", file: "slots.json", rank: "wins",
    rows: (d) => Object.fromEntries(Object.entries(d.players ?? {}).filter(([, p]) => p.bj?.hands).map(([k, p]) => [k, { nick: p.nick, ...p.bj }])),
    fields: [["hands", "Hands"], ["wins", "Won"], ["pushes", "Pushes"], ["blackjacks", "Blackjacks"], ["doubleWins", "Doubled and won"], ["charlies", "Five-card Charlies"], ["busts", "Busts"], ["biggest", "Biggest win"], ["peeks", "Peeks at the dealer's card"], ["caughtPeeking", "Caught peeking"]] },
  { key: "gtn", title: "Guess the number", file: "numbers.json", rows: (d) => d.players, rank: "wins",
    fields: [["wins", "Won"], ["guesses", "Guesses"], ["best", "Fewest guesses, 1 to 100", { lowerIsBetter: true, optional: true }], ["warmWins", "Won at warmer or colder"]] },
  { key: "bingo", title: "Channel bingo", file: "bingo.json", rows: (d) => d.players, rank: "finds",
    fields: [["finds", "Squares found"], ["wins", "Winning lines"], ["stars", "Star of the round"]] },
  { key: "chain", title: "Word chain", file: "chain.json", rows: (d) => d.players, rank: "words",
    fields: [["words", "Words played"], ["longest", "Longest chain"]] },
  { key: "streaks", title: "Daily streaks", file: "streaks.json", rows: (d) => d.players, rank: "best",
    fields: [["best", "Best streak, in days"], ["current", "Current streak"], ["days", "Days played"]] },
  { key: "extras", title: "Odds and ends", file: "extras.json", rows: (d) => d.players, rank: "oracle",
    fields: [["oracle", "8-ball questions"], ["snakeEyes", "Snake eyes"], ["crits", "Natural 20s"], ["clockWins", "Timed trivia right"], ["lateNights", "Late-night games, 2 to 5 am"],
      ["madlibWords", "Mad lib words given"], ["pollVotes", "Poll votes"], ["wordleWins", "Wordles won"], ["hangmanWins", "Hangman won"], ["unscrambleWins", "Unscrambles won"],
      ["curdled", "Curdled snowballs thrown"], ["duckPecks", "Duck allies that helped"], ["weather", "Weather checks"], ["fortunes", "Fortune cookies"],
      ["earlyBirds", "Early-morning games, 5 to 8 am"], ["octoberGames", "Days played in October"]] },
  { key: "writers", title: "Trivia writers", file: "trivia.json", rows: (d) => d.authors, rank: "stumped",
    fields: [["written", "Questions written"], ["asked", "Times asked"], ["stumped", "Stumped everyone"]] },
  { key: "swearjar", title: "Swear jar", file: "swearjar.json", rows: (d) => d.players, rank: "cents",
    fields: [["dollars", "Dollars in the jar", { get: (p) => Math.round(num(p.cents)) / 100 }], ["cusses", "Cusses"],
      ["favourite", "Favourite word", { get: (p) => Object.entries(p.words ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "", text: true }],
      ["kinds", "Different words", { get: (p) => Object.keys(p.words ?? {}).length }], ["biggest", "Biggest outburst"],
      ["fwords", "F-words", { get: (p) => num(p.roots?.fuck) + num(p.roots?.motherfucker) }], ["mild", "Mild ones (heck, frick, darn)"],
      ["british", "British ones"], ["steals", "Clean getaways"], ["stolen", "Dollars stolen", { get: (p) => Math.round(num(p.stolenCents)) / 100 }],
      ["caught", "Caught red-handed"], ["finedDollars", "Dollars paid in fines", { get: (p) => Math.round(num(p.fined)) / 100 }], ["pecked", "Pecked by a duck guard"],
      ["jarSprayed", "Sprayed while stealing"], ["spends", "Purchases started"], ["bestClean", "Longest clean streak (days)"], ["saints", "Times a saint"],
      ["cents", "Cents", { hidden: true }]] },
];

const readJson = (dir, f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { return {}; } };

export function buildStats(dir, { help, achievements, now = Date.now() } = {}) {
  const files = {};
  const data = (f) => (files[f] ??= readJson(dir, f));
  const games = GAMES.map((g) => {
    const fields = g.fields.filter(([, , o = {}]) => !o.hidden).map(([key, label, o = {}]) => ({ key, label, ...(o.lowerIsBetter ? { lowerIsBetter: true } : {}), ...(o.text ? { text: true } : {}) }));
    const players = Object.values(g.rows(data(g.file)) ?? {}).filter((p) => p && p.nick).map((p) => {
      const values = {};
      for (const [key, , o = {}] of g.fields) {
        if (o.get) values[key] = o.get(p) ?? null;
        else if (o.optional && p[key] == null) values[key] = null;
        else values[key] = num(p[key]);
      }
      return { nick: p.nick, values };
    }).filter((p) => g.fields.some(([k, , o = {}]) => !o.text && p.values[k]));
    // hidden fields only sort the board (the swear jar's exact cents)
    const hidden = g.fields.filter(([, , o = {}]) => o.hidden).map(([k]) => k);
    players.sort((a, b) => num(b.values[g.rank]) - num(a.values[g.rank]) || a.nick.localeCompare(b.nick));
    for (const p of players) for (const k of hidden) delete p.values[k];
    const rank = hidden.includes(g.rank) ? fields[0].key : g.rank;
    return { key: g.key, title: g.title, rank, fields, players };
  });
  const od = data("outdoor.json");
  const records = Object.entries(od.fish?.records ?? {}).map(([fish, r]) => ({ fish, nick: r.nick, lbs: num(r.lbs), at: r.at ?? null }))
    .sort((a, b) => b.lbs - a.lbs);
  const stories = Object.values(data("stories.json").campaigns ?? {}).filter((c) => !c.private).map((c) => ({
    id: c.id, title: c.title, owner: c.owner ?? c.players?.[0] ?? null, players: c.players ?? [], status: c.status, outcome: c.outcome ?? null,
    created: c.created, updated: c.updated, sceneCount: c.sceneCount ?? 0,
    rules: c.rules ?? { mode: "story" }, fields: c.fields ?? {}, facts: c.facts ?? [],
    cards: Object.values(c.cards ?? {}).map((k) => ({ name: k.name, text: k.text })),
    counters: Object.values(c.counters ?? {}), scenes: c.scenes ?? [],
  })).sort((a, b) => b.updated - a.updated);
  // how often each person turned over each bingo phrase (for achievements; kept out of stats.json)
  const bingoSaid = {};
  for (const [k, p] of Object.entries(data("bingo.json").players ?? {})) if (p?.said && typeof p.said === "object") bingoSaid[k] = p.said;
  const out = { version: 1, generated: now, games, records, pets: [], stories, bingoSaid, ...(achievements ? { achievements } : {}), ...(help ? { help } : {}) };
  // add-ons fill in their own extras (pets, a lore book...) before levels are worked out
  for (const f of EXTRAS) { try { f(data, out); } catch { /* an add-on's problem, not the stats' */ } }
  out.levels = levelsFrom(out, data("titles.json").titles ?? {});
  out.swearJar = { total: num(data("swearjar.json").total) / 100 };
  return out;
}

// One player across every game, as one plain line (for the player_stats tool).
export function playerLine(stats, nick) {
  const k = low(nick);
  const parts = [];
  let shown = String(nick);
  for (const g of stats.games) {
    const p = g.players.find((x) => low(x.nick) === k);
    if (!p) continue;
    shown = p.nick;
    const bits = g.fields.filter((f) => p.values[f.key] !== null && p.values[f.key] !== "" && (f.text || p.values[f.key] !== 0))
      .map((f) => `${f.label.toLowerCase()} ${p.values[f.key]}`);
    const place = g.players.indexOf(p) + 1;
    parts.push(`${g.title}: ${bits.join(", ")}${g.players.length > 1 ? ` (#${place} of ${g.players.length})` : ""}`);
  }
  const lv = (stats.levels ?? []).find((x) => low(x.nick) === k);
  if (lv) parts.unshift(`Level ${lv.level}, ${lv.title} (${lv.xp} XP, #${stats.levels.indexOf(lv) + 1} of ${stats.levels.length})`);
  const recs = stats.records.filter((r) => low(r.nick) === k).map((r) => `${r.fish} ${r.lbs} lb`);
  if (recs.length) parts.push(`Fish records: ${recs.join(", ")}`);
  const pets = stats.pets.filter((x) => low(x.nick) === k).map((x) => `a pet ${x.kind}${x.name ? ` named ${x.name}` : ""} in ${x.chan}`);
  if (pets.length) parts.push(`Keeps ${pets.join(", ")}`);
  const st = stats.stories.filter((s) => s.players.some((x) => low(x) === k));
  const earned = stats.achievements?.earned?.[k];
  if (earned) {
    const byId = new Map((stats.achievements.list ?? []).map((a) => [a.id, a]));
    const names = Object.keys(earned).map((id) => byId.get(id)?.title).filter(Boolean);
    if (names.length) parts.push(`Achievements (${names.length} of ${byId.size}): ${names.join(", ")}`);
  }
  if (st.length) parts.push(`Stories: ${st.map((s) => `"${s.title}" (${s.status === "active" ? `${s.sceneCount} scenes` : "ended"})`).join(", ")}`);
  return parts.length ? `${shown}. ${parts.join(". ")}.` : `No game stats for ${nick} yet.`;
}

// A game's board as CSV (for a spreadsheet).
export function gameCsv(game) {
  const q = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [["Player", ...game.fields.map((f) => f.label)], ...game.players.map((p) => [p.nick, ...game.fields.map((f) => p.values[f.key])])]
    .map((r) => r.map(q).join(",")).join("\n") + "\n";
}

// Write stats.json next to the games' files (atomically; readable only by the bot's user).
export function writeStats(dir, opts) {
  const s = buildStats(dir, opts);
  const f = path.join(dir, "stats.json");
  // what's only for working out achievements stays out of the file (who said which bingo phrase)
  const { bingoSaid, ...shown } = s;
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(shown), { mode: 0o600 });
  fs.renameSync(`${f}.tmp`, f);
  return s;
}
