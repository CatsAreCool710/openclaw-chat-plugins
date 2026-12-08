// Achievements across every game, worked out from the stats (lib/stats.js), so they never disagree.
// Earned ones are kept with when they were earned; check() returns the new ones to announce. The first
// check ever only records what people already have (no flood of announcements for old play).
import fs from "node:fs";
import { SPECIES } from "./fishing.js";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const at = (v, game, field) => v[game]?.[field] ?? 0;

export const ACHIEVEMENTS = [
  { id: "trivia-50", game: "Trivia", title: "Know-it-all", desc: "50 trivia points", test: (v) => at(v, "trivia", "points") >= 50 },
  { id: "trivia-250", game: "Trivia", title: "Trivia titan", desc: "250 trivia points", test: (v) => at(v, "trivia", "points") >= 250 },
  { id: "trivia-streak", game: "Trivia", title: "On a roll", desc: "5 trivia answers right in a row", test: (v) => at(v, "trivia", "bestStreak") >= 5 },
  { id: "words-10", game: "Word games", title: "Wordsmith", desc: "won 10 word games", test: (v) => at(v, "words", "wins") >= 10 },
  { id: "snow-1", game: "Snowballs", title: "First hit", desc: "hit someone with a snowball", test: (v) => at(v, "snowball", "hits") >= 1 },
  { id: "snow-50", game: "Snowballs", title: "Snowstorm", desc: "50 snowball hits", test: (v) => at(v, "snowball", "hits") >= 50 },
  { id: "snow-crit", game: "Snowballs", title: "Critical!", desc: "5 critical hits", test: (v) => at(v, "snowball", "crits") >= 5 },
  { id: "snow-taken", game: "Snowballs", title: "Human snowman", desc: "hit by 50 snowballs", test: (v) => at(v, "snowball", "taken") >= 50 },
  { id: "ducks-10", game: "Ducks", title: "Duck hunter", desc: "shot 10 ducks", test: (v) => at(v, "ducks", "shot") >= 10 },
  { id: "ducks-friends", game: "Ducks", title: "Duck whisperer", desc: "made friends with 10 ducks", test: (v) => at(v, "ducks", "friends") >= 10 },
  { id: "ducks-fast", game: "Ducks", title: "Quick draw", desc: "got a duck within 4 seconds", test: (v) => v.ducks?.best != null && v.ducks.best <= 4 },
  { id: "fish-1", game: "Fishing", title: "First catch", desc: "landed a fish", test: (v) => at(v, "fish", "fish") >= 1 },
  { id: "fish-50", game: "Fishing", title: "Angler", desc: "landed 50 fish", test: (v) => at(v, "fish", "fish") >= 50 },
  { id: "fish-500", game: "Fishing", title: "Heavy haul", desc: "500 pounds of fish kept", test: (v) => at(v, "fish", "total") >= 500 },
  { id: "fish-species", game: "Fishing", title: "Collector", desc: `every species but the legend (${SPECIES.length - 1})`, test: (v) => at(v, "fish", "species") >= SPECIES.length - 1 },
  { id: "fish-legend", game: "Fishing", title: "Legend", desc: "landed the legendary golden halibut", test: (v) => at(v, "fish", "legends") >= 1 },
  { id: "fish-release", game: "Fishing", title: "Catch and release", desc: "let 10 fish go", test: (v) => at(v, "fish", "released") >= 10 },
  { id: "fish-shoo", game: "Fishing", title: "Shoo!", desc: "saved 5 catches from thieves", test: (v) => at(v, "fish", "saves") >= 5 },
  { id: "fish-tug", game: "Fishing", title: "Tug of war champ", desc: "won 5 tugs of war", test: (v) => at(v, "fish", "tugWins") >= 5 },
  { id: "fish-give", game: "Fishing", title: "Generous angler", desc: "gave away 5 fish", test: (v) => at(v, "fish", "given") >= 5 },
  { id: "fish-junk", game: "Fishing", title: "Junk drawer", desc: "reeled up 25 pieces of junk", test: (v) => at(v, "fish", "junk") >= 25 },
  { id: "fish-away", game: "Fishing", title: "The one that got away", desc: "10 fish got away", test: (v) => at(v, "fish", "lost") >= 10 },
  { id: "bomb-10", game: "The bomb", title: "Bomb squad", desc: "defused 10 bombs", test: (v) => at(v, "bomb", "defused") >= 10 },
  { id: "bomb-boom", game: "The bomb", title: "Kaboom", desc: "blown up 10 times", test: (v) => at(v, "bomb", "boom") >= 10 },
  { id: "bomb-sent", game: "The bomb", title: "Mad bomber", desc: "handed out 25 bombs", test: (v) => at(v, "bomb", "sent") >= 25 },
  { id: "rr-5", game: "Russian roulette", title: "Lucky streak", desc: "survived 5 pulls in a row", test: (v) => at(v, "roulette", "best") >= 5 },
  { id: "rr-9", game: "Russian roulette", title: "Nine lives", desc: "died 9 times", test: (v) => at(v, "roulette", "deaths") >= 9 },
  { id: "20q-5", game: "20 Questions", title: "Mind reader", desc: "won 5 games of 20 Questions", test: (v) => at(v, "20q", "wins") >= 5 },
  { id: "story-25", game: "Story games", title: "Storyteller", desc: "25 scenes in one shared story", test: (v) => v.storyScenes >= 25 },
  { id: "story-end", game: "Story games", title: "The end", desc: "played a shared story to its ending", test: (v) => v.storyEnded === true },
  // added later (since: 2): anyone who already qualifies gets them recorded quietly, not announced
  { id: "qd-fast", since: 2, game: "Duels", title: "Fastest gun", desc: "drew in half a second or less", test: (v) => v.quickdraw?.fastest != null && v.quickdraw.fastest <= 0.5 },
  { id: "qd-early", since: 2, game: "Duels", title: "Foot fault", desc: "drew too early 3 times", test: (v) => at(v, "quickdraw", "early") >= 3 },
  { id: "bd-5", since: 2, game: "Duels", title: "Wire whisperer", desc: "won 5 bomb duels", test: (v) => at(v, "bombduel", "wins") >= 5 },
  { id: "rps-10", since: 2, game: "Rock paper scissors", title: "Paper tiger", desc: "won 10 games of rock paper scissors", test: (v) => at(v, "rps", "wins") >= 10 },
  { id: "rps-run", since: 2, game: "Rock paper scissors", title: "Mind games", desc: "won 3 in a row", test: (v) => at(v, "rps", "best") >= 3 },
  { id: "rps-ties", since: 2, game: "Rock paper scissors", title: "Stalemate", desc: "tied 5 times", test: (v) => at(v, "rps", "ties") >= 5 },
  { id: "gtn-1", since: 2, game: "Guess the number", title: "Bullseye", desc: "guessed the number first time", test: (v) => v.gtn?.best === 1 },
  { id: "gtn-7", since: 2, game: "Guess the number", title: "Binary brain", desc: "found a number from 1 to 100 in 7 guesses or fewer", test: (v) => v.gtn?.best != null && v.gtn.best <= 7 },
  { id: "gtn-5", since: 2, game: "Guess the number", title: "Hot streak", desc: "won 5 number games", test: (v) => at(v, "gtn", "wins") >= 5 },
  { id: "bingo-1", since: 2, game: "Channel bingo", title: "Bingo!", desc: "helped finish a bingo line", test: (v) => at(v, "bingo", "wins") >= 1 },
  { id: "bingo-star", since: 2, game: "Channel bingo", title: "Steered it", desc: "star of the round 3 times", test: (v) => at(v, "bingo", "stars") >= 3 },
  { id: "bingo-25", since: 2, game: "Channel bingo", title: "All ears", desc: "turned over 25 bingo squares", test: (v) => at(v, "bingo", "finds") >= 25 },
  { id: "chain-25", since: 2, game: "Word chain", title: "Chain gang", desc: "played 25 words in word chains", test: (v) => at(v, "chain", "words") >= 25 },
  { id: "chain-20", since: 2, game: "Word chain", title: "Unbroken", desc: "part of a chain 20 words long", test: (v) => at(v, "chain", "longest") >= 20 },
  { id: "streak-7", since: 2, game: "Daily streaks", title: "Creature of habit", desc: "played 7 days in a row", test: (v) => at(v, "streaks", "best") >= 7 },
  { id: "streak-30", since: 2, game: "Daily streaks", title: "Devoted", desc: "played 30 days in a row", test: (v) => at(v, "streaks", "best") >= 30 },
  { id: "streak-100", since: 2, game: "Daily streaks", title: "Centurion", desc: "played 100 days in a row", test: (v) => at(v, "streaks", "best") >= 100 },
  { id: "writer-10", since: 2, game: "Trivia", title: "Question master", desc: "wrote 10 trivia questions", test: (v) => at(v, "writers", "written") >= 10 },
  { id: "writer-stump", since: 2, game: "Trivia", title: "Stumper", desc: "stumped everyone 5 times", test: (v) => at(v, "writers", "stumped") >= 5 },
  { id: "jar-10", since: 2, game: "Swear jar", title: "Swear jar patron", desc: "put $10 of their own in the swear jar", test: (v) => at(v, "swearjar", "dollars") >= 10 },
  { id: "all-10", since: 2, game: "Everything", title: "Jack of all trades", desc: "played 10 different games", test: (v) => PLAYED.filter((g) => v[g]).length >= 10 },
  { id: "dice-snake", since: 3, game: "Dice", title: "Snake eyes", desc: "rolled double 1s on 2d6", test: (v) => at(v, "extras", "snakeEyes") >= 1 },
  { id: "dice-20", since: 3, game: "Dice", title: "Critical roll", desc: "rolled a natural 20", test: (v) => at(v, "extras", "crits") >= 1 },
  { id: "8ball-25", since: 3, game: "The magic 8-ball", title: "Oracle", desc: "asked the 8-ball 25 questions", test: (v) => at(v, "extras", "oracle") >= 25 },
  { id: "trivia-clock", since: 3, game: "Trivia", title: "Beat the clock", desc: "10 timed trivia questions right", test: (v) => at(v, "extras", "clockWins") >= 10 },
  { id: "night-owl", since: 3, game: "Everything", title: "Night owl", desc: "played a game between 2 and 5 in the morning", test: (v) => at(v, "extras", "lateNights") >= 1 },
  { id: "gtn-warm", since: 3, game: "Guess the number", title: "Boiling point", desc: "won a game of warmer or colder", test: (v) => at(v, "gtn", "warmWins") >= 1 },
  { id: "jar-first", since: 4, game: "Swear jar", title: "Oops", desc: "first coin in the swear jar", test: (v) => at(v, "swearjar", "cusses") >= 1 },
  { id: "jar-sailor", since: 4, game: "Swear jar", title: "Sailor", desc: "five cusses in one line", test: (v) => at(v, "swearjar", "biggest") >= 5 },
  { id: "jar-variety", since: 4, game: "Swear jar", title: "Variety pack", desc: "10 different swear words", test: (v) => at(v, "swearjar", "kinds") >= 10 },
  { id: "jar-mild", since: 4, game: "Swear jar", title: "Gosh darn it", desc: "25 mild ones, like heck and frick", test: (v) => at(v, "swearjar", "mild") >= 25 },
  { id: "jar-brit", since: 4, game: "Swear jar", title: "British invasion", desc: "10 British ones, like bollocks and bugger", test: (v) => at(v, "swearjar", "british") >= 10 },
  { id: "jar-f100", since: 4, game: "Swear jar", title: "F-bomb squad", desc: "100 f-words", test: (v) => at(v, "swearjar", "fwords") >= 100 },
  { id: "jar-500", since: 4, game: "Swear jar", title: "Potty mouth", desc: "500 cusses", test: (v) => at(v, "swearjar", "cusses") >= 500 },
  { id: "jar-50", since: 4, game: "Swear jar", title: "Benefactor", desc: "put $50 in the swear jar", test: (v) => at(v, "swearjar", "dollars") >= 50 },
  { id: "jar-100", since: 4, game: "Swear jar", title: "Jar's best friend", desc: "put $100 in the swear jar", test: (v) => at(v, "swearjar", "dollars") >= 100 },
  { id: "fish-gulls", since: 5, game: "Fishing", title: "Gull hunter", desc: "shot 5 seagulls", test: (v) => at(v, "fish", "gullsShot") >= 5 },
  { id: "fish-tale", since: 5, game: "Fishing", title: "Tall tale", desc: "told the one that got away 5 times", test: (v) => at(v, "fish", "tales") >= 5 },
  { id: "madlib-25", since: 5, game: "Mad libs", title: "Wordplay", desc: "gave 25 mad lib words", test: (v) => at(v, "extras", "madlibWords") >= 25 },
  { id: "jar-burglar", since: 6, game: "Swear jar", title: "Cat burglar", desc: "got away with 5 swear jar heists", test: (v) => at(v, "swearjar", "steals") >= 5 },
  { id: "slots-jackpot", since: 7, game: "Slots", title: "Jackpot!", desc: "won the slots jackpot", test: (v) => at(v, "slots", "jackpots") >= 1 },
  { id: "slots-boom", since: 7, game: "Slots", title: "Short circuit", desc: "blew up the slot machine", test: (v) => at(v, "slots", "booms") >= 1 },
  { id: "slots-100", since: 7, game: "Slots", title: "One-armed bandit", desc: "pulled the lever 100 times", test: (v) => at(v, "slots", "spins") >= 100 },
  { id: "bj-blackjack", since: 8, game: "Blackjack", title: "Blackjack!", desc: "was dealt a blackjack", test: (v) => at(v, "blackjack", "blackjacks") >= 1 },
  { id: "bj-charlie", since: 8, game: "Blackjack", title: "Five-card Charlie", desc: "drew five cards without busting", test: (v) => at(v, "blackjack", "charlies") >= 1 },
  { id: "bj-double", since: 8, game: "Blackjack", title: "Doubled and won", desc: "doubled down and won the hand", test: (v) => at(v, "blackjack", "doubleWins") >= 1 },
  { id: "bj-100", since: 8, game: "Blackjack", title: "Regular at the table", desc: "played 100 hands of blackjack", test: (v) => at(v, "blackjack", "hands") >= 100 },
  { id: "slots-rich", since: 7, game: "Slots", title: "High roller", desc: "had 1000 credits at once", test: (v) => at(v, "slots", "peak") >= 1000 },
  { id: "jar-caught", since: 6, game: "Swear jar", title: "Caught red-handed", desc: "caught stealing from the swear jar 5 times", test: (v) => at(v, "swearjar", "caught") >= 5 },
  { id: "jar-spender", since: 6, game: "Swear jar", title: "Big spender", desc: "started 3 swear jar purchases", test: (v) => at(v, "swearjar", "spends") >= 3 },
  { id: "jar-saint", since: 6, game: "Swear jar", title: "Saint", desc: "a week without cussing", test: (v) => at(v, "swearjar", "bestClean") >= 7 },
  { id: "poll-10", since: 5, game: "Polls", title: "Civic duty", desc: "voted in 10 polls", test: (v) => at(v, "extras", "pollVotes") >= 10 },
];
// the games that count as playing for "Jack of all trades" (not writing questions, the jar or streaks)
// (add-ons push their own game keys onto it, and their achievements onto ACHIEVEMENTS)
export const PLAYED = ["trivia", "words", "snowball", "ducks", "fish", "bomb", "roulette", "20q", "quickdraw", "bombduel", "rps", "gtn", "bingo", "chain", "slots", "blackjack"];
const version = () => Math.max(...ACHIEVEMENTS.map((a) => a.since ?? 1));
// add-ons' own values for their achievements: f(stats, nickLower, v) adds to v
export const VALUES = [];

// everything about one player, by game: { trivia: { points... }, fish: {...}, pet, storyScenes, storyEnded }
function valuesFor(stats, nick) {
  const k = low(nick);
  const v = {};
  for (const g of stats.games ?? []) { const p = g.players.find((x) => low(x.nick) === k); if (p) v[g.key] = p.values; }
  v.pet = (stats.pets ?? []).some((x) => low(x.nick) === k);
  const st = (stats.stories ?? []).filter((c) => c.players.some((x) => low(x) === k));
  v.storyScenes = Math.max(0, ...st.map((c) => c.sceneCount ?? 0));
  v.storyEnded = st.some((c) => c.status === "ended");
  for (const f of VALUES) { try { f(stats, k, v); } catch { /* an add-on's problem */ } }
  return v;
}

export class Achievements {
  constructor({ file, now = () => Date.now() } = {}) {
    Object.assign(this, { file, now });
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.earned ??= {}; // nick -> { id: { at } }
  }
  save() {
    if (!this.file) return;
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  // returns [{ nick, list: [achievement] }] newly earned since the last check
  check(stats) {
    const nicks = new Map();
    for (const g of stats.games ?? []) for (const p of g.players) nicks.set(low(p.nick), p.nick);
    for (const x of stats.pets ?? []) nicks.set(low(x.nick), x.nick);
    for (const c of stats.stories ?? []) for (const n of c.players) if (!nicks.has(low(n))) nicks.set(low(n), n);
    // people an add-on knows about who have no game stats yet (stats.extraNicks: { lowercased: nick })
    for (const [k, n] of Object.entries(stats.extraNicks ?? {})) if (!nicks.has(k)) nicks.set(k, n);
    // achievements added since the last version: whoever already has them gets them quietly
    const quiet = new Set(ACHIEVEMENTS.filter((a) => (a.since ?? 1) > (this.state.version ?? 1)).map((a) => a.id));
    const fresh = [];
    const now = this.now();
    for (const [k, nick] of nicks) {
      const v = valuesFor(stats, nick);
      const mine = (this.state.earned[k] ??= {});
      const got = ACHIEVEMENTS.filter((a) => !mine[a.id] && a.test(v));
      for (const a of got) mine[a.id] = { at: now };
      const told = got.filter((a) => !quiet.has(a.id));
      if (told.length) fresh.push({ nick, list: told });
    }
    const first = !this.state.seeded;
    this.state.seeded = true;
    const ver = version();
    const bumped = (this.state.version ?? 1) !== ver;
    this.state.version = ver;
    if (fresh.length || first || bumped) this.save();
    return first ? [] : fresh;
  }
  // for the stats export: every achievement, and who has which
  export() {
    return {
      list: ACHIEVEMENTS.map(({ id, game, title, desc }) => ({ id, game, title, desc })),
      earned: Object.fromEntries(Object.entries(this.state.earned).filter(([, m]) => Object.keys(m).length)),
    };
  }
  forget(nick) {
    if (!this.state.earned[low(nick)]) return "";
    delete this.state.earned[low(nick)];
    this.save();
    return "achievements";
  }
}

// "storm earned Bomb squad (defused 10 bombs) and Angler (landed 50 fish)."
export function announceLine({ nick, list }) {
  const parts = list.map((a) => `${a.title} (${a.desc})`);
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `🏅 Achievement: ${nick} earned ${joined}!`;
}
