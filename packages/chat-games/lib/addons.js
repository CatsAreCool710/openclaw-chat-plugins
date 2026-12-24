// Add-ons: games (or anything else) of your own for chat-games, kept outside this package. A game
// that only makes sense in your channel, an inside joke, something you'd rather not publish: it
// lives in its own folder, and chat-games loads it at startup.
//
// List them in the plugin config:
//   "addons": ["/home/me/chat-addons/my-game/index.js", { "path": "~/other/index.js", "config": { ... } }]
//
// An add-on is an ES module (no top-level await: it's loaded with require()) whose default export is
// a function. It's called once at startup with `host` (below) and returns the add-on: an object with
// an `id` and any of the hooks listed under HOOKS. Every hook is optional, and an add-on that throws
// is logged and skipped, never taking chat-games down with it.
//
// host:
//   id, cfg (the add-on's own "config"), chatCfg (chat-games' config), dir (chat-games' data folder:
//   keep your own file in it), prefix (the command prefix), log, low,
//   lib: the shared lists an add-on can add to (stats games and extras, achievements, XP and level
//     titles, fishing specials and baits, swear jar guards, bingo phrases and their other spellings
//     (bingoAlso: { phrase: ["another way to say it"] }), 8-ball answers, slot machine symbols,
//     fishWeights (push { lbs, within, chance, landed, eat, lucky }: weights that mean something, see lib/fishing.js),
//     fishCatches (push { name, w, junk: true, quip? } for junk of your own), weatherMoods (push onto a mood's
//     quips: a string, or { text, feature } for one said only where that feature is on; these are the
//     wtfw lines: a mild swear at most, nothing crude), weatherMoodsExplicit (the same for wtffw: swearing and innuendo fine), loreTrivia (push { question, answer, wrong: [three], topics? }: with topics ["australia", "aussie"] it is asked by those names),
//     visitors (wild things besides ducks), weatherStyles ({ key: { names, how } }) and helpers
//     (kickSwitches for opt-in hardcore kicks),
//   chat: what the running plugin offers, filled in by the time any hook is called (see index.js,
//     "the add-on host"): speak, postPlain, ensureSent, aroundFor, present, featureOn, channelBusy,
//     gameKick, clockResult, ...
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// what an add-on can return (everything but id is optional):
//   id: "my-game"; feature: the name owners switch it off with (features/channels config), default id
//   commands: { name: (c) => reply }   c: { name, arg, rawArg, chan, nick, senderId, inChan, owner, botNick,
//     on(feature), say(r), tell(r, lines), typed } ; return null to let chat-games (or another add-on) have it
//   aliases: { word: "command" }; help: { topic: "text" }; helpAlias: { word: "topic" }; helpGames: ["name"] (the `help list)
//   helpExtra: { topic: " more text" }: added to chat-games' own help for that topic
//   helpCategory: { name: "fun" }: which `help group a helpGames entry goes in (games unless said)
//   helpCategories: { key: { title, list?, text? } }: a `help group of your own (text: its whole help)
//   notPlay: ["command"]: commands that don't count as playing (stats, help)
//   rewrite(x): x = { text, bare, act, chan, nick, line }; return new text for the line (a plain word
//     taken as a command, say) or nothing
//   late(x): x = { chan, nick, bare, ended }: true to let a move go quietly that came just after your game ended
//   busy(chan): true while your game is going on there (wild things wait); stopBlock(chan): a reason `stop can't stop it
//   status(chan): a sentence for `status; eggHint(chan): a sly hint the bot may drop (never the command)
//   clocks: { game: (chan, ms) => push your clock back by ms } while the bot is still telling a move
//   kicks: { game: { switches, lines: [...] } }: opt-in hardcore kicks (see kickSwitches)
//   snowball(chan, nick): something packed into their next snowball: { what, used() } or nothing
//   fishSpecials(chan): { yourSpecial: true } when that catch may come up there right now
//   fishSpecial(x): x = { chan, nick, special, message, junk, say, tell }: a fishing special of yours came up (junk: what it was attached to, if anything)
//   wtfwNote(chan): a sentence added to the wtfw prompt there right now (a running joke), or nothing
//   visitor(chan): one of your lib.visitors to turn up instead of a duck this time, or nothing (see lib/outdoor.js)
//   nickFor(name): the real nick behind a nickname, or nothing
//   fishRegion(nick): ["AU"]: where they're fishing, for fishCatches with a region (see lib/fishing.js), or nothing
//   joined(x): x = { chan, nick }: someone joined a channel (needs irc-enhancements)
//   tick(): every second; started(): once, a little after startup; outgoing(o, out): a bot line going out (return { text } to tidy it, { drop: true } to stop it)
//   forget(nick): drop what you keep about them, return what it was ("my game stats") or ""
//   toolHelp(game): text for the bot's game_help tool
//   inventory(nick): a short phrase for their `inv ("2 dogfoodlids"), or nothing
//   snack(x): x = { nick, what }: takes that food out of their hands and returns its name ("a taco"), or nothing
//   promptNote(x): x = { chan, lines: [{ nick, text }] said there in the last few minutes }: background
//     for the bot's next reply (what a game word or name means), or nothing
export const HOOKS = ["commands", "aliases", "help", "helpAlias", "helpGames", "helpExtra", "helpCategory", "helpCategories", "wtfwNote", "visitor", "fishRegion", "nickFor", "joined", "notPlay", "rewrite", "late", "busy", "stopBlock", "status", "eggHint",
  "clocks", "kicks", "snowball", "fishSpecials", "fishSpecial", "tick", "started", "seen", "outgoing", "forget", "toolHelp", "promptNote", "inventory", "snack"];

export function loadAddons(list, host, log = console) {
  const loaded = [];
  for (const e of Array.isArray(list) ? list : []) {
    const raw = typeof e === "string" ? e : e?.path;
    if (!raw) continue;
    const file = path.resolve(String(raw).replace(/^~(?=[/\\]|$)/, os.homedir()));
    try {
      const mod = require(file);
      const make = mod?.default ?? mod;
      if (typeof make !== "function") throw new Error("its default export isn't a function");
      const a = make({ ...host, cfg: (typeof e === "object" && e?.config) || {} });
      if (!a || typeof a !== "object" || !a.id) throw new Error("it didn't return an add-on with an id");
      loaded.push(a);
      log.info?.(`chat-games: add-on ${a.id} loaded (${file})`);
    } catch (err) {
      log.warn?.(`chat-games: add-on ${file} didn't load: ${err?.stack ?? err}`);
    }
  }
  return hooksFor(loaded, log);
}

// Calls into the add-ons, each guarded so one broken add-on can't break a game.
export function hooksFor(list = [], log = console) {
  const warned = new Set();
  // a hook that returns a promise: its failure is logged, never left unhandled (that would take the
  // gateway down). Only commands may answer later; for every other hook a promise counts as no answer
  // (an async busy() would otherwise read as "busy" forever).
  const safe = (a, hook, args, later = false) => {
    try {
      const r = a[hook](...args);
      if (r && typeof r.then === "function") {
        const caught = Promise.resolve(r).catch((e) => { log.warn?.(`chat-games: add-on ${a.id} ${hook} failed: ${e?.stack ?? e}`); return null; });
        if (later) return caught;
        if (!warned.has(`${a.id}.${hook}`)) { warned.add(`${a.id}.${hook}`); log.warn?.(`chat-games: add-on ${a.id} ${hook} returned a promise; only commands may be async, so it's ignored`); }
        return null;
      }
      return r;
    } catch (e) { log.warn?.(`chat-games: add-on ${a.id} ${hook} failed: ${e?.stack ?? e}`); return null; }
  };
  const has = (hook) => list.filter((a) => typeof a[hook] === "function");
  return {
    list,
    // the first add-on with an answer (not null, undefined, false or "")
    first(hook, ...args) {
      for (const a of has(hook)) { const r = safe(a, hook, args); if (r != null && r !== false && r !== "") return r; }
      return null;
    },
    // every add-on's answer
    all(hook, ...args) { return has(hook).map((a) => safe(a, hook, args)).filter((r) => r != null && r !== false && r !== ""); },
    // merged plain objects (commands, aliases, help...)
    merged(key) { return Object.assign({}, ...list.map((a) => (a[key] && typeof a[key] === "object" && !Array.isArray(a[key]) ? a[key] : {}))); },
    listed(key) { return list.flatMap((a) => (Array.isArray(a[key]) ? a[key] : [])); },
    // a command, tried in each add-on that has it
    command(name, c) {
      for (const a of list) {
        const f = a.commands?.[name];
        if (typeof f !== "function") continue;
        if (a.feature !== false && !c.on(a.feature ?? a.id)) continue;
        const r = safe({ id: a.id, run: f }, "run", [c], true);
        if (r != null) return r;
      }
      return null;
    },
  };
}
