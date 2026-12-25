// chat-games: fair randomness (dice, coins, picks, magic 8-ball, fortunes), trivia with lasting
// scores, word games (hangman, wordle, unscramble) and polls. Everything is per channel.
// With openclaw-irc-enhancements installed, plain answers, guesses and votes on IRC reach the bot
// without its name while a game or poll is open.
import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import fs from "node:fs";
import path from "node:path";
import { roll, pick, eightBall, fortune, Trivia, LORE_TRIVIA } from "./lib/games.js";
import { WordGames, ircTiles, emojiRow, WORDS } from "./lib/wordgames.js";
import { MadLibs } from "./lib/madlibs.js";
import { Polls } from "./lib/polls.js";
import { makeOutdoor, ARRIVE_TAIL, VISITORS, feedParse, namesIt } from "./lib/outdoor.js";
import { makeParlor, WIRES, kickSwitches } from "./lib/parlor.js";
import { Duels } from "./lib/duels.js";
import { Rps, moveOf, nearMove } from "./lib/rps.js";
import { NumberGame } from "./lib/numbers.js";
import { Bingo } from "./lib/bingo.js";
import { WordChain, wordListLookup } from "./lib/chain.js";
import { keepLive } from "./lib/keep.js";
import { Streaks, dayKey, HERE } from "./lib/streaks.js";
import { Counters, diceFeats, hourIn } from "./lib/extras.js";
import { CustomTitles, TITLE_LEVEL } from "./lib/levels.js";
import { SwearJar, GUARDS, addFamilies, dropFamily } from "./lib/swearjar.js";
import { loadAddons, hooksFor } from "./lib/addons.js";
import { GAMES as STAT_GAMES, EXTRAS as STAT_EXTRAS } from "./lib/stats.js";
import { ACHIEVEMENTS, PLAYED, VALUES as ACH_VALUES } from "./lib/achievements.js";
import { XP, TITLES } from "./lib/levels.js";
import { SPECIALS as FISH_SPECIALS, BAITS, BAIT_NAMES, baitKey, CATCHES as FISH_CATCHES, LUCKY as FISH_WEIGHTS } from "./lib/fishing.js";
import { PHRASES as BINGO_PHRASES, ALSO as BINGO_ALSO } from "./lib/bingo.js";
import { EIGHT_BALL } from "./lib/games.js";
import { Levels, levelUpLine, levelLine } from "./lib/levels.js";
import { cleanKickLine } from "./lib/kickline.js";
import { writeStats, buildStats, playerLine } from "./lib/stats.js";
import { Achievements, announceLine } from "./lib/achievements.js";
import { nickOf, chanFor, privateWith, isOwner, featureOn, dataDirFor, letThrough, helperSend, helperStay, onForget, onOutgoing } from "./lib/util.js";
import { restoreGameText } from "./lib/restore.js";
import { mustOf, toldWrong } from "./lib/ownwords.js";
import { failNote, FailNotes } from "./lib/failnote.js";
import { liveApi, runTurn, pristine } from "./lib/live.js";
import { Campaigns } from "./lib/campaigns.js";
import { Wtfw, MOODS as WEATHER_MOODS, RUDE as WEATHER_RUDE } from "./lib/wtfw.js";
import { dropEchoes, dropHonestly, dropSlights, splitAtGameTexts } from "./lib/echo.js";
import { plainGive } from "./lib/fishing.js";
import { Slots, SYMBOLS as SLOT_SYMBOLS, payRules as slotPayRules } from "./lib/slots.js";
import { Blackjack } from "./lib/blackjack.js";

const ID = "chat-games";
const EXTRA_COMMANDS = Symbol.for("openclaw.chat-games.extraCommands");

export default definePluginEntry({
  id: ID,
  name: "Chat Games",
  description: "Dice and random picks, trivia with scores, word games and polls, per channel.",
  register(realApi) {
    const api = liveApi(realApi, ID);
    // a newer copy of the plugin takes over: timers this one set do nothing from then on (its games are old news)
    const GEN = Symbol.for(`openclaw.${ID}.generation`), gen = (globalThis[GEN] = (globalThis[GEN] ?? 0) + 1);
    const setTimeout = (fn, ms, ...a) => globalThis.setTimeout(() => { if (globalThis[GEN] === gen) fn(...a); }, ms);
    const log = api.logger ?? console;
    const cfg = api.pluginConfig ?? {};
    const dir = dataDirFor(cfg, ID);
    const achievements = new Achievements({ file: path.join(dir, "achievements.json") });
    const trivia = new Trivia({ file: path.join(dir, "trivia.json"), defaultChan: cfg.defaultChannel || "#default", featureOn: (chan, f) => featureOn(cfg, chan, f) });
    const words = new WordGames({ file: path.join(dir, "wordgames.json") });
    const polls = new Polls({ file: path.join(dir, "polls.json") });
    const madlibs = new MadLibs({ file: path.join(dir, "madlibs.json") });
    const outdoor = makeOutdoor({ file: path.join(dir, "outdoor.json"), ducks: { reindeer: true, guest: (chan) => addons?.first?.("visitor", chan) ?? null, ...(cfg.ducks ?? {}) } });
    const secs = (n) => (typeof n === "number" && n >= 0 ? n * 1000 : undefined);
    const parlor = makeParlor({ file: path.join(dir, "parlor.json"),
      bomb: { minSeconds: cfg.bomb?.minSeconds, maxSeconds: cfg.bomb?.maxSeconds, cooldownMs: secs(cfg.bomb?.cooldownSeconds), cmd: String(cfg.commandPrefix ?? "`") },
      roulette: { cooldownMs: secs(cfg.roulette?.cooldownSeconds), jamChance: cfg.roulette?.jamChance, misfireChance: cfg.roulette?.misfireChance, slipChance: cfg.roulette?.slipChance },
      twentyq: { maxQuestions: cfg.twentyQuestions?.maxQuestions, keep: keepLive(path.join(dir, "live-20q.json")) } });
    // a duck you befriended may help with your bomb (it pecks out one harmless wire, once a bomb)
    parlor.bomb.allies = (n) => outdoor.ducks.friendsOf(n);
    const stories = new Campaigns({ file: path.join(dir, "stories.json") });
    const duels = new Duels({ file: path.join(dir, "duels.json"), keep: keepLive(path.join(dir, "live-duels.json")), cmd: String(cfg.commandPrefix ?? "`") });
    const rps = new Rps({ file: path.join(dir, "rps.json"), keep: keepLive(path.join(dir, "live-rps.json")), cmd: String(cfg.commandPrefix ?? "`") });
    const numbers = new NumberGame({ file: path.join(dir, "numbers.json"), keep: keepLive(path.join(dir, "live-numbers.json")), cmd: String(cfg.commandPrefix ?? "`") });
    const bingo = new Bingo({ file: path.join(dir, "bingo.json"), cmd: String(cfg.commandPrefix ?? "`"), roundMs: Number(cfg.bingoHours) > 0 ? Number(cfg.bingoHours) * 3600_000 : 0 });
    // word chain checks words against a list on the server (words.txt in the data folder, or
    // cfg.wordList); only without one does it ask an online dictionary
    const wordList = wordListLookup(cfg.wordList || path.join(dir, "words.txt"));
    if (wordList?.has) words.isWord = wordList.has; // Wordle turns away guesses that aren't words
    const chain = new WordChain({ file: path.join(dir, "chain.json"), keep: keepLive(path.join(dir, "live-chain.json")), words: WORDS, cmd: String(cfg.commandPrefix ?? "`"), ...(wordList ? { lookup: wordList } : {}) });
    const streaks = new Streaks({ file: path.join(dir, "streaks.json"), timeZone: cfg.timeZone || HERE });
    const extras = new Counters({ file: path.join(dir, "extras.json") });
    const titles = new CustomTitles({ file: path.join(dir, "titles.json"), clean: cleanKickLine });
    const jar = new SwearJar({ file: path.join(dir, "swearjar.json") });
    const wtfw = new Wtfw({ file: path.join(dir, "wtfw.json"), signature: cfg.wtfwSignature, styles: cfg.wtfwStyles });
    const wtfwWatch = new Map(); // chan -> { facts, at }: a report on its way, to remember what was said
    const slots = new Slots({ file: path.join(dir, "slots.json"), cmd: String(cfg.commandPrefix ?? "`"), day: (t) => dayKey(t, cfg.timeZone || undefined) });
    const blackjack = new Blackjack({ wallet: slots, cmd: String(cfg.commandPrefix ?? "`") }); // the same credits, the same file
    const levels = new Levels(achievements.state); // kept with the achievements
    const owners = cfg.ownerMasks ?? [];
    // add-ons (lib/addons.js): loaded at the end of register(), once everything they can use exists
    let addons = hooksFor([]);
    onForget(ID, (nick) => {
      const n = String(nick).toLowerCase();
      const parts = [];
      if (trivia.state.players[n]) { delete trivia.state.players[n]; trivia.save(); parts.push("trivia scores"); }
      if (words.state.wins[n]) { delete words.state.wins[n]; words.save(); parts.push("word game wins"); }
      if (words.scrub(n)) parts.push("word game guesses");
      if (words.state.tiles?.[n]) { delete words.state.tiles[n]; words.save(); parts.push("squares setting"); }
      const ml = madlibs.forgetNick(n); if (ml) parts.push(ml);
      const od = outdoor.forget(n); if (od) parts.push(od);
      const pa = parlor.forget(n); if (pa) parts.push(pa);
      const st = stories.forget(n); if (st) parts.push(st);
      const ac = achievements.forget(n); if (ac) parts.push(ac);
      levels.forget(n); achievements.save();
      const du = duels.forget(n); if (du) parts.push(du);
      const rp = rps.forget(n); if (rp) parts.push(rp);
      const ng = numbers.forget(n); if (ng) parts.push(ng);
      for (const g of [bingo, chain, streaks, titles, extras]) { const x = g.forget(n); if (x) parts.push(x); }
      const sj = jar.forget(n); if (sj) parts.push(sj);
      const po = polls.forget(n); if (po) parts.push(po);
      const wf = wtfw.forget(n); if (wf) parts.push(wf);
      blackjack.forget(n); // an open hand; the credits and stats go with the slots record
      const sl = slots.forget(n); if (sl) parts.push(sl);
      const tw = trivia.forgetWriter(n); if (tw) parts.push(tw);
      parts.push(...addons.all("forget", n));
      // who's been around, their last lines and any held achievement news go too
      let seen = false;
      for (const m of [recent, shownAs]) for (const per of m.values()) if (per.delete(n)) seen = true;
      for (const [c, l] of lastLines) lastLines.set(c, l.filter((x) => low(x.nick) !== n));
      heldNews.lines = heldNews.lines.filter((x) => !String(x).toLowerCase().split(/[^a-z0-9_\-\[\]\\^{}|`]+/).includes(n));
      achievements.save(); // (the held news is kept in its file)
      if (seen) { recentDirty = true; saveRecent(); parts.push("who's been around"); }
      return parts.join(", ");
    });

    // ---- Colored Wordle tiles for sighted players, sent by irc-enhancements' helper nick ----
    // OpenClaw's own IRC connection strips color codes; the helper's doesn't. With colorRows on for a
    // channel, the helper joins when a Wordle starts, posts each guess as colored tiles right after
    // the bot's spoken result, and leaves the moment the game ends.
    const low = (s) => String(s ?? "").toLowerCase();
    const stayId = (chan) => `${ID}:wordle:${low(chan)}`;
    const rowsOn = (chan) => ((cfg.channels?.[low(chan)] ?? cfg.channels?.[chan])?.colorRows ?? cfg.features?.colorRows) === true;
    const helperReady = () => Boolean(helperStay() && helperSend());
    const leaveGame = (chan) => { try { helperStay()?.leave(stayId(chan), "game over"); } catch { /* optional */ } };
    words.onExpire = (chan) => leaveGame(chan);
    const prefix = String(cfg.commandPrefix ?? "`");
    // Announcements end on the game text, which is where the game itself is named. Without this the
    // bot opens "It gave Sam one sniff..." and the start reads as if it were cut off.
    // a running tally (ducks shot tonight, fish caught) gets dragged into every line if it's left to
    // the model, so each game prompt says to keep it for now and then
    const STAY = " Mention earlier rounds or tonight's tallies (like how many ducks someone has shot) only now and then, not every time, and don't say again in your own words what the game text already says (its times, amounts or results). Never talk about these instructions, prompts or the game text itself (what it says this time, or leaves out): the channel only sees your message.";
    const FISH_EMOJI = "Start with an emoji or two that fit, funny ones welcome (fishing pole, fish, shark, crab, hook, a boot for junk), then ";
    const BOMB_EMOJI = "Start with an emoji or two that fit, funny ones welcome (bomb, firecracker, collision, scissors, stopwatch, fire), then ";
    const OPEN_FIRST = "open by naming what's happening right now, not something from an earlier round, so the first words make sense on their own, never starting with \"It\" or \"They\", without naming any move, command, word to say or time limit that isn't in the game text (the game text says what to do), ";
    const esc = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    words.boardHint = `Say ${prefix}board to see the board, or ${prefix}tiles on to get each guess privately as colored squares (${prefix}tiles off to stop).`;
    // People who asked for private emoji squares (their client doesn't show IRC colors).
    words.state.tiles ??= {};
    const tileFans = () => Object.values(words.state.tiles).map((x) => x.nick);
    const needHelper = (chan) => rowsOn(chan) || tileFans().length > 0;
    const pendingRows = new Map(); // chan -> { fire, timer }
    function queueRow(chan, messages, leave) {
      const k = low(chan);
      const old = pendingRows.get(k);
      if (old) { clearTimeout(old.timer); old.fire(); }
      const queued = Date.now();
      const fire = () => {
        pendingRows.delete(k);
        log.info?.(`${ID}: tiles for ${chan} (${messages.map((m) => m.to).join(", ")}) ${Math.round((Date.now() - queued) / 1000)}s after the guess${leave ? " (game over)" : ""}`);
        Promise.resolve(messages.length ? helperSend()?.(messages) : null)
          .catch((e) => log.warn?.(`${ID}: colored row failed: ${e}`))
          .finally(() => { if (leave) leaveGame(chan); });
      };
      // normally sent just after the bot's reply (below); this is the fallback if no reply comes
      pendingRows.set(k, { fire, timer: setTimeout(fire, 20_000) });
    }
    api.on("message_sending", (event, ctx) => {
      if (ctx?.channelId !== "irc") return;
      // the target can come with a prefix (like "irc:#chan"), so pick the channel name out of it
      const p = pendingRows.get(low(String(event.to ?? "").match(/[#&][^\s,:]+/)?.[0]));
      if (!p) return;
      clearTimeout(p.timer);
      p.timer = setTimeout(p.fire, 1500); // let the spoken result go first
    }, { priority: -10 });

    // ---- Shared game actions (used by the bot's tools and by the typed commands) ----
    trivia.cmd = prefix;
    words.cmd = prefix;
    function startWord(chan, kind, by) {
      if (chain.awake?.(chan)) return { ok: false, message: "Finish the word chain that's going first." };
      const r = words.start({ chan, kind, by });
      // the helper comes in for tiles while a Wordle runs (not awaited: the answer goes out at once)
      if (r.ok && words.game(chan)?.kind === "wordle" && needHelper(chan) && helperReady())
        helperStay().stay(stayId(chan), chan).catch((e) => log.warn?.(`${ID}: helper couldn't join for the game: ${e}`));
      return r;
    }
    function guessWord(chan, nick, guess) {
      const g = words.game(chan);
      const r = words.guess({ chan, nick, guess });
      if (r.won && g) extras.add(nick, `${g.kind}Wins`); // which word game, for the stats
      if (g?.kind === "wordle" && r.ok) {
        const w = String(guess ?? "").toLowerCase().trim().replace(/[.!?]+$/, "");
        const over = Boolean(r.won || r.lost);
        const n = r.won ? g.guesses.length + 1 : g.guesses.length;
        if (needHelper(chan) && helperReady()) {
          helperStay().touch(stayId(chan));
          queueRow(chan, [
            ...(rowsOn(chan) ? [{ to: chan, text: `${n} ${ircTiles(w, g.word)}` }] : []),
            ...tileFans().map((f) => ({ to: f, text: `${n} ${emojiRow(w, g.word)}`, notice: true })),
          ], over);
        } else if (over) leaveGame(chan);
      } else if (r.won || r.lost) leaveGame(chan);
      return r;
    }
    function stopWord(chan) {
      // a guess row still waiting goes out first, then the helper leaves
      const p = pendingRows.get(low(chan));
      if (p) { clearTimeout(p.timer); p.fire(); }
      leaveGame(chan);
      return words.giveUp(chan);
    }
    // The board for someone: emoji squares privately if they asked for squares, colored tiles in the
    // channel otherwise (both via the helper); emoji in the bot's own reply when there's no helper.
    async function showBoard(chan, nick) {
      const b = words.board(chan);
      if (!b.ok || !helperReady()) return { ...b, viaHelper: false };
      const msg = words.state.tiles[low(nick)]
        ? { to: nick, text: b.message, notice: true }
        : { to: chan, text: words.board(chan, { colors: true }).message };
      await helperSend()([msg]).catch((e) => log.warn?.(`${ID}: board via helper failed: ${e}`));
      return { ok: true, viaHelper: true, message: b.message };
    }
    function setTiles(chan, nick, want) {
      const k = low(nick), on = Boolean(words.state.tiles[k]);
      if (!want) return `${nick}: private squares are ${on ? "on" : "off"}. ${prefix}tiles ${on ? "off" : "on"} to switch.`;
      if (!helperReady()) return "Private squares need the helper nick, and it isn't set up here.";
      if (want === "on") words.state.tiles[k] = { nick }; else delete words.state.tiles[k];
      words.save();
      if (want === "on" && words.game(chan)?.kind === "wordle" && !helperStay().held(stayId(chan)))
        helperStay().stay(stayId(chan), chan).catch((e) => log.warn?.(`${ID}: helper couldn't join: ${e}`));
      return want === "on"
        ? `${nick}: squares on. Each Wordle guess will come to you privately as colored squares. ${prefix}tiles off to stop.`
        : `${nick}: squares off.`;
    }

    // ---- Typed commands: answered straight from the games, no model run ----
    // A prefix (default `) keeps them apart from guesses: BOARD, TILES and STOPS are all words.
    // `help is one short line; `help <game> gives that game's commands.
    // `help is grouped: `help lists the groups, `help games (or fun, outdoors...) lists what's in one,
    // `help ducks gives one thing's commands. Add-ons add to the groups (helpGames, helpCategory) or
    // bring a group of their own (helpCategories, with its own text).
    const CATEGORIES = {
      games: { title: "Games", list: ["trivia", "words (wordle, hangman, unscramble)", "madlib", "gtn", "chain", "bingo", "20q", "stories", "blackjack", "slots", "roulette", "bomb", "duel", "rps", "dice"] },
      outdoors: { title: "Outdoors", list: ["fish", "ducks", "snowball"] },
      fun: { title: "Fun", list: ["8ball", "wtfw", "jar"] },
      progress: { title: "Progress", list: ["achievements", "levels"], tail: ` ${"`"}scores shows a game's leaderboard.` },
    };
    const CATEGORY_ALIAS = { game: "games", play: "games", outside: "outdoors", outdoor: "outdoors", nature: "outdoors", silly: "fun", misc: "fun",
      stats: "progress", progression: "progress", xp: "progress", me: "you" };
    // (a let: add-ons join once they're loaded)
    let HELP = "";
    const categoryHelp = (k) => {
      const c = CATEGORIES[k];
      if (!c) return null;
      if (c.text) return c.text;
      return `${c.title}: ${c.list.join(", ")}. Say ${prefix}help and one for its commands, like ${prefix}help ${String(c.list[0]).split(" ")[0]}.${c.tail ?? ""}`;
    };
    const makeHelp = () => `Help is in groups: ${Object.keys(CATEGORIES).map((k) => `${prefix}help ${k}`).join(", ")}. ` +
      `Or ${prefix}help and a name, like ${prefix}help ducks. ${prefix}play starts a random game. Also ${prefix}status, ${prefix}stop and ${prefix}scores, or just ask me.`;
    HELP = makeHelp();
    const p_ = prefix;
    const HELP_FOR = {
      trivia: `${p_}trivia starts a question (add a category and/or easy, medium or hard, like ${p_}trivia history hard); answer with the letter. ` +
        `Add a time for a timed question, like ${p_}trivia 30 or ${p_}trivia history hard 2m: the clock starts once the question is out (no time, no clock). ${p_}hint for a 50/50 (once a question), ${p_}skip for the next one, ${p_}reveal for the answer, ${p_}stop to end it, ${p_}scores (or ${p_}scores week). ` +
        `Write your own, in a private message to me: ${p_}trivia add question | right answer | wrong | wrong | wrong. ${p_}trivia players asks one people wrote; ${p_}trivia lore asks one about the channel itself (when there are some); ${p_}trivia mine, ${p_}trivia remove 3, ${p_}trivia writers.`,
      words: `${p_}wordle, ${p_}hangman or ${p_}unscramble starts one; just type your guess. ${p_}hint, ${p_}stop, ${p_}status. For Wordle, ${p_}board shows the board, and ${p_}tiles on sends you each guess privately as coloured squares.`,
      madlib: `${p_}madlib starts one (optionally a story title); give a word when I ask. ${p_}skip a blank, ${p_}stop, ${p_}status.`,
      polls: `Ask me to start a poll; vote by number. ${p_}results, ${p_}close.`,
      snowball: `${p_}snowball nick throws one (or /me throws a snowball at nick). Get hit, and you have 30 seconds to throw it back: ${p_}snowball back, /me throws it back, or just say throw it back (or yellow back). ` +
        `${p_}snowball yellow nick, if you must. ${p_}throw nick a rock throws anything else (or /me throws a rock at nick). ${p_}snowstats for the weekly board, or ${p_}snowstats nick.`,
      duel: `${p_}duel nick challenges someone to a quick draw: they say accept, I call ready, steady, then DRAW, and the first to say draw (or bang) wins. Draw early and you shoot your own foot. Challenge me and I accept at once and draw a second or two after DRAW. Either of you can ${p_}stop a challenge before it's accepted. ` +
        `${p_}duel bomb nick is a bomb duel: take turns cutting wires by saying a colour; a dud hands it over, one wire defuses it (you win), and one sets it off (you lose). Wander off and it waits; either of you can cut. Challenges keep for days. ${p_}duelstats.`,
      bingo: `Channel bingo: ${p_}bingo deals one hidden card of 16 everyday phrases for the whole channel. Just chat; when someone says one, its square turns over quietly. ` +
        `A full row, column or diagonal and the channel wins together; the card stays until it's won. ${p_}bingo card shows what's found and the closest line, ${p_}bingo phrases lists them all, ${p_}bingo suggest a phrase. ` +
        `Owners: ${p_}bingo add, remove, accept or reject. Game commands and my own lines never count, and each person finds at most one square every few minutes. ` +
        `A win pays 10 slots credits to everyone on the line and 15 to the star (up to 50 a day).`,
      chain: `Word chain: ${p_}chain starts one (${p_}chain 30 for 30 seconds a word), alone or with others. Each word starts with the last letter of the one before; just type one word. ` +
        `No repeats, real words only, and take turns once two of you play. When nobody has a word it takes a rest, and ${p_}chain picks it up again, even days later. ${p_}chain stop, ${p_}chainstats.`,
      streak: `Playing any game on a day keeps your daily streak going, and every day played is worth a little XP. ${p_}streak, or ${p_}streak nick.`,
      title: `From level ${TITLE_LEVEL} you can pick your own title: ${p_}title and up to 30 characters (friendly, no links). ${p_}title off goes back to the usual one.`,
      birthday: `${p_}birthday March 14 adds yours (only if you want); on the day I'll say happy birthday once you're around. ${p_}birthday off removes it, ${p_}birthdays lists the next month's.`,
      gtn: `Guess the number. ${p_}gtn picks a number from 1 to 100 (${p_}gtn 1000 for a bigger range), and anyone guesses by typing a number: I say higher or lower, and what range is left. ` +
        `${p_}gtn warm (or ${p_}warmer) is warmer or colder instead, compared with the last guess. It waits for days if you wander off: ${p_}gtn 50 guesses in one that's waiting. ${p_}gtn stop gives up; ${p_}gtnstats, or ${p_}gtnstats nick. I don't know the number either until it's over.`,
      dice: `${p_}roll 2d6+3 rolls dice (${p_}roll d20, ${p_}roll 1-100 for a number; plain ${p_}roll is one six-sided die). ${p_}flip flips a coin.`,
      // a getter: add-ons may add symbols after this is made
      // (a setter turns it into a plain value, so an add-on's help or helpExtra for slots still works)
      set slots(v) { Object.defineProperty(this, "slots", { value: v, writable: true, enumerable: true, configurable: true }); },
      get slots() {
        return `${p_}slots pulls the lever for 5 credits (${p_}slots 20 bets 20, up to 50; ${p_}slots max). Credits are just for fun: everyone starts with 100, a lucky cast, a bingo win or an achievement adds a few, and if you go broke the house tops you up to 100 once a day. ` +
          `${slotPayRules()} Now and then the machine plays a trick that changes your next spin (it pays double, a free spin, a sticky or wobbly reel, or a cold machine that halves the winnings), and it says so right away. ` +
          `${p_}slots kick gives it a kick, once a day: sometimes it coughs up a few credits. Feeling crooked? ${p_}slots rig, once a day: get away with it and your next spin pays double; get caught and it's a fine and a cold machine. ${p_}slots credits (or ${p_}slots credits nick), ${p_}slots board.`;
      },
      blackjack: `${p_}bj deals a blackjack hand for 5 credits (${p_}bj 10 bets 10, up to 50; ${p_}bj max), from the same credits as ${p_}slots. ` +
        `Then ${p_}hit for another card, ${p_}stand to stop, or ${p_}double on a hard 9, 10 or 11 to double the bet for exactly one more card. ` +
        `Get closer to 21 than me without going over: aces are 1 or 11, faces 10. Blackjack pays 3 to 2, I hit a soft 17 and check for blackjack under an ace or a ten, and five cards without busting wins. ` +
        `A hand left alone for two minutes stands. Feeling crooked? ${p_}bj peek, once a hand: half the time you see my face-down card, half the time I catch you and the hand is forfeit. ${p_}bj hand shows yours, ${p_}bj board.`,
      wtfw: `${p_}wtfw and a place (a city, and its state or country) is the weather, the cheeky way: loud, sarcastic and a little rude (a mild swear, nothing crude), with real numbers in both kinds of units. A US ZIP code works too. It remembers your place (or ${p_}wtfw set place just to save it), so ${p_}wtfw alone does it again. ${p_}wtffw is the full explicit version: swearing, crude jokes and innuendo. ${cfg.wtfwSignature?.nick ? ` Add "${cfg.wtfwSignature.nick} style" (${p_}wtffw ${cfg.wtfwSignature.nick}, or ${p_}wtfw Fargo ${cfg.wtfwSignature.nick} style) to have it told the way ${cfg.wtfwSignature.nick} would.` : ""} ${p_}wtffs and a regular's nick is my impression of them doing the weather, made up on the spot from how they talk; or any style you can think of (${p_}wtffs pirate, ${p_}wtffs a tired dragon in Fargo). ${p_}wtfs is the cleaner one. ${p_}wtfw for nick (or ${p_}wtfw nick) does someone else's weather, if they've saved a place.`,
      "8ball": `${p_}8ball and a yes or no question asks the magic 8-ball, like ${p_}8ball will it snow tomorrow? ${p_}fortune cracks open a fortune cookie.`,
      rps: `Rock paper scissors. ${p_}rps rock (or paper, or scissors) plays me on the spot. ${p_}rps nick challenges someone: you both send me your throw in a private message (${p_}rps rock), so neither of you sees the other's, and I tell the channel who won. It keeps for 3 days. ${p_}rps stop (or ${p_}stop) calls it off; ${p_}rpsstats, or ${p_}rpsstats nick.`,
      jar: `Every cuss said in the channel goes in the swear jar, priced by how strong it is: 5 cents for a heck (or an elf swear, in December), 50 cents for an f-word, a dollar for the worst. ${p_}jar for the total and what it could buy, ${p_}jar me or ${p_}jar nick for one person, ${p_}jar top for the board, ${p_}jar words for the channel's favourites, ${p_}jar word shit for one word, ${p_}jar prices for the price list. ` +
        `${p_}jar spend buys the biggest thing the jar can afford (from $5): once a day each, owners any time. ${p_}jar receipts lists what's been bought and stolen. ` +
        `${p_}jar steal tries to swipe some (once an hour): get caught and you pay double back, and watch out for duck friends keeping watch. A clean getaway also pays a slots credit for every 5 cents (up to 50 a day). ` +
        `A whole day and 20 lines without cussing makes you a saint, and your next cuss is free. People who opted out of logging aren't counted.`,
      levels: `Everything you do in every game earns XP (achievements are worth ${25}, story scenes count too), and levels come with titles. ${p_}level, or ${p_}level nick; ${p_}levels for the top players.`,
      ducks: `When a duck shows up: ${p_}bang to shoot it, ${p_}befriend to make friends, or ${p_}hatchet (harder to land, worth 10 slots credits, and it can come back at you). ${p_}feed and a food makes it like you better, three bites each: everybody has a favorite, and food you're really carrying goes further. Bad food goes badly. In December some of them are reindeer (5 credits, or 25 for the one with the glowing nose; the elfed-up ones wobble). ${p_}duckstats; ${p_}duckart on gets you the ASCII duck privately. Owners: ${p_}ducks on or off, ${p_}ducks release.`,
      fish: `${p_}fish casts a line (once every 30 seconds). When it nibbles, say reel; a big one fights: slack when it runs, reel when it tires. ` +
        `A thief going for a catch, or a seagull eyeing the bait: anyone say shoo (a gull left alone holds a grudge). ${p_}fish nick tangles your lines: tug fast (I tug back too, if it's my line). ${p_}bait and one (${p_}bait alone lists them, or just say bait worms). ${p_}stop reels in a line nothing's biting. ` +
        `${p_}release lets your last catch go (it may come back bigger), ${p_}give nick fish (junk too: ${p_}give nick boot; ${p_}give nick last for the one you just caught, or just say "give it to nick"), ${p_}creel, ${p_}species, ${p_}fishtale for the one that got away, ${p_}fishstats, ${p_}fishboard. ` +
        `With what's in your creel: ${p_}eat boot, ${p_}cook salmon (then eat it, or give it away), ${p_}throw boot (out over the water, or ${p_}throw boot at nick; ${p_}throws for the records). ` +
        `A seagull after your catch: shoo it, or ${p_}cannon, ${p_}seltzer, ${p_}bribe it with something from your creel, throw a ${p_}hatchet, or ${p_}grab it with your bare hands (seagull roast!); ${p_}gullwar for the score. ${p_}inv shows everything you've got. ` +
        `${p_}tunes and a song, band or style (or "/me puts on some metal for the fish") sets the mood for your next cast: loud brings bigger, stranger things, mellow keeps the junk away, anything else is a party. ` +
        `Now and then a cast brings up a coin (5, 10, 25, or a rare 50-credit doubloon) for the slots wallet, up to 50 credits a day.`,
      achievements: `Achievements are earned across every game (defuse 10 bombs, land the legend, a week without cussing...) and announced in the channel; each one pays 10 slots credits. ${p_}achievements, or ${p_}achievements nick.`,
      bomb: `${p_}bomb nick hands someone a bomb with 20 seconds to two minutes on the clock; they cut wires by saying a colour (or ${p_}cut red). One wire defuses it, one sets it off, and the rest are tricks: duds, ones that speed the clock up or knock time off, and lucky ones that put time back on. Made friends with a duck? Now and then one waddles over and pecks out a dud for you. Hand it to me and I keep it and cut the wires myself. ${p_}bombstats. ` +
        `Hardcore: if an owner turns on ${p_}bomb hardcore for a channel, people who said ${p_}bomb kick on themselves get kicked when one goes off on them. Off by default, and nobody can turn it on for you.`,
      roulette: `${p_}roulette (or ${p_}rr) pulls the trigger; ${p_}rr nick slides the gun to someone else; ${p_}rspin (or ${p_}roulette spin) respins it. Sometimes the gun jams, the bullet misfires, or the cylinder slips and spins itself. ${p_}roulettestats.`,
      stories: `Ask me to start a story game: your character and an adventure, saved across sessions until it ends. Just play by talking to me; your character is yours. ` +
        `Dice are your call: ${p_}rules story, light or crunchy; ${p_}reroll, ${p_}luck, ${p_}track gold 40, ${p_}recap, ${p_}rename New Title. Ask me how story games work for the rest.`,
      "20q": `${p_}20q starts 20 Questions (or ${p_}20q animal, food, thing, vehicle or place); ask yes or no questions, then guess. ${p_}20q stop reveals it, ${p_}20q scores.`,
    };
    // the whole story game guide, for game_help (the bot explains it in its own words)
    const STORY_GUIDE = `Story games (no typed command starts one: people just ask you in plain words): someone asks to start one, with their character (name, build, skills, gear, quirks), how it can end (dies, gets rich, wins a kingdom...) and the world, or asks for ideas. ` +
      "Then they play just by talking: they say what their character does, and the bot plays the world and everyone else. Their character is theirs: the bot never decides what it does, says, thinks or feels. " +
      `Everything is saved: the character sheet, a story card for each person, place or faction that matters, settled facts, a running summary and a line per scene, so it picks up days later; ${p_}recap gives a "previously on". ` +
      `Rules are a dial the player sets per story (${p_}rules shows it): story, pure story with no dice (the default); light, two six-sided dice only on risky, uncertain moments (10 or more is a success, 7 to 9 a success at a cost, 6 or less a miss that changes the situation but never stops the story; routine things the character is good at just work); ` +
      `crunchy, rolls for anything risky and tracked numbers kept up. Luck: a few points a session (3 by default, ${p_}rules luck 5 to change it): ${p_}reroll rerolls the last roll, ${p_}luck makes it just work. ` +
      `Tracking is only what the player wants counted: ${p_}track gold 40, ${p_}track gold +5, ${p_}track health 10 end 0 Varrow dies (an ending the bot offers when it's reached, never forces), ${p_}track darts off, ${p_}track to list. ` +
      "In light and crunchy the bot can also ask an oracle yes or no questions about the world (is the guard asleep?), which can throw in surprises; it never decides what a character does. " +
      `Several players can share a story; whoever started it owns it, and can rename it (${p_}rename New Title), add or remove players, hand it on, or reopen it after it ends. Anyone can leave a story. ${p_}forget removes a person's stories along with their other saved data.`;
    const HELP_ALIAS = { wtffw: "wtfw", wtffs: "wtfw", wtfs: "wtfw", bj: "blackjack", bjstats: "blackjack", hit: "blackjack", stand: "blackjack", double: "blackjack", twentyone: "blackjack", slot: "slots", slotstats: "slots", slotmachine: "slots", jackpot: "slots", wordchain: "chain", chainstats: "chain", streaks: "streak", birthdays: "birthday", bday: "birthday", number: "gtn", numbers: "gtn", guess: "gtn", hilo: "gtn", warmer: "gtn", hotcold: "gtn", gtnstats: "gtn", guessthenumber: "gtn", roll: "dice", flip: "dice", coin: "dice", coinflip: "dice", eightball: "8ball", magic8ball: "8ball", fortune: "8ball", cookie: "8ball", fortunecookie: "8ball", rock: "rps", paper: "rps", scissors: "rps", roshambo: "rps", rockpaperscissors: "rps", rpsstats: "rps", wordle: "words", hangman: "words", unscramble: "words", word: "words", wordgames: "words", madlibs: "madlib", poll: "polls",
      snow: "snowball", snowballs: "snowball", hatchet: "ducks", feed: "ducks", axe: "ducks", reindeer: "ducks", tunes: "fish", fishtunes: "fish", duck: "ducks", bang: "ducks", befriend: "ducks", fishing: "fish", reel: "fish", slack: "fish", bait: "fish", creel: "fish", release: "fish", tug: "fish", shoo: "fish", species: "fish", gift: "fish", fishtale: "fish", tale: "fish", eat: "fish", cook: "fish", cannon: "fish", seltzer: "fish", bribe: "fish", grab: "fish", gullwar: "fish", inv: "fish", inventory: "fish", throws: "fish", bombs: "bomb", cut: "bomb",
      duels: "duel", duelstats: "duel", draw: "duel", quickdraw: "duel", swearjar: "jar", swear: "jar", level: "levels", xp: "levels", rr: "roulette", story: "stories", campaign: "stories", campaigns: "stories", adventure: "stories", rpg: "stories", "20": "20q", twentyq: "20q", badges: "achievements", achievement: "achievements", twenty: "20q", questions: "20q" };
    // Every game's stats in one shape (lib/stats.js), written to stats.json each minute for the stats
    // site and anything else that wants them; the help text rides along for the site's commands page.
    const statsHelp = () => ({ prefix, help: HELP, categories: Object.fromEntries(Object.entries(CATEGORIES).map(([k, c]) => [k, { title: c.title, list: c.list, text: c.text }])), games: HELP_FOR, storyGuide: STORY_GUIDE });
    const announce = (chan, lines) => { if (lines.length && chan) Promise.resolve(helperSend()?.(lines.map((text) => ({ to: chan, text })))).catch((e) => log.warn?.(`${ID}: post failed: ${e}`)); };
    // and achievements: worked out from the same stats; new ones are announced in the main channel, in the bot's voice (voiceAnnounce)
    const ACH_PAY = 10;
    const JAR_CENTS_PER_CREDIT = 5;
    const saveStats = () => {
      try {
        const fresh = achievements.check(buildStats(dir, { achievements: achievements.export() }));
        jar.save();
        const s = writeStats(dir, { help: statsHelp(), achievements: achievements.export() });
        const lv = levels.check(s.levels ?? []);
        if (lv.changed) achievements.save();
        const home = cfg.defaultChannel;
        // each one announced pays 10 credits into the slots wallet (old ones recorded quietly don't)
        const pays = home && featureOn(cfg, home, "slots") && featureOn(cfg, home, "achievements");
        const lines = fresh.map((x) => {
          const got = pays ? slots.bonus(x.nick, "achievement", ACH_PAY * x.list.length) : 0;
          return `${announceLine(x)}${got ? ` That's ${got} credits for the slots wallet.` : ""}`;
        });
        if (home && featureOn(cfg, home, "achievements"))
          voiceAnnounce(home, [...lines, ...lv.ups.slice(0, 5).map(levelUpLine)]);
      } catch (e) { log.warn?.(`${ID}: couldn't write stats.json: ${e}`); }
    };
    const statsKey = Symbol.for(`openclaw.${ID}.stats`);
    if (globalThis[statsKey]) clearInterval(globalThis[statsKey]);
    globalThis[statsKey] = setInterval(saveStats, 60_000);
    globalThis[statsKey].unref?.();
    setTimeout(saveStats, 2_000).unref?.();
    const helpFor = (topic) => {
      const k = String(topic ?? "").toLowerCase().replace(/^\W+/, "").split(/\s+/)[0];
      const cat = categoryHelp(CATEGORY_ALIAS[k] ?? k);
      if (cat) return cat;
      const hit = HELP_FOR[HELP_ALIAS[k] ?? k];
      if (hit || k.length < 4) return hit ?? HELP;
      // a topic one letter off ("help snowbal", "help fsih") from exactly one: that one
      const near = [...new Set([...Object.keys(HELP_FOR), ...Object.keys(HELP_ALIAS)].filter((t) => t.length >= 4 && editDistance(t, k) === 1).map((t) => HELP_ALIAS[t] ?? t))];
      return near.length === 1 ? HELP_FOR[near[0]] : HELP;
    };
    // stray punctuation right after the name ("`bang]", "`stop.") is a slip, not part of it
    const cmdRe = new RegExp(`^\\s*${esc}([a-z0-9]+)[\\]\\[\\\\)}>.,!?:;]*(?:\\s+(.*?))?\\s*$`, "i");
    const placeOf = (chan, nick) => (/^[#&]/.test(String(chan ?? "")) ? {} : { private: true, nick });
    // When someone last ran a game command in each channel: the bot's things that turn up on their own
    // (ducks, an add-on's wild things) wait while a game is going on, so two never land on top of each other.
    const lastGameCmd = new Map(); // chan -> ms
    const lastDing = new Map(); // chan -> ms, the swear jar's last ding
    const jarAsked = new Map(); // chan -> when the jar was last asked something
    function channelBusy(chan) {
      const k = low(chan);
      return Boolean(parlor.bomb.get(chan) || addons.first("busy", chan) || duels.awake(chan) || numbers.awake(chan) || chain.awake(chan) || triviaClocks.has(k) || outdoor.ducks.here(chan) || outdoor.fish.waiting(chan) ||
        (relayed.get(k) ?? []).length || Date.now() - (lastGameCmd.get(k) ?? 0) < 45_000);
    }
    // a typed command one letter off ("`fsih", "`snowbal") is taken as the one it's closest to, and
    // the answer says so, so nobody's left wondering what happened
    // replies chat-games sends out itself (no model run): nothing to restore in them, and they must
    // never take a waiting announcement's game text (a `help reply turned into achievement news)
    const directOut = new Map();
    const isDirectOut = (chan, text) => {
      const k = low(chan), list = (directOut.get(k) ?? []).filter((x) => Date.now() - x.at < 30_000);
      const i = list.findIndex((x) => x.text === String(text ?? "").trim());
      if (i >= 0) list.splice(i, 1);
      if (list.length) directOut.set(k, list); else directOut.delete(k);
      return i >= 0;
    };
    async function command(line) {
      const r = await commandTypo(line);
      if (r && typeof r === "object" && typeof r.reply === "string" && r.reply.trim()) {
        const k = low(line.chan);
        directOut.set(k, [...(directOut.get(k) ?? []), { text: r.reply.trim(), at: Date.now() }].slice(-6));
      }
      return r;
    }
    async function commandTypo(line) {
      const typo = {};
      const r = await commandOnce(line, typo);
      // a nick one letter off from exactly one person who's around ("`bomb store" for storm): use them
      const miss = typeof r?.reply === "string" && /^(\S+) hasn't said anything here lately\b/.exec(r.reply);
      if (miss && /^[#&]/.test(String(line.chan)) && miss[1].length >= 3) {
        const w = low(miss[1]);
        const near = [...new Set(aroundFor(line.chan, 30 * 60_000).filter((n) => low(n) !== low(line.nick) && editDistance(low(n), w) === 1))];
        const esc = miss[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (near.length === 1 && new RegExp(`(^|\\s)${esc}(?=\\s|$)`, "i").test(line.text)) {
          const again = await commandOnce({ ...line, text: line.text.replace(new RegExp(`(^|\\s)${esc}(?=\\s|$)`, "i"), `$1${near[0]}`) }, typo);
          if (again && typeof again.reply === "string" && !/hasn't said anything here lately/.test(again.reply)) {
            log.info?.(`${ID}: took ${miss[1]} as ${near[0]}`);
            const pre = typo.to ? `(Taking ${prefix}${typo.from} as ${prefix}${typo.to}, and ${miss[1]} as ${near[0]}.)` : `(Taking ${miss[1]} as ${near[0]}.)`;
            return { ...again, reply: `${pre} ${again.reply}` };
          }
          if (again && typeof again === "string") return `${again} Also say, briefly, that you took ${miss[1]} as ${near[0]}.`;
          if (again && typeof again === "object" && typeof again.reply !== "string") return again;
        }
      }
      if (!r || !typo.to) return r;
      log.info?.(`${ID}: took ${prefix}${typo.from} as ${prefix}${typo.to}`);
      const note = `(Taking ${prefix}${typo.from} as ${prefix}${typo.to}.)`;
      if (typeof r === "string") return `${r} Also say, briefly, that you took their ${prefix}${typo.from} as ${prefix}${typo.to}.`;
      if (typeof r.reply === "string") return { ...r, reply: `${note} ${r.reply}` };
      return r;
    }
    // Now and then, when a hidden extra could be played right now (bang for a seagull, or something an
    // add-on hides), the bot may drop a sly, sideways hint. Never the command itself, at most one every
    // 20 minutes in a channel, and only about a third of the times it could.
    const eggAt = new Map();
    const RETELL = "Tell it entirely in your own words and your usual voice, as the host who just watched it happen: don't copy that sentence. " +
      "Keep every name, every number (as digits) and any command in it exactly, don't change how it came out, and add no other numbers or results. Say 'they' for anyone whose pronouns you don't know.";
    const eggHint = (c) => {
      if (!/^[#&]/.test(String(c)) || Date.now() - (eggAt.get(low(c)) ?? 0) < 20 * 60_000 || Math.random() > 0.35) return "";
      const h = outdoor.fish.gullHere(c)
        ? "a seagull is hanging about. If it fits, you may slip in a sly, sideways hint that some folks deal with gulls a lot more noisily than shooing"
        : addons.first("eggHint", c) ?? "";
      if (!h) return "";
      eggAt.set(low(c), Date.now());
      return ` (Just between us, and optional: ${h}. Never name a command or say how to do it, keep it a wink.)`;
    };
    let myNick = cfg.botNick ?? ""; // what the bot's called right now
    async function commandOnce({ chan, nick, senderId, text, botNick }, typo = {}) {
      if (botNick) myNick = botNick;
      const m = cmdRe.exec(text);
      if (!m) return null;
      let name = m[1].toLowerCase();
      let arg = String(m[2] ?? "").trim().toLowerCase();
      name = ALIASES[name] ?? name;
      // a near miss: one letter off from exactly one command (but a live bomb's or duel's wire colour
      // is that, not a typo: "`black" while holding the bomb cuts the black wire, not `slack)
      const liveWires = [...(parlor.bomb.isArmed(chan) ? parlor.bomb.get(chan)?.wires ?? [] : []), ...(duels.get?.(chan)?.wires ?? [])];
      // commands other plugins add (a private plugin's own `command, say): globalThis[Symbol.for("openclaw.chat-games.extraCommands")],
      // a Map of name -> { run(c), help }; run gets { name, arg, rawArg, chan, nick, senderId, inChan, owner, botNick, prefix }
      // and returns { reply } to post as is, a string for the bot to answer, or null
      const extra = globalThis[EXTRA_COMMANDS] instanceof Map ? globalThis[EXTRA_COMMANDS] : new Map();
      if (!KNOWN.has(name) && !extra.has(name) && name.length === 3 && editDistance(name, "reel") === 1 && outdoor.fish.waiting?.(chan)) name = "reel";
      if (name === "jarsteal") { name = "jar"; arg = "steal"; }
      if (!KNOWN.has(name) && !extra.has(name) && name.length >= 4 && !liveWires.includes(name)) {
        const near = [...KNOWN, ...extra.keys()].filter((k) => k.length >= 4 && editDistance(k, name) === 1);
        if (near.length === 1) { typo.from = name; typo.to = near[0]; name = near[0]; }
      }
      if (!KNOWN.has(name) && extra.has(name)) {
        const r = await extra.get(name).run({ name, arg, rawArg: String(m[2] ?? "").trim(), chan, nick, senderId, inChan: /^[#&]/.test(String(chan)),
          owner: owners.map(low).includes(low(senderId)), botNick, prefix });
        if (r != null) return r;
      }
      if (KNOWN.has(name) && /^[#&]/.test(String(chan))) lastGameCmd.set(low(chan), Date.now());
      // looking something up (`fish stats, `slots credits, `bj board, `hit with no hand) isn't playing
      const infoOnly = /^(?:stats|scores|score|board|top|help|rules|how|credits?|balance|bank|money|hand|cards)$/.test(arg.split(/\s+/)[0]) ||
        (["hit", "stand", "double"].includes(name) && !blackjack.hand(nick));
      if (KNOWN.has(name) && !NOT_PLAY.has(name) && !infoOnly) played(nick);
      const rawArg = String(m[2] ?? "").trim();
      const on = (f) => featureOn(cfg, chan, f);
      const inChan = /^[#&]/.test(String(chan));
      const owner = owners.map(low).includes(low(senderId));
      // The command has already run (instantly and exactly). The bot, as host, announces the
      // result in its own voice; the game text is checked on the way out (restoreGameText), so
      // whatever it adds, the facts match. cfg.commandVoice: false answers straight from the game.
      // a fishing result in the bot's voice; with voicing off it goes out plainly, so a thief's or a
      // tangle's clock starts right away (plain replies aren't seen on the way out)
      const fishSay = (c, r) => {
        const out = say(r);
        if (typeof out === "object" && out?.reply) outdoor.fish.arm(c, out.reply);
        return out;
      };
      // told freely (checked by lib/ownwords.js) or word for word? Freely for plain results; word for
      // word for anything with a clock, a pattern, a list or rules in it. An add-on says ownWords: true.
      const ownWords = (r, t) => cfg.ownWords !== false && t.length <= 280 && !outdoor.fish.waiting(chan) && !/waits for a bite|^Fish on\b|_ |\bA\) |trivia question/.test(t) &&
        (r?.ownWords ?? (OWN_WORDS.has(name) && !infoOnly && r?.ok !== false));
      const say = (r) => {
        const msg = String(r.message ?? r);
        if (cfg.commandVoice === false || !inChan) return { reply: msg }; // (privately, the game answers itself)
        const free = ownWords(r, msg);
        rememberRelay(chan, msg, undefined, free ? { names: [nick], you: nick, extra: r.must } : null);
        ensureSent(chan, msg, 25_000); // no reply carried it: it goes out plainly (and a late reply is dropped)
        if (free) return `[game command] ${nick} typed ${prefix}${name}${arg ? ` ${arg}` : ""}, and it's already done; don't call a game tool for it. ${r.hint ? `${r.hint} ` : ""}` +
          `What happened: "${msg}" ${RETELL} All in one message under 350 characters.${eggHint(chan)}`;
        return `[game command] ${nick} typed ${prefix}${name}${arg ? ` ${arg}` : ""}, and it's already done; don't call a game tool for it. ${r.hint ? `${r.hint} ` : ""}` +
          `Announce it as the host: this game text word for word, plus one short sentence of your own in your usual voice that adds no facts or numbers of its own, ` +
          `all in one message${msg.length > 280 ? " (the game text is long, so keep your part to a few words)" : " under 350 characters"}: "${msg}"${eggHint(chan)}`;
      };
      // Told in the bot's own words around fixed facts (duck results): it describes what happened.
      const tell = (r, lines = "all in one message under 350 characters") => {
        if (r.quiet) return { reply: r.message };
        if (!r.facts) return say(r);
        if (cfg.commandVoice === false || !inChan) return { reply: r.message ?? r.facts };
        const free = ownWords(r, r.facts);
        rememberRelay(chan, r.facts, undefined, free ? { names: [nick], you: nick, extra: r.must, bit: r.bit } : null);
        ensureSent(chan, r.facts, 25_000, r.message ? { plain: r.message } : {}); // she said nothing: it goes out plainly
        // a bit: nothing was typed or won, they said a line and this is the comeback
        if (free && r.bit) return `[a bit] ${nick} just said a line that sets you off. Don't call any tools, and don't mention tools or commands being typed. ${r.hint ?? ""} ` +
          `What happens: "${r.facts}" Play it out in your own words and your usual voice, ${lines}. Name anybody else who's in it, ${r.facts.includes(prefix) ? `keep the commands in it exactly as written (with the ${prefix}), ` : "with no commands and nothing in code marks, "}say nothing about where anybody lives, ` +
          `and make up whatever else is funny.${botNick ? ` You're ${botNick}: say I and me, never your own name.` : ""} Say 'they' for anyone whose pronouns you don't know.`;
        if (free) return `[game command] ${nick} typed ${prefix}${name}, and it's already done; don't call a game tool for it. ${r.hint ?? ""} ` +
          `What happened: "${r.facts}" ${RETELL} Tell it ${lines}.${eggHint(chan)}`;
        return `[game command] ${nick} typed ${prefix}${name}, and it's already done; don't call a game tool for it. ${r.hint ?? ""} ` +
          `Tell it in your own voice, ${lines}, and include this word for word: "${r.facts}"${eggHint(chan)}`;
      };
      const held = parlor.bomb.isArmed(chan) ? parlor.bomb.get(chan) : null;
      if (held && held.wires.includes(name) && low(held.target) === low(nick) && on("bomb"))
        return bombResult(chan, parlor.bomb.cut({ chan, nick, color: name }), tell);
      if (duels.role(chan, nick) === "cutting" && duels.get(chan).wires.includes(name)) return duelResult(chan, duels.cut({ chan, nick, color: name }), say);
      if (inChan) addons.all("seen", { chan, nick }); // playing by command counts as being here
      // an add-on's command (one may also take a built-in name, like bang, when it has something to
      // say; null hands it on). A duel's draw always comes first.
      if (!(duels.role(chan, nick) === "drawing" && ["bang", "shoot", "fire", "draw"].includes(name))) {
        const r = addons.command(name, { name, arg, rawArg, chan, nick, senderId, inChan, owner, botNick, on, say, tell, typed: text });
        if (r != null) return r;
      }
      switch (name) {
        case "rspin": return on("roulette") ? tell(parlor.roulette.spin(chan, nick)) : null;
        case "help": case "games": case "commands": { const h = helpFor(name === "games" && !arg ? "games" : arg); return { reply: h }; }
        case "trivia": {
          if (!on("trivia")) return say("Trivia is off here.");
          if (/^(?:stop|end|quit|giveup|give\s+up|cancel|off)$/.test(arg)) {
            if (!trivia.openIn?.(chan)) return { reply: "There's no trivia question open here." };
            stopTriviaClock(chan);
            return say(`Trivia stopped. ${trivia.reveal(chan).message.replace(/^Nobody got it\. /, "")}`);
          }
          const dm = !/^[#&]/.test(String(chan));
          if (/^(?:add|submit|write)\b/.test(arg)) {
            // only in private: the answer is in the line
            if (!dm) return { reply: `${nick}: send that to me in a private message, so nobody sees the answer. Your line is right there in the channel, though, so best write a different question.` };
            return { reply: trivia.submit({ nick, text: rawArg.replace(/^\S+\s*/, "") }).message };
          }
          if (/^(?:mine|my)\b/.test(arg)) return dm ? { reply: trivia.myQuestions(nick).message } : { reply: `${nick}: I'll list your questions in a private message: say ${prefix}trivia mine to me there.` };
          if (/^(?:remove|delete|drop)\s+\d+$/.test(arg)) return { reply: trivia.removeQuestion({ id: arg.split(/\s+/)[1], nick, owner }).message };
          if (/^(?:writers|authors)$/.test(arg)) return say(trivia.writers());
          // a time anywhere ("30", "45s", "2m", "90 seconds") puts the question on a clock
          const tc = clockOf(arg);
          if (tc?.bad) return { reply: tc.bad };
          const rest = tc ? arg.replace(tc.match, " ").trim() : arg;
          const difficulty = ["easy", "medium", "hard"].find((d) => rest.split(/\s+/).includes(d));
          const category = rest.split(/\s+/).filter((w) => w && w !== difficulty).join(" ");
          return say(timedTrivia(chan, await trivia.ask({ category, difficulty, chan }), tc?.ms));
        }
        case "skip": case "next": {
          if (on("madlibs") && madlibs.game(chan)) return say(madlibs.skip(chan)); // skip this blank
          if (!on("trivia")) return null;
          if (words.game(chan) && !trivia.openIn?.(chan)) return { reply: `There's a word game on, and it has nothing to skip: ${prefix}stop ends it.` };
          // a timed round stays timed (or `skip 20 changes the time)
          const tc = clockOf(arg);
          if (tc?.bad) return { reply: tc.bad };
          const keep = tc?.ms ?? triviaClocks.get(low(chan))?.ms;
          stopTriviaClock(chan);
          return say(timedTrivia(chan, await trivia.ask({ skip: true, chan }), keep));
        }
        case "madlib": case "madlibs": return on("madlibs") ? say(madlibs.start({ chan, by: nick, title: arg })) : null;
        case "reveal": if (!on("trivia")) return null; stopTriviaClock(chan); return say(trivia.reveal(chan));
        case "wordle": case "hangman": case "unscramble":
          if (on("wordGames") && /^(?:stop|end|quit|giveup|give\s+up|cancel|off)$/.test(arg)) return words.game(chan)?.kind === name ? say(stopWord(chan)) : { reply: `There's no ${name} going here.` };
          if (on("wordGames") && /^(?:stats|scores|score|board)$/.test(arg)) return say(words.scores());
          return on("wordGames") ? say(startWord(chan, name, nick)) : null;
        case "hint": case "5050": case "fifty":
          if (on("trivia") && trivia.openIn?.(chan) && !(on("wordGames") && words.game(chan))) return say(trivia.hint(chan));
          return on("wordGames") ? say(words.hint(chan)) : null;
        case "stop": case "giveup": {
          if (words.game(chan)) return say(stopWord(chan));
          if (madlibs.game(chan)) return say(madlibs.stop(chan));
          if (trivia.openIn?.(chan)) stopTriviaClock(chan);
          if (trivia.openIn?.(chan)) return say(`Trivia stopped. ${trivia.reveal(chan).message.replace(/^Nobody got it\. /, "")}`);
          if (parlor.twentyq.awake(chan)) return say(parlor.twentyq.stop(chan)); // (one that's only waiting has its own stop)
          if (numbers.awake(chan)) return say(numbers.stop(chan, nick));
          if (chain.awake(chan)) return say(chain.stop(chan, nick));
          // the rest: only what's yours to call off
          // (one at a time: calling off a match leaves your fishing line in)
          for (const [f, ok] of [[() => rps.cancel(chan, nick), on("rps")], [() => duels.cancel(chan, nick), on("duels")], [() => outdoor.fish.stopLine(chan, nick), on("fishing")]]) {
            const r = ok && f();
            if (r) return r.ok ? say(r) : { reply: r.message };
          }
          if (on("bingo") && bingo.get(chan) && !rawArg) { const r = bingo.stop(chan, nick, owner); if (r) return r.ok ? say(r) : { reply: r.message }; }
          if (parlor.bomb.get(chan)) return { reply: "That one can't be stopped: it's in somebody's hands. Deal with it!" };
          { const why = addons.first("stopBlock", chan); if (why) return { reply: String(why) }; }
          if (outdoor.ducks.here(chan)) return { reply: "The duck leaves when it's ready. Shoot it or befriend it." };
          return say("No game is running.");
        }
        case "status": {
          const parts = [];
          if (words.game(chan)) parts.push(words.status(chan).message);
          if (madlibs.game(chan)) parts.push(madlibs.status(chan).message);
          const t = trivia.status?.(chan);
          if (t) parts.push(t);
          if (polls.open(chan)) parts.push(polls.results(chan).message);
          if (parlor.twentyq.game(chan)) parts.push(parlor.twentyq.status(chan).message);
          if (numbers.get(chan)) parts.push(numbers.status(chan));
          if (chain.get(chan)) parts.push(`Word chain: next word starts with ${chain.get(chan).letter.toUpperCase()}.`);
          const bo = parlor.bomb.get(chan);
          if (bo) parts.push(`${bo.target} is holding a bomb.`);
          parts.push(...addons.all("status", chan));
          const du = duels.get(chan);
          if (du) parts.push(du.stage === "invite" ? `${du.a} has challenged ${du.b} to a ${du.kind === "bomb" ? "bomb duel" : "duel"}.` : `${du.a} and ${du.b} are in a ${du.kind === "bomb" ? "bomb duel" : "duel"}.`);
          const rp = rps.get(chan);
          if (rp) parts.push(`${rp.a} and ${rp.b} are playing rock paper scissors.`);
          if (bingo.get(chan)) parts.push(bingo.card(chan).message);
          const vis = outdoor.ducks.out(chan); if (vis) parts.push(`${vis.what[0].toUpperCase()}${vis.what.slice(1)} is here.`);
          const fs_ = outdoor.fish.status(chan);
          if (fs_) parts.push(fs_);
          const rr_ = on("roulette") ? parlor.roulette.status(chan) : "";
          if (rr_) parts.push(rr_);
          return say(parts.join(" ") || `Nothing running. ${prefix}help for games.`);
        }
        case "scores": case "score": {
          const week = arg.startsWith("week");
          const t = trivia.scores({ period: week ? "week" : "all" }).message;
          // "All-time: ..." -> "Trivia all-time: ...", so the two lists can't be confused
          return say(`${/^(All-time|This week)/.test(t) ? `Trivia ${t[0].toLowerCase()}${t.slice(1)}` : t} ${words.scores().message}`);
        }
        case "board": {
          if (!on("wordGames")) return null;
          const b = await showBoard(chan, nick);
          return b.viaHelper ? { silent: true } : say(b);
        }
        case "tiles": return on("wordGames") ? say(setTiles(chan, nick, ["on", "off"].includes(arg) ? arg : "")) : null;
        case "results": return on("polls") ? say(polls.open(chan) ? polls.results(chan) : "No poll is running.") : null;
        case "close": return on("polls") ? say(polls.close({ chan, nick, isAdmin: owner })) : null;
        // ---- outdoor games: snowballs and fishing are announced by the bot; ducks are instant ----
        case "snowball": case "snow": case "throwback": {
          if (!on("snowball")) return null;
          if (["stats", "scores", "board"].includes(arg)) return say(outdoor.snow.stats());
          const yellow = /\byellow\b/i.test(rawArg);
          const rest = rawArg.replace(/\byellow\b/i, "").replace(/^\s*(?:at\s+)?/i, "").trim();
          // "back" (or nothing, right after you were hit): at whoever just hit you
          const back = name === "throwback" || /^(?:it\s+)?back$/i.test(rest) || (!rest && outdoor.snow.canThrowBack(nick));
          const aim = rest.split(/\s+/)[0].replace(/^@/, "");
          if (!back && aim && !inChan) return { reply: "Snowballs fly in the channel, not in private messages." };
          if (!back && aim && !/^(?:me|myself)$/i.test(aim) && ![nick, botNick].some((x) => low(x) === low(aim)) && (!inRoom(chan, aim) || optedOut(aim)))
            return { reply: `${aim} hasn't said anything here lately.` };
          // an add-on may have something nasty to pack into it ({ what, used() })
          const boost = addons.first("snowball", chan, nick);
          const curdled = boost ? { what: boost.what } : false;
          const r = back ? outdoor.snow.throwBack({ from: nick, botNick, yellow, curdled })
            : outdoor.snow.throw({ from: nick, target: aim, botNick, yellow, curdled });
          if (r.curdled && r.ok && !r.quiet) { try { boost.used?.(); } catch { /* the add-on's */ } extras.add(nick, "curdled"); }
          return r.quiet ? { reply: r.message } : say(r);
        }
        case "throw": case "chuck": case "lob": case "hurl": case "fling": {
          // `throw nick a rock: anything that isn't a snowball (`throw nick with no thing is a snowball)
          // something from the creel ("throw boot", "throw boot at nick", "throw nick boot"): the fishing throw
          if (on("fishing") && inChan && rawArg.trim()) {
            const f = outdoor.fish, opts = { present: (t) => inRoom(chan, t) && !optedOut(t), botNick };
            let m = /^(.+?)\s+at\s+@?(\S+)$/i.exec(rawArg.trim());
            if (m && f.find(nick, m[1])) return say(f.throwIt(nick, m[1], m[2], opts));
            m = /^@?(\S+)\s+(.+)$/.exec(rawArg.trim());
            if (m && present(chan, m[1]) && f.find(nick, m[2]) && !/snow\s*ball/i.test(m[2])) return say(f.throwIt(nick, m[2], m[1], opts));
            if (!/snow\s*ball/i.test(rawArg) && f.find(nick, rawArg) && !present(chan, rawArg.trim().split(/\s+/)[0])) return say(f.throwIt(nick, rawArg, "", opts));
          }
          if (!on("snowball")) return null;
          const [who_, ...thing] = rawArg.replace(/^(?:at\s+)?@?/i, "").split(/\s+/);
          // "throw pizza at sam" with no pizza: about the pizza, not about someone called pizza
          { const m = /^(?:a\s+|an\s+|the\s+|my\s+)?(.+?)\s+(?:at\s+)?@?(\S+)$/i.exec(rawArg.trim());
            if (name === "throw" && m && !/snow\s*ball/i.test(m[1]) && present(chan, m[2]) && !present(chan, m[1])) return { reply: `You haven't got ${/^(?:it|that|this)$/i.test(m[1]) ? "anything" : `any ${m[1].slice(0, 40)}`} to throw, ${nick}.` }; }
          if (/^(?:it\s+)?back$/i.test(rawArg.trim())) { const r = outdoor.snow.throwBack({ from: nick, botNick }); return r.quiet ? { reply: r.message } : say(r); }
          const t = thing.join(" ").replace(/^(?:a|an|the|some)\s+/i, (x) => x.toLowerCase());
          const isSnow = !t || /^(?:a\s+|another\s+)?(yellow\s+)?snow\s*balls?$/i.test(t);
          if (!inChan) return { reply: "Throwing things happens in the channel, not in private messages." };
          if (low(who_) !== low(botNick) && low(who_) !== low(nick) && !/^(?:me|myself)$/i.test(who_) && (!inRoom(chan, who_) || optedOut(who_))) return { reply: `${who_} hasn't said anything here lately.` };
          const r = outdoor.snow.throw({ from: nick, target: who_, botNick, thing: isSnow ? "" : (/^(?:a|an|the|some|my|his|her|their)\s/i.test(t) ? t : `a ${t}`), yellow: /yellow/i.test(t) });
          return r.quiet ? { reply: r.message } : say(r);
        }
        case "snowstats": case "snowscores": return on("snowball") ? say(outdoor.snow.stats(rawArg)) : null;
        case "ducks": case "duck": {
          if (!on("ducks")) return null;
          if (arg === "on" || arg === "off") {
            if (!owner) return { reply: `${nick}: only the channel's owners can switch ducks ${arg}.` };
            return say(outdoor.ducks.toggle(chan, arg, nick));
          }
          if (["stats", "scores", "board"].includes(arg)) return say(outdoor.ducks.stats());
          if (arg === "release" || arg === "now") {
            if (!owner) return { reply: `${nick}: only the channel's owners can call a duck in.` };
            const r = outdoor.ducks.release(chan);
            if (!r.ok) return { reply: r.message };
            watchDuck(chan, r);
            if (cfg.commandVoice === false) { duckFallback(chan); return null; }
            rememberRelay(chan, ARRIVE_TAIL);
            return duckNote(chan); // this turn's reply is the announcement
          }
          return say(outdoor.ducks.toggle(chan, "", nick));
        }
        case "draw": case "fire":
          if (duels.role(chan, nick) === "drawing") return duelResult(chan, duels.draw({ chan, nick }), say);
          if (name === "draw") return null;
          // falls through: `fire at a duck
        case "bang": case "shoot": case "befriend": case "bef": case "friend": {
          const duckPay = () => (on("slots") ? slots.bonusLeft(nick, "ducks") : 0);
          if ((name === "bang" || name === "shoot" || name === "fire") && duels.role(chan, nick) === "drawing") return duelResult(chan, duels.draw({ chan, nick }), say);
          // no duck out, but a seagull around the fishing: the shotgun (not in the help)
          if ((name === "bang" || name === "shoot" || name === "fire") && inChan && on("fishing") && !outdoor.ducks.here(chan) && outdoor.fish.gullHere(chan)) {
            const g = outdoor.fish.bang(chan, nick);
            if (g) return say(g);
          }
          if (!on("ducks")) return null;
          const r = name === "bang" || name === "shoot" || name === "fire" ? outdoor.ducks.bang(chan, nick, duckPay()) : outdoor.ducks.befriend(chan, nick, duckPay());
          if (r.coin) slots.bonus(nick, "ducks", r.coin);
          if (r.art) queueArt(chan, r.art);
          return tell(r, "all in one message under 250 characters");
        }
        // something to eat for whatever's here: it trusts them more for it (real food goes further)
        case "feed": {
          const v = inChan && on("ducks") ? outdoor.ducks.out(chan) : null;
          if (!v) return null;
          const r = outdoor.ducks.feed(chan, nick, feedParse(rawArg, v.name).food, { left: on("slots") ? slots.bonusLeft(nick, "ducks") : 0,
            take: (what) => { const f = on("fishing") ? outdoor.fish.find(nick, what) : null; return f && outdoor.fish.take(nick, f) ? `${/^[aeiou]/i.test(f.name) ? "an" : "a"} ${f.name}`.replace(/^an? (?=(?:an?|the|some) )/i, "") : addons.first("snack", { nick, what }) ?? ""; } });
          if (r.coin) slots.bonus(nick, "ducks", r.coin);
          return tell(r, "all in one message under 300 characters");
        }
        // harder to land than a shot, and worth more: at a duck, a reindeer, or the gull after a catch
        case "hatchet": case "axe": {
          const duckPay = () => (on("slots") ? slots.bonusLeft(nick, "ducks") : 0);
          if (!inChan) return null;
          if (on("fishing") && !outdoor.ducks.here(chan) && outdoor.fish.gullHere(chan)) { const g = outdoor.fish.hatchet(chan, nick); if (g) return say(g); }
          if (!on("ducks")) return null;
          const r = outdoor.ducks.hatchet(chan, nick, duckPay());
          if (r.coin) slots.bonus(nick, "ducks", r.coin);
          return tell(r, "all in one message under 250 characters");
        }
        case "tunes": case "fishtunes": {
          if (!on("fishing")) return null;
          const r = outdoor.fish.music(nick, rawArg);
          return r.quiet ? { reply: r.message } : say(r);
        }
        case "duckart": return say(outdoor.ducks.duckArt(nick, arg === "on" || arg === "off" ? arg : ""));
        case "duckstats": case "duckscores": return on("ducks") ? say(outdoor.ducks.stats(rawArg)) : null;
        case "fish": case "cast": {
          if (!on("fishing")) return null;
          { const m = /^stats\s+@?(\S+)$/i.exec(rawArg); if (m) return say(outdoor.fish.stats(m[1])); }
          if (["stats", "board", "scores"].includes(arg)) return say(arg === "stats" ? outdoor.fish.stats(nick) : outdoor.fish.board());
          if (/^(?:(?:with|using)\s+)?(?:a\s+stick\s+of\s+|some\s+)?dynamite$/i.test(rawArg) ||
            (/^[a-z]{7,9}$/i.test(rawArg) && editDistance(low(rawArg), "dynamite") <= 2 && !inRoom(chan, rawArg))) { // (nobody here's called that)
            if (!inChan) return { reply: "Not in here. Out there, where there's water." };
            const r = outdoor.fish.dynamite(chan, nick);
            return r.quiet ? { reply: r.message } : say(r);
          }
          // bites, fights, thieves and tangles need the plugin to post on its own (tick, below)
          const timed = /^[#&]/.test(String(chan)) && Boolean(helperSend());
          const specials = { bomb: inChan && on("bomb") && !parlor.bomb.get(chan), bottle: on("trivia") && !trivia.openIn?.(chan), ...(inChan ? Object.assign({}, ...addons.all("fishSpecials", chan)) : {}),
            coins: on("slots") ? slots.bonusLeft(nick, "fish") : 0 }; // coins only while there's room in today's cap
          const r = outdoor.fish.cast(nick, { chan, target: /^(?:at\s+)?@?[^\s]+$/i.test(rawArg) ? rawArg.replace(/^(?:at\s+)?@?/i, "") : "", timed, specials, botNick, region: addons.first("fishRegion", nick) ?? [], present: (t) => present(chan, t) && !optedOut(t) });
          if (r.quiet) return { reply: r.message };
          if (r.coin) slots.bonus(nick, "fish", r.coin);
          if (r.special === "bomb") {
            const b = parlor.bomb.washUp({ chan, target: nick });
            if (!b.ok) return say(r);
            const plain = `${r.message} ${b.facts}`;
            watchBomb(chan, plain);
            if (cfg.commandVoice === false) return { reply: plain };
            rememberRelay(chan, b.facts);
            return `[bomb] ${nick} was fishing and reeled up ${r.junk ? `${r.junk} with a waterlogged bomb tied to it (they keep the junk)` : "a waterlogged bomb"}, and now it's ticking in their hands. Tell the channel in your own voice, all in one message under 350 characters, building the tension. ` +
              `${BOMB_EMOJI}${OPEN_FIRST}and end with this, word for word: "${b.facts}" Don't call any tools. The clock only starts once your message is out.`;
          }
          if (r.special === "bottle") {
            const q = await trivia.ask({ chan });
            if (q.ok === false) return say({ ok: true, message: `${r.message} There's a note inside, but it's too soggy to read.` });
            return say({ ok: true, message: `${r.message} There's a note inside, a trivia question: ${q.message ?? q}` });
          }
          // an add-on's special catch (lib/fishing.js SPECIALS)
          if (r.special) return addons.first("fishSpecial", { chan, nick, special: r.special, message: r.message, junk: r.junk, say, tell }) ?? say(r);
          // in the bot's voice; a thief's or a tangle's clock starts once that message is out
          return fishSay(chan, r);
        }
        case "reel": case "slack": {
          if (!on("fishing")) return null;
          const r = name === "reel" ? outdoor.fish.reel(chan, nick) : outdoor.fish.slack(chan, nick);
          if (r.silent) return { silent: true }; // too early for the fish's move: ignored, not answered
          if (r.quiet) return { reply: r.message };
          return fishSay(chan, r);
        }
        case "shoo": { if (!on("fishing")) return null; const r = outdoor.fish.shoo(chan, nick); return r.quiet ? { reply: r.message } : say(r); }
        case "tug": {
          if (!on("fishing")) return null;
          return outdoor.fish.tug(chan, nick) ? { silent: true } : { reply: `There's no tangle with your line in it, ${nick}.` };
        }
        case "bait": return on("fishing") ? say(outdoor.fish.bait(nick, rawArg)) : null;
        case "release": return on("fishing") ? say(outdoor.fish.release(nick)) : null;
        case "creel": return on("fishing") ? say(outdoor.fish.creel(rawArg || nick)) : null;
        case "species": case "fishdex": case "collection": return on("fishing") ? say(outdoor.fish.collection(rawArg || nick)) : null;
        case "gift": {
          if (!on("fishing")) return null;
          const [to, ...what] = rawArg.split(/\s+/);
          return say(outdoor.fish.give(nick, to, what.join(" "), { present: (t) => known(chan, t) && !optedOut(t), botNick }));
        }
        case "fishtale": case "tale": return on("fishing") ? say(outdoor.fish.tale(rawArg || nick)) : null;
        case "fishstats": return on("fishing") ? say(outdoor.fish.stats(rawArg || nick)) : null;
        case "fishboard": case "fishscores": return on("fishing") ? say(outdoor.fish.board()) : null;
        case "eat": { if (!on("fishing")) return null; const r = outdoor.fish.eat(nick, rawArg); if (r.ate) addons.all("ate", { nick, what: `the ${r.ate}` }); return r.quiet ? { reply: r.message } : say(r); }
        case "cook": { if (!on("fishing")) return null; const r = outdoor.fish.cook(nick, rawArg); return r.quiet ? { reply: r.message } : say(r); }
        case "throws": return on("fishing") ? say(outdoor.fish.throwBoard()) : null;
        case "gullwar": case "seagulls": return on("fishing") ? say(outdoor.fish.warStatus()) : null;
        case "cannon": case "grapeshot": case "seltzer": case "alkaseltzer": case "bribe": case "grab": case "nab": {
          if (!on("fishing")) return null;
          if (!inChan) return { reply: "The seagulls are in the channel, not in private messages." };
          const f = outdoor.fish;
          const r = name === "grab" || name === "nab" ? f.grab(chan, nick) : name === "bribe" ? f.bribe(chan, nick, rawArg) : name === "seltzer" || name === "alkaseltzer" ? f.seltzer(chan, nick) : f.cannon(chan, nick);
          return r ? say(r) : { reply: "There's no seagull here right now." };
        }
        // everything a player has, across the games
        case "inv": case "inventory": case "bag": case "pockets": {
          const who = String(rawArg).trim().replace(/^@/, "").split(/\s+/)[0] || nick;
          const parts = [];
          if (on("fishing")) { const c = outdoor.fish.inventory(who); if (c) parts.push(`creel: ${c}`); }
          for (const x of addons.all("inventory", who)) if (x) parts.push(String(x));
          if (on("slots")) { const m = /has ([\d,]+) credits?/.exec(slots.credits(who).message); if (m) parts.push(`${m[1]} credits`); }
          return { reply: parts.length ? `${who}'s stuff: ${parts.join("; ")}.` : `${who} hasn't got anything yet. Go fishing!` };
        }
        // ---- parlor games: the bomb, Russian roulette, 20 Questions ----
        case "bomb": {
          if (!on("bomb")) return null;
          if (["stats", "scores", "board"].includes(arg)) return say(parlor.bomb.stats());
          // hardcore kicks: the owner's channel switch, and each person's own opt-in (typed only; no tool can do this)
          let hm;
          if ((hm = /^hardcore(?:\s+(on|off))?$/.exec(arg))) {
            if (!/^[#&]/.test(String(chan))) return { reply: "Say that in the channel you mean." };
            if (hm[1] && !owner) return { reply: `${nick}: only the channel's owners can switch hardcore bombs.` };
            return say(parlor.bomb.hardcore(chan, hm[1], nick));
          }
          if ((hm = /^kick(?:\s+(on|off))?$/.exec(arg))) return say(parlor.bomb.kickMe(nick, hm[1]));
          if (!inChan) return { reply: "Bombs go off in the channel, not in private messages." };
          const r = parlor.bomb.plant({ chan, from: nick, target: rawArg, botNick, present: (t) => present(chan, t) && !optedOut(t) });
          if (!r.ok) return { reply: r.message };
          const plain = `${r.back ? `${nick} tries to hand me a bomb, so I hand it right back.` : r.toBot ? `${nick} hands me a bomb.` : r.self ? `${nick} picks up a bomb.` : `${nick} hands ${r.target} a bomb.`} ${r.facts}`;
          watchBomb(chan, plain);
          if (cfg.commandVoice === false) return { reply: plain };
          rememberRelay(chan, r.facts);
          const how = r.back ? `${nick} tried to hand YOU a bomb, so you hand it straight back to ${nick}` : r.toBot ? `${nick} just handed YOU (the bot) a bomb, and you're keeping it: in a few seconds you'll cut a wire yourself (the game picks it, you don't), so don't name one now` : r.self ? `${nick} picked up a bomb themself` : `${nick} just handed ${r.target} a bomb`;
          return `[bomb] ${how}. Tell the channel in your own voice, all in one message under 350 characters, building the tension (be inventive, never the same way twice). ` +
            `${BOMB_EMOJI}${OPEN_FIRST}and end with this, word for word: "${r.facts}" Don't call any tools. The clock only starts once your message is out.`;
        }
        case "cut": {
          if (!on("bomb")) return null;
          if (duels.role(chan, nick) === "cutting") return duelResult(chan, duels.cut({ chan, nick, color: rawArg }), say);
          return bombResult(chan, parlor.bomb.cut({ chan, nick, color: rawArg }), tell);
        }
        case "bombstats": case "bombscores": return on("bomb") ? say(parlor.bomb.stats(rawArg)) : null;
        case "roulette": case "rr": {
          if (!on("roulette")) return null;
          if (/^(?:stats|scores|board)\b/.test(arg)) return say(parlor.roulette.stats());
          if (!inChan) return { reply: "Russian roulette is played in the channel, not in private messages." };
          if (arg === "spin" || arg === "reload") return tell(parlor.roulette.spin(chan, nick));
          // `rr nick: hand the gun over
          if (/^@?[^\s]+$/.test(rawArg) && !/^(?:me|myself|pull|go|fire)$/i.test(rawArg)) {
            const h = parlor.roulette.handTo({ chan, nick, to: rawArg, botNick, present: (t) => present(chan, t) && !optedOut(t) });
            if (h) return h.quiet ? { reply: h.message } : tell(h);
          }
          return tell(parlor.roulette.pull({ chan, nick }));
        }
        case "roulettestats": case "rrstats": return on("roulette") ? say(parlor.roulette.stats(rawArg)) : null;
        // a fish (or junk) for someone: `give nick fish (an add-on's give, when it has one, went first)
        case "give": {
          if (!on("fishing")) return null;
          const [to, ...what] = rawArg.split(/\s+/);
          const r = outdoor.fish.give(nick, to, what.join(" "), { present: (t) => known(chan, t) && !optedOut(t), botNick });
          const react = r.ok && !r.junk && Object.entries(cfg.fishGiftReactions ?? {}).find(([k]) => low(k) === low(String(to).replace(/^@/, "")))?.[1];
          if (react?.length) r.message += ` ${String(react[Math.floor(Math.random() * react.length)])}`;
          return say(r);
        }
        case "rules": {
          if (!on("stories")) return null;
          const words = arg.split(/\s+/).filter(Boolean);
          const li = words.indexOf("luck");
          const luck = li >= 0 ? words[li + 1] : undefined;
          const mode = words.find((w, i) => i !== li && i !== li + 1 && !/^\d+$/.test(w));
          const r = stories.setRules({ where: placeOf(chan, nick), nick, mode, luck, by: nick, owner });
          return { reply: r.message };
        }
        case "reroll": case "luck": {
          if (!on("stories")) return null;
          const r = stories.useLuck({ where: placeOf(chan, nick), nick, title: "", how: name === "reroll" ? "reroll" : "works", by: nick, owner });
          if (!r.ok) return { reply: r.message };
          markStory(`chan:${low(chan)}`);
          return `[story] ${nick} typed ${prefix}${name} in their story "${r.title}", spending a luck point; it's already done, so don't call story_check or story_luck for it. ${r.message} ` +
            "Retell that moment with this result in your own voice, then end on what they do next. Save with campaign_save once the scene is done.";
        }
        case "track": {
          if (!on("stories")) return null;
          // `track, `track gold 40, `track gold +5, `track health 10 end 0 Varrow dies, `track darts off
          const m2 = /^(\S+)(?:\s+(off|remove|stop|[+-]?\d+(?:\.\d+)?))?(?:\s+end\s+(?:at\s+)?(<=|>=)?\s*(-?\d+(?:\.\d+)?)\s*(.*))?$/i.exec(rawArg);
          if (rawArg && !m2) return { reply: `Say ${prefix}track and a name, then a number (or +5, -1, off), and optionally end and a number, like ${prefix}track health 10 end 0 Varrow dies.` };
          const v = m2?.[2];
          const r = stories.track({ where: placeOf(chan, nick), nick, by: nick, owner, name: m2?.[1], remove: /^(off|remove|stop)$/i.test(v ?? ""),
            set: v && !/^[+-]/.test(v) && !/^(off|remove|stop)$/i.test(v) ? v : undefined, change: v && /^[+-]/.test(v) ? v : undefined,
            end: m2?.[4] != null ? `${m2[3] ?? (Number(m2[4]) > Number(v ?? 0) ? ">=" : "<=")} ${m2[4]}` : undefined, endLabel: m2?.[5] });
          if (!r.ok || !r.ending) return { reply: r.message };
          markStory(`chan:${low(chan)}`);
          return `[story] ${nick} typed ${prefix}track in "${r.title}": ${r.message} Ask them in your own voice, all in one message under 350 characters. Don't call any tools.`;
        }
        case "achievements": case "achievement": case "badges": {
          const who_ = (rawArg || nick).replace(/^@/, "");
          const ex = achievements.export();
          const mine = ex.earned[low(who_)] ?? {};
          const got = ex.list.filter((x) => mine[x.id]).map((x) => x.title);
          return say({ ok: true, message: got.length ? `${who_} has ${got.length} of ${ex.list.length} achievements: ${got.join(", ")}.` : `${who_} hasn't earned any achievements yet (there are ${ex.list.length}).` });
        }
        // ---- duels ----
        case "duel": case "quickdraw": case "challenge": {
          if (!on("duels") || !/^[#&]/.test(String(chan))) return on("duels") ? { reply: "Duels happen in a channel." } : null;
          { const st = /^(?:stats|scores|board)(?:\s+@?(\S+))?$/i.exec(rawArg.trim()); if (st) return say(duels.stats(st[1] || nick)); }
          if (/^(?:stop|end|quit|cancel)$/.test(arg)) return { reply: `A duel ends when it's fought: ${prefix}decline turns one down, and one nobody answers goes away in a few days.` };
          if (/^bomb$/i.test(rawArg.trim())) return { reply: `Duel whom? ${prefix}duel bomb and a nick.` };
          const bomb = /^bomb\s+/i.test(rawArg) && on("bomb");
          const t = rawArg.replace(/^bomb\s+/i, "").replace(/^@/, "").split(/\s+/)[0];
          const r = duels.challenge({ chan, from: nick, target: t, kind: bomb ? "bomb" : "quick", botNick, present: (x) => known(chan, x) && !optedOut(x) });
          if (!r.ok) return { reply: r.message };
          if (cfg.commandVoice !== false) holdClocks(chan, r.message, "duel"); // (the bot accepts at once: no Steady before this is out)
          return say(r);
        }
        case "accept": case "decline": {
          if (duels.role(chan, nick) !== "invited") return { reply: "Nobody has challenged you to a duel." };
          return duelResult(chan, duels.answer({ chan, nick, yes: name === "accept", present: (x) => present(chan, x) }), say);
        }
        case "duelstats": case "duelscores": return on("duels") ? say(duels.stats(rawArg || nick)) : null;
        // ---- channel bingo: one hidden card for the channel ----
        case "bingo": {
          if (!on("bingo")) return null;
          const [sub, ...rest] = rawArg.split(/\s+/);
          const tail = rest.join(" ");
          const ownersOnly = () => ({ reply: `${nick}: only owners can change the bingo phrases. ${prefix}bingo suggest a phrase, and an owner will look.` });
          switch (low(sub)) {
            case "": case "start": case "new": case "on": case "play":
              if (!/^[#&]/.test(String(chan))) return { reply: "Bingo is played in a channel." };
              { const r = bingo.start({ chan, by: nick }); return r.ok ? say(r) : say(r.message); }
            case "card": case "status": case "show": return say(bingo.card(chan));
            case "stop": case "end": case "off": case "quit": { const r = bingo.stop(chan, nick, owner); return r ? (r.ok ? say(r) : { reply: r.message }) : { reply: "There's no bingo card here." }; }
            case "phrases": case "list": return { reply: bingo.phrases().message };
            case "suggest": case "propose": return { reply: bingo.suggest(tail, nick).message };
            case "waiting": case "queue": case "suggestions": return { reply: bingo.waiting().message };
            case "add": return owner ? { reply: bingo.add(tail).message } : ownersOnly();
            case "remove": case "delete": case "drop": return owner ? { reply: bingo.remove(tail).message } : ownersOnly();
            case "accept": case "approve": return owner ? { reply: bingo.accept(rest[0]).message } : ownersOnly();
            case "reject": case "decline": return owner ? { reply: bingo.reject(rest[0]).message } : ownersOnly();
            case "stats": return say(bingo.stats(tail || nick));
            default: return say(helpFor("bingo"));
          }
        }
        // ---- word chain ----
        case "chain": case "wordchain": {
          if (!on("wordChain")) return null;
          { const st = /^(?:stats|scores|board)(?:\s+@?(\S+))?$/i.exec(rawArg.trim()); if (st) return say(chain.stats(st[1] || nick)); }
          if (/^(?:stop|end|quit|giveup)$/.test(arg)) { const r = chain.stop(chan, nick); return r ? say(r) : { reply: "There's no word chain going here." }; }
          if (!/^[#&]/.test(String(chan))) return { reply: "Word chain is played in a channel." };
          if (words.game(chan) || madlibs.game(chan)) return { reply: "Finish the word game that's going first." };
          const secs = Number(/\b(\d{2,3})\b/.exec(arg)?.[1]) || undefined;
          const r = chain.start({ chan, by: nick, seconds: secs });
          if (!r.ok) return { reply: r.message };
          if (cfg.commandVoice !== false) holdClocks(chan, r.message, "chain"); // its time starts once the word is out
          return say(r);
        }
        case "chainstats": return on("wordChain") ? say(chain.stats(rawArg || nick)) : null;
        // ---- daily streaks, your own title, birthdays ----
        case "streak": case "streaks": return say(streaks.of(rawArg || nick));
        case "title": {
          const lv = (buildStats(dir, { achievements: achievements.export() }).levels ?? []).find((e) => low(e.nick) === low(nick));
          const level = lv?.level ?? 1;
          if (!rawArg) return say(titles.get(nick) ? `${nick}'s own title: ${titles.get(nick)}. ${prefix}title off to drop it.`
            : level >= TITLE_LEVEL ? `${nick}, you can pick your own title: ${prefix}title and up to 30 characters.` : `Your own title comes at level ${TITLE_LEVEL}; ${nick} is level ${level}.`);
          if (/^(?:off|clear|reset|none|remove)$/i.test(rawArg)) return say(titles.clear(nick));
          const cm = /^clear\s+(\S+)$/i.exec(rawArg);
          if (cm) return owner ? say(titles.clear(cm[1])) : { reply: "Only owners can clear someone else's title." };
          const r = titles.set(nick, rawArg, level);
          return r.ok ? say(r) : { reply: r.message };
        }
        case "birthday": case "bday": case "birthdays": {
          const bd = globalThis[Symbol.for("openclaw.irc-enhancements.birthdays")];
          if (!bd) return { reply: "Birthdays aren't set up here." };
          if (name === "birthdays" && !rawArg) return say(bd.upcoming({ days: 30 }));
          if (!rawArg) return say(bd.get(nick).ok ? bd.get(nick) : `${nick}, tell me yours and I'll say happy birthday on the day, once you're around: ${prefix}birthday March 14. Nobody's birthday is kept unless they add it.`);
          if (/^(?:off|forget|remove|delete|clear)$/i.test(rawArg)) return { reply: bd.forget({ nick, by: nick, isAdmin: false }).message };
          const r = bd.set({ nick, date: rawArg, by: nick, isAdmin: false, chan: /^[#&]/.test(String(chan)) ? chan : undefined });
          return { reply: r.message };
        }
        // ---- guess the number: the number is the game's, never the bot's ----
        case "gtn": case "hilo": case "warmer": case "hotcold": {
          if (!on("numbers")) return null;
          { const st = /^(?:stats|scores|board)(?:\s+@?(\S+))?$/i.exec(rawArg.trim()); if (st) return say(numbers.stats(st[1] || nick)); }
          if (/^(?:stop|giveup|give\s+up|quit|end)$/.test(arg)) { const r = numbers.stop(chan, nick); return r ? say(r) : { reply: "There's no number game going here." }; }
          if (!/^[#&]/.test(String(chan))) return { reply: "The number game is played in a channel." };
          const warm = ["warmer", "hotcold"].includes(name) || /\b(?:warm|warmer|hot|cold|colder|hotcold)\b/.test(arg);
          if (/^\d{1,6}$/.test(arg) && numbers.get(chan)) return numberResult(numbers.guess({ chan, nick, text: arg }), say); // one that's waiting: a guess
          const r = numbers.start({ chan, by: nick, max: Number(/\b(\d+)\b/.exec(arg)?.[1] ?? 100), mode: warm ? "warm" : "hilo" });
          return r.ok ? say(r) : { reply: r.message };
        }
        case "guess": return on("numbers") && numbers.get(chan) ? numberResult(numbers.guess({ chan, nick, text: rawArg }), say) : null;
        case "gtnstats": return on("numbers") ? say(numbers.stats(rawArg || nick)) : null;
        // ---- dice, coins and the magic 8-ball: the same fair randomness as the random tool ----
        case "roll": case "dice": {
          if (!on("dice")) return null;
          const r = roll(rawArg || "1d6");
          const feats = diceFeats(r.sets);
          extras.add(nick, "snakeEyes", feats.snakeEyes);
          extras.add(nick, "crits", feats.crits);
          return r.ok ? say(`${nick}: ${r.text}`) : { reply: r.text };
        }
        case "flip": case "coin": case "coinflip": {
          if (!on("dice")) return null;
          return say(`${nick} flips a coin. ${roll("coin").text.replace(/^Coin flip: (\w+)\./, "It lands on $1.")}`);
        }
        // the weather, the cheeky way: looked up here (real numbers), told in the bot's voice
        // `wtffw: the same, fully explicit
        // `wtffs (and `wtfs, toned down) and a regular, or any style at all: an impression, made up on the spot
        case "wtfw": case "wtffw": case "wtffs": case "wtfs": {
          if (!on("wtfw")) return null;
          const rude = name === "wtffw" || name === "wtffs";
          // wtffw is the no-holds-barred one; wtfw is the same bit, toned down
          const how = rude ? "Go all the way: f-words, swearing, crude jokes and dirty innuendo about the weather are all welcome, the filthier and funnier the better, headline included, but sex jokes are one flavor among many, not every time. f-words in the headline and in your own line, as many as fit. Aim it at the weather (or at the asker, if the take says so, as a friendly roast), no name-calling (the swears go at the weather, not at people), no slurs, no crude words for women and no rape jokes."
            : "Keep it tamer than the explicit version: a mild swear (damn, hell, crap) is fine, but no f-words or anything stronger, no crude jokes and no innuendo. Loud, cheeky and sarcastic is plenty, and emoji are welcome.";
          // "wtffw fargo <nick> style", "wtffw <nick>": a regular's signature take (config wtfwSignature)
          let sm;
          if (name === "wtffs" || name === "wtfs") {
            const x = wtfw.splitStyle(rawArg, (n) => voiceOf(chan, n)?.nick ?? "");
            if (!rawArg.trim()) { const some = aroundFor(chan, 12 * 3600_000).filter((n) => voiceOf(chan, n)); x.who = some[Math.floor(Math.random() * some.length)]; }
            if (!x.who && !x.style && !x.free) return { reply: `Whose style, ${nick}? ${prefix}${name} and a regular's nick, or any style: ${prefix}${name} pirate, ${prefix}${name} a tired dragon in Fargo.` };
            const shy = rawArg.split(/\s+/).map((w) => w.replace(/^@/, "")).find((w) => w && optedOut(w));
            if (shy && !x.who) return { reply: `${shy} opted out of being logged, so I don't do impressions of them.` };
            sm = { place: x.place, asked: false, style: x.style ?? null, who: x.who, free: x.free ?? "" };
          } else {
            sm = wtfw.styleAsked(rawArg);
            // "wtffw fargo sam style", "wtffw like sam": any regular (a nick alone is that person's weather)
            const pm = !sm.asked && !sm.style && /^(?:(.*?)\s+)?(?:(?:like|in\s+the\s+style\s+of)\s+@?([^\s,]+)|@?([^\s,]+?)(?:['’]s)?[\s-]+style)$/i.exec(rawArg.trim());
            const who = pm ? voiceOf(chan, pm[2] ?? pm[3])?.nick : sm.style && voiceOf(chan, sm.style)?.nick;
            if (who) sm = { place: pm ? pm[1] ?? "" : sm.place, asked: false, who };
          }
          // "wtffw for sam", "wtffw sam": someone else's weather, from the place they saved
          const fm = /^(?:for\s+|at\s+)?@?([^\s,]+)$/i.exec(sm.place);
          const forNick = fm && low(fm[1]) !== low(nick) && wtfw.placeOf(fm[1]) && !optedOut(fm[1]) ? wtfw.placeOf(fm[1]).nick ?? fm[1] : null;
          const r = forNick ? await wtfw.report({ nick: forNick, query: "", remember: false, explicit: rude, featureOn: (f) => featureOn(cfg, chan, f) })
            : await wtfw.report({ nick, query: sm.place, remember: !optedOut(nick), explicit: rude, featureOn: (f) => featureOn(cfg, chan, f) });
          // no saved place: she may already know where they are; otherwise she asks
          if (r.needsPlace && cfg.commandVoice !== false)
            return `[wtfw] ${nick} typed ${prefix}${name} with no place, and hasn't saved one with me. If you already know where ${nick} lives (they've told you, or it's in what you know about them), ` +
              `look up the weather there with your weather skill and tell it like a ${rude ? "foul-mouthed" : "cheeky"} all-caps weather app: a loud ALL-CAPS headline, the real numbers (place, temperature, feels-like, sky, wind, today's high and low), ` +
              `then one short, sarcastic line. ${how} All in one message under 350 characters. Add that ${prefix}wtfw set and their place saves it. ` +
              `If you don't know where they are, just ask, in one short line, and say ${prefix}${name} and a place (a city, or a US ZIP code) works and gets remembered.`;
          if (!r.ok) { if (r.error) log.warn?.(`${ID}: wtfw failed: ${r.error}`); return { reply: r.message }; }
          extras.add(nick, "weather");
          if (cfg.commandVoice === false) return { reply: Wtfw.plain(r) };
          rememberRelay(chan, r.facts);
          ensureSent(chan, r.facts, 25_000, { plain: Wtfw.plain(r) });
          wtfwWatch.set(low(chan), { facts: r.facts, at: Date.now(), plain: Wtfw.plain(r) });
          const v = wtfw.variety(sm.who ? "person" : sm.style ?? (sm.asked ? "signature" : null), { mood: r.mood, explicit: rude, free: sm.free, voiceOf: (n = sm.who) => voiceOf(chan, n) });
          return `[wtfw] ${nick} typed ${prefix}${name}${rawArg ? ` ${rawArg}` : ""}: the weather, the ${rude ? "fully explicit" : "cheeky"} way${forNick ? `, for ${forNick} (where they live; aim it at them, not at ${nick})` : ""}. It's already looked up; don't call any tools or skills. ` +
            `Tell it like a ${rude ? "foul-mouthed" : "cheeky"} all-caps weather app: always open with a loud ALL-CAPS headline of your own, then this word for word: "${r.facts}" ` +
            `then one short line ${v.person ? `more, with the same flavor` : "of your own"}. ${v.text} ${v.only ? "Swears go at the weather, not at people, and no slurs." : how} ${r.emoji} fits. All in one message: your headline, then the weather text exactly as given above (numbers, units and normal capitals untouched, no quote marks), then your line; your own words come to under 250 characters.${addons?.first?.("wtfwNote", chan) ? ` ${addons.first("wtfwNote", chan)}` : ""}`;
        }
        // ---- slots (credits only, just for fun) ----
        case "slots": case "slot": {
          if (!on("slots")) return null;
          if (["stats", "scores", "board", "top"].includes(arg)) return say(slots.board());
          let cm;
          if ((cm = /^(?:credits?|balance|me|money|bank)(?:\s+@?(\S+))?$/i.exec(rawArg))) return say(slots.credits(cm[1] ?? nick));
          if (/^(?:help|rules|how)$/.test(arg)) return say(helpFor("slots"));
          if (/^(?:kick|whack|thump|smack)$/.test(arg)) { const k = slots.kick(nick); return k.ok ? say(k) : { reply: k.message }; }
          if (/^(?:rig|cheat|jimmy|hack)$/.test(arg)) { const k = slots.rig(nick); return k.ok ? say(k) : { reply: k.message }; }
          const r = slots.spin({ nick, bet: rawArg });
          return r.ok ? say(r) : { reply: r.message };
        }
        case "slotstats": return on("slots") ? say(rawArg ? slots.credits(rawArg) : slots.board()) : null;
        // ---- blackjack (the slots credits) ----
        // in-between steps go out plainly and at once; a finished hand gets her voice
        case "bj": case "blackjack": case "hit": case "stand": case "double": {
          if (!on("blackjack")) return null;
          const step = (r) => (r.done ? say(r) : { reply: r.message });
          const sub = name === "bj" || name === "blackjack" ? arg.split(/\s+/)[0] : name;
          if (["stats", "scores", "board", "top"].includes(sub)) return say(blackjack.board());
          if (/^(?:credits?|balance|money|bank)$/.test(sub)) return say(slots.credits(rawArg.split(/\s+/)[1] ?? nick));
          if (/^(?:help|rules|how)$/.test(sub)) return say(helpFor("blackjack"));
          if (!inChan) return { reply: `Blackjack is played in a channel, ${nick}: ${prefix}bj there deals you a hand.` };
          if (/^(?:hand|cards|show)$/.test(sub)) return { reply: blackjack.show(nick).message };
          if (/^(?:peek|cheat)$/.test(sub)) return step(blackjack.peek({ nick }));
          if (sub === "hit" || sub === "h") return step(blackjack.hit({ nick }));
          if (sub === "stand" || sub === "stay" || sub === "s") return step(blackjack.stand({ nick }));
          if (sub === "double" || sub === "dd") return step(blackjack.double({ nick }));
          return step(blackjack.deal({ nick, chan, bet: rawArg }));
        }
        case "bjstats": return on("blackjack") ? say(rawArg ? slots.credits(rawArg) : blackjack.board()) : null;
        case "fortune": case "cookie": case "fortunecookie": {
          if (!on("8ball")) return null;
          extras.add(nick, "fortunes");
          return say(`${nick} cracks open a fortune cookie. ${fortune().text}`);
        }
        case "8ball": case "eightball": {
          if (!on("8ball")) return null;
          const q = rawArg.replace(/[\u0000-\u001f"“”]/g, "").replace(/\s+/g, " ").trim().slice(0, 150);
          if (!q) return { reply: `Ask the magic 8-ball a yes or no question: ${prefix}8ball will it snow tomorrow?` };
          extras.add(nick, "oracle");
          return say(`${nick} asks the magic 8-ball: ${/[?]$/.test(q) ? q : `${q}?`} ${eightBall().text}`);
        }
        // ---- rock paper scissors ----
        case "rps": {
          if (!on("rps")) return null;
          if (["stats", "scores", "board"].includes(arg)) return say(rps.stats(nick));
          // a throw sent privately, for a match with someone
          if (!/^[#&]/.test(String(chan))) {
            const t = rps.throw({ nick, text: rawArg });
            if (!t) return { reply: `You're not in a rock paper scissors match. In a channel: ${prefix}rps rock to play me, or ${prefix}rps nick to challenge someone.` };
            if (t.done) rpsResult(t.done);
            return { reply: t.message };
          }
          if (/^(?:stop|cancel|off|quit|call\s+off)$/.test(arg)) { const c = rps.cancel(chan, nick); return c ? say(c) : { reply: `You're not in a rock paper scissors match here, ${nick}.` }; }
          if (moveOf(rawArg)) {
            if (rps.waitingOn(nick)) return { reply: `${nick}: send your throw to me in a private message, so nobody sees it.` };
            const r = rps.vsBot({ nick, text: rawArg, botNick });
            return r.ok ? say(r) : { reply: r.message };
          }
          if (!rawArg) return say(helpFor("rps"));
          // "`rps papef": a move one letter off, when it isn't someone who's around
          {
            const w = rawArg.split(/\s+/)[0];
            const mv = /\s/.test(rawArg) || present(chan, w) ? null : nearMove(w);
            if (mv) {
              if (rps.waitingOn(nick)) return { reply: `${nick}: send your throw to me in a private message, so nobody sees it.` };
              const r = rps.vsBot({ nick, text: mv, botNick });
              return r.ok ? say({ ...r, message: `(Taking ${w} as ${mv}.) ${r.message}` }) : { reply: r.message };
            }
          }
          const r = rps.challenge({ chan, from: nick, target: rawArg.split(/\s+/)[0], botNick, present: (x) => known(chan, x) && !optedOut(x) });
          return r.ok ? say(r) : { reply: r.message };
        }
        case "rpsstats": return on("rps") ? say(rps.stats(rawArg || nick)) : null;
        // ---- the swear jar ----
        case "jar": case "swearjar": case "cussjar":
          if (!on("swearJar")) return null;
          jarAsked.set(low(chan), Date.now()); // (the answer may quote cusses: the bot isn't charged for those)
          if (!rawArg || /^(?:total|all)$/i.test(arg)) return say(jar.jar());
          if (/^(?:help|how|rules)$/.test(arg)) return { reply: helpFor("jar") };
          if (/^(?:top|board|scores|leaders?)$/.test(arg)) return say(jar.board());
          if (/^(?:words|favou?rites?)$/.test(arg)) return say(jar.words());
          if (/^(?:prices?|price\s*list|menu|rates?)$/.test(arg)) return say(jar.prices());
          if (/^word\s+\S/.test(arg)) return say(jar.word(rawArg.replace(/^word\s+/i, "")));
          if (/^(?:me|mine|myself)$/.test(arg)) return say(jar.of(nick));
          if (/^(?:receipts?|history|ledger)$/.test(arg)) return say(jar.receipts());
          // owners spend whenever they like; anyone else once a day
          if (/^(?:spend|buy|empty|cash\s*out)$/.test(arg)) {
            const r = owner ? jar.spend(nick) : jar.spendDaily(nick);
            return r.quiet ? { reply: r.message } : say(r);
          }
          if (/^(?:steal|steel|steal it|rob|swipe|pinch|heist)$/.test(arg)) {
            if (optedOut(nick)) return { reply: `${nick}: you've opted out of logging, so the jar won't keep a record of you, crimes included.` };
            // anyone around with duck friends might have one keeping watch
            const ducks = aroundFor(chan).filter((n) => ![nick, botNick].some((x) => low(x) === low(n)) && outdoor.ducks.friendsOf(n) > 0);
            const jailed = addons.first("jailedFor", nick);
            if (jailed) return { reply: `${nick}, you're in swear-jar jail for ${jailed}. No stealing from in there.` };
            const r = jar.steal(nick, { ducks });
            if (r.quiet) return { reply: r.message };
            // a clean getaway pays into the slots wallet: a credit for every 5 cents (within today's cap)
            if (r.got && on("slots")) {
              const paid = slots.bonus(nick, "jar", Math.max(1, Math.round(r.got / JAR_CENTS_PER_CREDIT)));
              if (paid) r.message += ` That's ${paid} credit${paid === 1 ? "" : "s"} for the slots wallet.`;
            }
            return say(r);
          }
          if (/^(?:you|you?rself|yours|bot)$/.test(arg) || low(rawArg.replace(/^@/, "").trim()) === low(botNick)) return say(jar.ownTab(botNick));
          return say(jar.of(rawArg));
        // ---- XP and levels ----
        case "level": case "xp": case "levels": case "rank": {
          const all = buildStats(dir, { achievements: achievements.export() }).levels ?? [];
          if (name === "levels" && !rawArg) return say(all.length ? `Top levels: ${all.slice(0, 8).map((e, i) => `${i + 1}. ${e.nick} level ${e.level} (${e.xp} XP)`).join(", ")}.` : "Nobody has any XP yet.");
          const who_ = (rawArg || nick).replace(/^@/, "");
          return say(levelLine(all.find((e) => low(e.nick) === low(who_))) || `${who_} hasn't earned any XP yet.`);
        }
        case "rename": {
          // `rename New Title: your one story going gets a new name (`rename Old Title = New Title when you have several)
          if (!on("stories")) return null;
          const [from_, to_] = rawArg.includes("=") ? rawArg.split("=").map((x) => x.trim()) : ["", rawArg.trim()];
          if (!to_) return { reply: `Say ${prefix}rename and the new title (or ${prefix}rename Old Title = New Title).` };
          return { reply: stories.manage({ where: placeOf(chan, nick), nick, title: from_, by: nick, owner, newTitle: to_ }).message };
        }
        case "recap": case "previously": {
          if (!on("stories")) return null;
          const r = stories.load({ where: placeOf(chan, nick), nick, title: rawArg });
          if (!r.ok) return { reply: r.message };
          markStory(`chan:${low(chan)}`);
          return `[story recap] ${nick} typed ${prefix}${name}, for a recap of their story; don't call any tools. Here's the save:\n${r.message}\n` +
            "Give a \"previously on\" recap in your own voice: two or three sentences, all in one message under 350 characters, ending on where things stand and what they might do next. Only what's in the save.";
        }
        case "20q": case "twentyq": case "twenty": {
          if (!on("twentyQuestions")) return null;
          if (["stop", "giveup", "quit", "end"].includes(arg)) return say(parlor.twentyq.stop(chan));
          if (/^(?:scores|stats|board)\b/.test(arg)) return say(parlor.twentyq.scores());
          if (arg === "status") return say(parlor.twentyq.status(chan));
          return say(parlor.twentyq.start({ chan, by: nick, category: arg }));
        }
        // `play: a random game that's on here and not already going (or `play trivia for that one)
        case "play": {
          const GAMES_ = [["trivia", "trivia"], ["wordle", "wordGames"], ["hangman", "wordGames"], ["unscramble", "wordGames"], ["gtn", "numbers"],
            ["chain", "wordChain"], ["20q", "twentyQuestions"], ["madlib", "madlibs"]];
          const busy_ = (g) => (g === "trivia" ? trivia.openIn?.(chan) : ["wordle", "hangman", "unscramble"].includes(g) ? words.game(chan) : g === "gtn" ? numbers.get(chan)
            : g === "chain" ? chain.get(chan) : g === "20q" ? parlor.twentyq.game(chan) : madlibs.game(chan));
          const want = ALIASES[arg] ?? arg;
          const can = GAMES_.filter(([g, f]) => on(f) && (g !== "chain" || inChan) && !busy_(g)).map(([g]) => g);
          if (want && GAMES_.some(([g]) => g === want)) return commandOnce({ chan, nick, senderId, text: `${prefix}${want}`, botNick });
          if (!can.length) return { reply: `Everything's already going, or off here. ${prefix}status shows what's on.` };
          const pick = can[Math.floor(Math.random() * can.length)];
          log.info?.(`${ID}: ${prefix}play picked ${pick} for ${nick}`);
          return commandOnce({ chan, nick, senderId, text: `${prefix}${pick}`, botNick });
        }
        case "20qscores": return on("twentyQuestions") ? say(parlor.twentyq.scores()) : null;
        default:
          // voice codes (`0, `vf0, `vb70) and lines with more than one code aren't game commands: say nothing
          if (/\d/.test(name) || (text.match(new RegExp(`(^|\\s)${esc}[a-z0-9]`, "gi")) ?? []).length > 1) return null;
          { // two letters off isn't close enough to guess, but it's close enough to ask
            const like = name.length < 5 ? [] : [...new Set([...KNOWN, ...extra.keys()])].filter((k) => k.length >= 5 && Math.abs(k.length - name.length) < 2 && editDistance(k, name) === 2);
            if (like.length && like.length < 4) return { reply: `I don't know ${prefix}${name}. Did you mean ${like.map((k) => prefix + k).join(" or ")}?` };
          }
          return say(`I don't know ${prefix}${name}. ${prefix}help lists the game commands.`);
      }
    }

    // Every command name, for near misses (one letter off is caught in commandOnce, so no misspellings
    // here); and other real names for them
    const KNOWN = new Set(["help", "games", "commands", "trivia", "skip", "next", "madlib", "madlibs", "reveal", "wordle", "hangman", "unscramble", "hint", "stop", "giveup",
      "status", "scores", "score", "board", "tiles", "results", "close", "snowball", "snow", "throw", "throwback", "snowstats", "snowscores", "ducks", "duck", "bang", "shoot", "hatchet", "axe", "tunes", "fishtunes",
      "befriend", "friend", "feed", "duckart", "duckstats", "fish", "cast", "reel", "slack", "shoo", "tug", "bait", "release", "creel", "species", "fishdex", "collection", "gift",
      "fishstats", "fishboard", "fishtale", "tale", "bomb", "cut", "bombstats", "roulette", "roulettestats", "give",
      "eat", "cook", "cannon", "grapeshot", "seltzer", "alkaseltzer", "bribe", "grab", "nab", "gullwar", "seagulls", "inv", "inventory", "bag", "pockets", "throws",
      "rules", "reroll", "luck", "track", "achievements", "rename", "recap", "20q", "twentyq", "duel", "accept", "decline", "duelstats", "draw", "fire",
      "jar", "swearjar", "wtfw", "wtffw", "wtffs", "wtfs", "slots", "slot", "slotstats", "bj", "blackjack", "bjstats", "hit", "stand", "double", "chuck", "lob", "hurl", "fling", "quickdraw", "challenge", "twenty", "rank", "previously",
      "duckscores", "fishscores", "bombscores", "duelscores", "20qscores", "level", "levels", "xp", "rspin", "rps", "rpsstats", "bingo", "chain", "wordchain", "chainstats", "streak", "streaks", "title", "birthday", "bday", "birthdays", "gtn", "guess", "gtnstats", "hilo", "warmer", "hotcold", "roll", "dice", "flip", "coin", "coinflip", "8ball", "eightball", "fortune", "cookie", "fortunecookie", "5050", "fifty", "play", "rr", "rrstats", "bef"]);
    const ALIASES = { lastletter: "chain", shiritori: "chain", guessthenumber: "gtn", guessnumber: "gtn", numbergame: "gtn", hotandcold: "hotcold", higherlower: "hilo", roshambo: "rps", rochambeau: "rps", rockpaperscissors: "rps", snowballz: "snowball", snowballs: "snowball", sb: "snowball",
      bombs: "bomb", fishing: "fish", duels: "duel", swear: "jar", cussjar: "jar", wtfweather: "wtfw", fuckingweather: "wtffw", setwtfw: "wtfw", slotmachine: "slots", pokies: "slots", fruitmachine: "slots", twentyone: "bj",
      achievement: "achievements", badges: "achievements", stats: "level" };
    // commands that look things up rather than play: they don't count toward a daily streak
    // results the bot tells freely (names, numbers and commands are checked on the way out)
const OWN_WORDS = new Set(("fish cast eat cook throw release give fishtale tale bait shoo grab seltzer cannon bribe hatchet bang shoot befriend " +
  "bef tunes dynamite snowball sb slots spin slot title " +
  // add-on commands, where there are any
  "beer coffee coffeebeer drink funnel beerbong shoey jump hug love highfive glomp compliment roast insult bite fight present food catify dogify raid promote demote").split(" "));
const NOT_PLAY = new Set(["help", "stop", "giveup", "close", "reveal", "rules", "recap", "play", "games", "commands", "status", "scores", "score", "level", "levels", "xp", "rank", "achievements", "achievement", "badges",
      "streak", "streaks", "title", "birthday", "bday", "birthdays", "duelstats", "duelscores", "rpsstats", "gtnstats", "chainstats", "jar", "swearjar", "cussjar", "wtfw", "wtffw", "wtffs", "wtfs", "slotstats", "bjstats",
      "snowstats", "snowscores", "duckstats", "duckscores", "fishstats", "fishboard", "fishscores", "creel", "species", "fishdex", "collection", "bombstats", "bombscores",
      "gullwar", "seagulls", "inv", "inventory", "bag", "pockets", "throws", "roulettestats", "rrstats", "20qscores", "board", "results", "duckart", "tiles", "previously"]);
    function editDistance(a, b) {
      if (Math.abs(a.length - b.length) > 1) return 2;
      const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
      for (let j = 1; j <= b.length; j++) d[0][j] = j;
      for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
          i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? d[i - 2][j - 2] + 1 : Infinity);
      return d[a.length][b.length];
    }
    // Hardcore kicks (the bomb, and any add-on's). Only ever from here: a bomb that went off (or an
    // add-on game's ending), in a channel an owner switched to hardcore, on someone who turned kicks
    // on for themself. Never a tool, so nobody
    // can talk the bot into it; irc-enhancements checks again (my channel, I'm an operator, a real
    // nick, rate limits).
    const KICK_LINES = { bomb: ["Boom! Hardcore bombs: you asked for this.", "Kaboom! Sweep yourself up and come back in.", "Wrong wire. Back in when your ears stop ringing.",
      "You have been blown out of the channel. Literally.", "Boom! Your eyebrows will grow back.", "Defusing: not your calling. Boom!",
      "Red wire, blue wire, out the door.", "Blown clean out of the channel. Mind the door on your way back.", "BOOM! Brush the soot off and rejoin.",
      "That was the bad wire. Take five.", "Kicked by a bomb you opted into. Bold.", "Boom! Ears ringing, eyebrows gone, kicked out."] };
    const GAME_OF = { bomb: () => parlor.bomb }; // add-ons' kicks join these when they load
    // The bot may write the kick's words (bomb_kick_message), and that's all it can do: the kick is
    // already decided here, for this nick, and goes ahead on a fixed timer with or without its line.
    const pendingKicks = new Map(); // chan -> { nick, line, timer }
    const KICK_ASK = " A hardcore kick follows for whoever it went off on (they opted in). Before your reply, call bomb_kick_message once with a short, funny, friendly kick line, under 80 characters, no links. You can't choose who's kicked or stop it.";
    function gameKick(game, chan, nick, { ask = false } = {}) {
      if (!GAME_OF[game] || !/^[#&]/.test(String(chan)) || !nick || !featureOn(cfg, chan, game) || !GAME_OF[game]().shouldKick(chan, nick)) return false;
      const kick = globalThis[Symbol.for("openclaw.irc-enhancements.gameKick")];
      if (typeof kick !== "function") return false;
      const k = low(chan);
      if (pendingKicks.has(k)) return false; // one at a time per channel
      // half a second after the explosion's message goes out (kickAfterTold); this timer is only in case
      // no message naming them goes out at all
      const fire = () => {
        const p = pendingKicks.get(k);
        if (!p || p.fire !== fire) return;
        pendingKicks.delete(k);
        const lines = KICK_LINES[game];
        const reason = p.line || lines[Math.floor(Math.random() * lines.length)];
        const r = kick({ chan, nick, reason, game });
        log.info?.(`${ID}: ${game} kick of ${nick} in ${chan} (${p.line ? "the bot's line" : "a stock line"}): ${r?.ok ? "done" : r?.why}`);
      };
      const timer = setTimeout(fire, ask && cfg.commandVoice !== false ? 45_000 : 8_000);
      timer.unref?.();
      pendingKicks.set(k, { nick, game, line: "", timer, fire });
      return ask && cfg.commandVoice !== false;
    }
    // a message naming the one being kicked went out in chan: the explosion's been told, so the kick
    // follows half a second after it (a little longer for a long message the server sends in pieces)
    function kickAfterTold(chan, text) {
      const p = pendingKicks.get(low(chan));
      if (!p || p.told || !text) return;
      const esc = String(p.nick).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (!new RegExp(`(^|[^\\w])${esc}(?![\\w])`, "i").test(String(text))) return;
      p.told = true;
      clearTimeout(p.timer);
      p.timer = setTimeout(p.fire, 500 + 800 * Math.max(0, Math.ceil(String(text).length / 420) - 1));
      p.timer.unref?.();
    }
    const bombResult = (chan, r, tell) => {
      if (r?.pecked) { const t_ = parlor.bomb.get(chan)?.target; if (t_) extras.add(t_, "duckPecks"); }
      if (r?.boom && r.target && gameKick("bomb", chan, r.target, { ask: true })) r = { ...r, hint: `${r.hint ?? ""}${KICK_ASK}` };
      return clockResult(chan, r, tell, "bomb");
    };
    // A timed game's result (the bomb, or an add-on's), all in the bot's voice. Anything that leaves
    // it ticking (a trick wire, a pass) pauses the clock until the bot's message is out, so the reply
    // costs nobody time. Endings are posted plainly if no reply has carried them in 15 seconds.
    // An add-on's result says it's over with ending: true, and who a hardcore kick is for with kick: nick.
    function clockResult(chan, r, tell, game) {
      if (!r || r.quiet || !r.ok) return tell(r);
      const ending = Boolean(r.ending ?? (r.boom || r.defused));
      // the bot writes the kick line only when it's telling this one, otherwise it's a stock line
      if (r.kick && game !== "bomb" && gameKick(game, chan, r.kick, { ask: ending })) r = { ...r, hint: `${r.hint ?? ""}${KICK_ASK}` };
      if (!ending) {
        // still ticking: told in the bot's voice too, with the clock paused until it's out
        if (cfg.commandVoice === false) return { reply: r.facts ?? r.message };
        const t = r.facts ?? r.message;
        holdClocks(chan, t, game);
        const told = tell({ ...r, hint: `${r.hint ?? ""} The clock is paused until your message is out; keep it short.` }, "in one short message under 250 characters");
        if (typeof told === "string") ensureSent(chan, t, 15_000);
        return told;
      }
      const out = tell(r);
      if (typeof out === "string" && r.facts) ensureSent(chan, r.facts, 15_000);
      return out;
    }
    // Duel results in the bot's voice: a move while the duel is still on (the accept, a dud wire)
    // holds its clock until the message is out; Steady and DRAW alone stay plain and instant.
    function duelResult(chan, r, say) {
      if (!r) return null;
      const voiced = Boolean(say && r.ok && !r.quiet && cfg.commandVoice !== false);
      // a voiced ending takes a few seconds, so the kick waits longer (with a stock line)
      if (r.boom) gameKick("bomb", chan, r.boom, { ask: voiced });
      // a move in a duel still going (the accept, a dud wire): its clock waits for the bot's message
      if (voiced && duels.get(chan)) holdClocks(chan, r.message, "duel");
      return voiced ? say(r) : { reply: r.message };
    }

    // Let open games and polls hear plain answers on IRC (needs openclaw-irc-enhancements), and
    // answer typed commands directly.
    letThrough(ID, async (line) => {
      const { chan } = line;
      if (/^[#&]/.test(String(chan))) outdoor.ducks.heard(chan); // ducks only turn up while people are around
      if (/^[#&]/.test(String(chan))) { heardFrom(chan, line.nick); noteLine(chan, line.nick, line.text); }
      // the swear jar: channel lines only, never the bot's own, never anyone who opted out of logging.
      // Every cuss is counted, but the ding stays out of the way: one short line at a round number, in
      // the bot's voice (plain if that can't happen), never during a game, and at most once every 30
      // minutes per channel (a milestone in between is just counted; ${prefix}jar shows the total).
      // channel bingo: an ordinary line (not a command, not the bot's, not from anyone opted out of
      // logging) can turn a hidden square over, quietly; only a finished line is ever said
      if (/^[#&]/.test(String(chan)) && featureOn(cfg, chan, "bingo") && low(line.nick) !== low(line.botNick) &&
          !String(line.text ?? "").trimStart().startsWith(prefix)) {
        const out = globalThis[Symbol.for("openclaw.irc-enhancements.optedOut")];
        if (!(typeof out === "function" && out(line.nick))) {
          const b = bingo.heard({ chan, nick: line.nick, text: line.text });
          if (b?.found) log.info?.(`${ID}: bingo square ${b.found.square} found in ${chan}`);
          if (b?.won) bingoWon(chan, b.won.text + bingoPay(chan, b.won));
        }
      }
      if (/^[#&]/.test(String(chan)) && featureOn(cfg, chan, "swearJar") && low(line.nick) !== low(line.botNick)) {
        const out = globalThis[Symbol.for("openclaw.irc-enhancements.optedOut")];
        // asking the jar about a word (`jar word shit) doesn't cost anything
        const said = String(line.text ?? "").trimStart();
        const askingJar = said.startsWith(prefix) && ["jar", "swearjar", "cussjar", "swear"].includes(low(said.slice(prefix.length).split(/\s/)[0]));
        const ding = (typeof out === "function" && out(line.nick)) || askingJar ? "" : jar.heard(line.nick, line.text);
        // a saint or a slipped halo is about one person, so it isn't held to the half-hour between dings
        const saintly = ding.startsWith("😇");
        if (ding && !channelBusy(chan) && (saintly || Date.now() - (lastDing.get(low(chan)) ?? 0) >= 30 * 60_000)) {
          if (!saintly) lastDing.set(low(chan), Date.now());
          setTimeout(() => voiceJar(chan, ding), 1500).unref?.(); // after whatever the line itself gets
        }
      }
      // "Juniper: p", "juniper p", "b, Juniper": the guess (or command) without the bot's name
      let text = String(line.text ?? "");
      if (line.botNick) {
        const n = String(line.botNick).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        // "Juniper_" too: the fallback nick the bot can be on for a while after a reconnect
        text = text.replace(new RegExp(`^\\s*@?${n}_*\\s*[:,]?\\s+`, "i"), "");
        // the name at the end ("b, Juniper") goes too, but not from a typed command, where it's the
        // target (`bomb Juniper, `snowball Juniper)
        if (!text.trimStart().startsWith(prefix) && !/^\s*(?:\u0001?ACTION\s|\*\s)/i.test(text)) text = text.replace(new RegExp(`[\\s,]+@?${n}_*\\s*[.!?]*\\s*$`, "i"), "");
      }
      const bareAll = text.replace(/^\s*(?:\u0001?ACTION\s+|\*\s*)/i, "").replace(/\u0001\s*$/, "").trim();
      const isAct = /^\s*(?:\u0001?ACTION\s+|\*\s*)/i.test(text);
      // duels: accept or decline, draw, or cut a wire, without the prefix
      const role = /^[#&]/.test(String(chan)) && !text.trimStart().startsWith(prefix) ? duels.role(chan, line.nick) : null;
      // only a plain yes ("yes!", "bring it on", "you're on"), not any line that starts with "ok" or "sure"
      if (role === "invited" && duels.get(chan) && /^(?:i\s+)?(?:accepts?|yes|yeah|yep|ok(?:ay)?|sure|bring\s+it(?:\s+on)?|you'?re\s+on|let'?s\s+(?:go|do\s+(?:it|this))|fine|i'?m\s+in|game\s+on)(?:[\s,]+(?:then|i\s+accept|let'?s\s+go|bring\s+it(?:\s+on)?))?\W*$/i.test(bareAll)) text = `${prefix}accept`;
      else if (role === "invited" && duels.get(chan) && /^(?:declines?|no|nope|nah|pass|no\s+thanks?)\W*$/i.test(bareAll)) text = `${prefix}decline`;
      else if (role === "drawing" && /^(?:draws?|bang+|fires?|pew+|shoots?|\*?draws?\s+(?:and\s+fires?|(?:his|her|their|my)\s+(?:gun|pistol|revolver)))\W*$/i.test(bareAll)) text = `${prefix}draw`;
      else if (role === "cutting" && duels.awake(chan)) {
        const w = /^\s*(?:cuts?\s+)?(?:the\s+)?([a-z]+)(?:\s+(?:wire|one))?\s*[.!]*\s*$/i.exec(bareAll);
        if (w && duels.get(chan).wires.includes(w[1].toLowerCase())) text = `${prefix}cut ${w[1]}`;
      }
      // "Wtffw sam", typed without the backtick: nobody means anything else by it
      if (!isAct && /^wtff?w(?:\s+(?!(?:is|was|does|did|doesn|isn|has|should|could|can|and|or|command|works?)\b)\S+){0,5}\W*$|^wtffs(?:\s+\S+){1,6}$/i.test(bareAll) && featureOn(cfg, chan, "wtfw")) text = `${prefix}${bareAll}`;
      // "feed the reindeer a carrot", "/me gives it some moss", "/me scratches the duck behind the ears": with something here to feed
      if (/^[#&]/.test(String(chan)) && !text.trimStart().startsWith(prefix) && featureOn(cfg, chan, "ducks")) {
        const v = outdoor.ducks.out(chan), m = v && /^(feeds?|gives?|offers?|throws?|toss(?:es)?)\s+(.{2,70})$/i.exec(bareAll);
        const f = m && !/\?\s*$/.test(bareAll) ? feedParse(m[2], v.name) : null, plainFeed = m && /^feed/i.test(m[1]);
        if (f?.food && f.food.split(" ").length <= 6 && !/puk[eu]|snow\s?ball|hatchet|\baxe\b|shoe|\b(?:hugs?|kiss(?:es)?|pats?|scratch|high.?five|break|chance|second|minute|moment|looks?|guns?|finger|name|middle|space|rest|time|ride|wave)\b/i.test(f.food) && (plainFeed || !/bomb/i.test(f.food)) && (plainFeed ? f.named || !addons.first("busy", chan) : f.named)) text = `${prefix}feed ${f.food}${f.named ? ` to the ${v.name}` : ""}`;
        else if (v && isAct) { const p = /^(?:pets?|pats?|strokes?|scratch(?:es)?|boops?|nuzzles?)\s+(.{2,40}?)(?:\s+(?:on|behind|under)\s+.{2,25})?[.!]*$/i.exec(bareAll); if (p && namesIt(p[1], v.name) && (!/^(?:it|him|her|them)$/i.test(p[1]) || !addons.first("busy", chan))) text = `${prefix}befriend`; }
      }
      // an add-on's plain words ("pass it to sam" while its game is on): first, so they don't get read as a snowball
      if (/^[#&]/.test(String(chan)) && !text.trimStart().startsWith(prefix)) {
        const t = addons.first("rewrite", { text, bare: bareAll, act: isAct, chan, nick: line.nick, line });
        if (typeof t === "string") text = t;
      }
      // "throw it back", "yellow back", "right back at you": said plainly by whoever was just hit
      if (!isAct && /^[#&]/.test(String(chan)) && featureOn(cfg, chan, "snowball") && !text.trimStart().startsWith(prefix) && outdoor.snow.canThrowBack(line.nick) &&
          /^(?:(?:i(?:'ll)?\s+)?throws?\s+(?:it|one)\s+(?:right\s+)?back(?:\s+at\s+\S+)?|throw\s*back|(?:a\s+)?yellow(?:\s+one)?\s+back(?:\s+at\s+\S+)?|(?:right\s+)?back\s+at\s+(?:you|ya|them|him|her|\S+))\W*$/i.test(bareAll))
        text = `${prefix}throwback${/yellow/i.test(bareAll) ? " yellow" : ""}`;
      // snowballs and other things, thrown with /me
      if (isAct && /^[#&]/.test(String(chan)) && featureOn(cfg, chan, "snowball") && !text.trimStart().startsWith(prefix)) {
        let m;
        if ((m = /^(?:throws?|chucks?|lobs?|hurls?|flings?|tosses?)\s+(?:it|one|the\s+snowball|a\s+snowball)\s+(?:right\s+)?back\b/i.exec(bareAll)) && outdoor.snow.canThrowBack(line.nick))
          text = `${prefix}throwback${/yellow/i.test(bareAll) ? " yellow" : ""}`;
        else if ((m = /^(?:throws?|chucks?|lobs?|hurls?|flings?|tosses?|packs?\s+and\s+throws?)\s+(?:a\s+|another\s+|one\s+more\s+)?(yellow\s+)?snow\s*balls?\s+(?:right\s+)?at\s+@?([^\s,.!?]+)/i.exec(bareAll)))
          text = `${prefix}snowball ${m[1] ? "yellow " : ""}${m[2]}`;
        else if ((m = /^(?:throws?|chucks?|lobs?|hurls?|flings?|tosses?)\s+(.{1,40}?)\s+(?:right\s+)?at\s+@?([^\s,.!?]+)\s*[.!]*$/i.exec(bareAll)) &&
          !/\bbomb\b/i.test(m[1]) && (present(chan, m[2]) || low(m[2]) === low(line.botNick)))
          text = `${prefix}throw ${m[2]} ${m[1]}`;
      }
      // A move that arrives just after its bomb (or an add-on's game) went off (the clock beat them to it) is
      // let go quietly: the game's own ending is on its way, and the bot mustn't answer the move as
      // chat, as if it had happened.
      const ended = justEnded.get(low(chan));
      if (ended && Date.now() - ended.at < 20_000 && !text.trimStart().startsWith(prefix) && bareAll.length <= 60 &&
          !(ended.kind === "bomb" && parlor.bomb.isArmed(chan))) {
        const late = ended.kind !== "bomb"
          ? Boolean(addons.first("late", { chan, nick: line.nick, bare: bareAll, ended }))
          : (!ended.holder || low(ended.holder) === low(line.nick)) && // only whoever was holding it; anyone else saying "red" is just talking
            new RegExp(`^(?:cuts?\\s+)?(?:the\\s+)?(?:${WIRES.join("|")})(?:\\s+(?:wire|one))?\\s*[.!]*$`, "i").test(bareAll);
        if (late) { log.info?.(`${ID}: a ${ended.kind} move from ${line.nick} came just after it went off; let go quietly`); return { silent: true }; }
      }
      // the bomb's holder can just say the colour ("red", "cut the blue one")
      const bo = parlor.bomb.isArmed(chan) ? parlor.bomb.get(chan) : null;
      if (bo && low(bo.target) === low(line.nick) && featureOn(cfg, chan, "bomb")) {
        const w = /^\s*(?:cut\s+)?(?:the\s+)?([a-z]+)(?:\s+(?:wire|one))?\s*[.!]*\s*$/i.exec(text);
        if (w && bo.wires.includes(w[1].toLowerCase())) text = `${prefix}cut ${w[1]}`;
      }
      // "eat trout", "cook the salmon": plainly said, when it's in their creel
      if (!isAct && /^[#&]/.test(String(chan)) && !text.trimStart().startsWith(prefix) && featureOn(cfg, chan, "fishing")) {
        const m = /^(eat|cook)\s+((?:(?:the|my|that|this|a|an)\s+)?[a-z' -]{3,30})[.!]*$/i.exec(bareAll);
        if (m && m[2].trim().split(/\s+/).length <= 4 && outdoor.fish.find(line.nick, m[2])) text = `${prefix}${low(m[1])} ${m[2]}`;
      }
      // a duck that's out: "bang", "bef", ".bang" or "!bang" without the prefix
      if (featureOn(cfg, chan, "ducks") && outdoor.ducks.here(chan) && !outdoor.ducks.isWaiting(chan) && !text.trimStart().startsWith(prefix)) {
        const d = /^[.!]?(bang+|shoot|pew+|bef|friend|[a-z]{7,9})\W*$/i.exec(bareAll);
        if (d && /^(?:bang|shoot|pew)/i.test(d[1])) text = `${prefix}bang`;
        else if (d && (/^(?:bef|friend|befriend)$/i.test(d[1]) || editDistance(low(d[1]), "befriend") === 1)) text = `${prefix}bef`; // (one letter off counts)
      }
      // "hatchet", "/me throws a hatchet at it": while there's a duck or a gull about
      if (/^[#&]/.test(String(chan)) && !text.trimStart().startsWith(prefix) && /^(?:(?:throws?|flings?|hurls?|chucks?|lobs?|tosses?)\s+(?:a|an|the|my|his|her|their)\s+)?(?:hatchet|axe)(?:\s+at\s+(?:it|the\s+[\w-]+))?\W*$/i.test(bareAll) &&
        ((featureOn(cfg, chan, "ducks") && outdoor.ducks.here(chan) && !outdoor.ducks.isWaiting(chan)) || (featureOn(cfg, chan, "fishing") && outdoor.fish.gullHere(chan)))) text = `${prefix}hatchet`;
      // "/me puts on "Some Song" by Some Band to attract more fish": music for the next cast. Only when
      // it says fish, or from someone who's been fishing (and then it has to look like a song)
      if (isAct && /^[#&]/.test(String(chan)) && featureOn(cfg, chan, "fishing") && !text.trimStart().startsWith(prefix)) {
        const m = /^(?:puts?\s+on|plays?|blasts?|cranks?(?:\s+up)?|turns?\s+on)\s+(?:some\s+)?(.{2,120}?)(?:\s+(?:(?:to|for)\s+)?(?:attract|lure|call|summon|wake|charm|bring|for)\b.*)?$/i.exec(bareAll);
        const forFish = /\b(?:fish(?:es|ies)?|lake|salmon|halibut|trout)\b/i.test(bareAll.slice((m?.[1]?.length ?? 0) + 4));
        if (m && (forFish || (outdoor.fish.castRecently(line.nick) && /["“”]|\sby\s/i.test(m[1])))) text = `${prefix}tunes ${m[1]}`;
      }
      // fishing: "reel", "slack", "tug", "shoo" without the prefix, while something's on the line
      if (featureOn(cfg, chan, "fishing") && !text.trimStart().startsWith(prefix) && /^[#&]/.test(String(chan))) {
        const fx = outdoor.fish.expects(chan, line.nick);
        let fm;
        const bare = text.replace(/^\s*(?:\u0001?ACTION\s+|\*\s*)/i, "").replace(/\u0001\s*$/, "").trim();
        if (fx.line && /^(?:re{2,}ls?(?:\s+(?:it\s+)?in)?|slack|gives?\s+it\s+slack|lets?\s+it\s+run)\W*$/i.test(bare)) text = `${prefix}${/slack|run/i.test(bare) ? "slack" : "reel"}`;
        // the gull has their catch, and the line's still on it
        else if (fx.gull && /^re{2,}ls?(?:\s+(?:it|the\s+(?:sea)?gull|them(?:\s+both)?|both)(?:\s+in)?|\s+in(?:\s+(?:it|the\s+(?:sea)?gull|both))?)?\W*$/i.test(bare)) text = `${prefix}reel`;
        // a tiring fish answered with "steady", "keep reeling" or "pull": they mean reel
        else if (fx.call === "tire" && /^(?:steady|hold\s+(?:it\s+)?steady|keep\s+reeling|reels?\s+(?:steady|slowly|it\s+steady)|pulls?(?:\s+it\s+in)?|brings?\s+it\s+(?:in|home))\W*$/i.test(bare)) text = `${prefix}reel`;
        else if (fx.tangle && /^(?:tugs?|pulls?|heaves?|yanks?)\W*$/i.test(bare)) text = `${prefix}tug`;
        // "bait worms", "bate cheese": from someone who's been fishing lately
        else if (outdoor.fish.castRecently(line.nick) && (fm = /^(?:baits?|bates?)\s+(?:up\s+)?(?:with\s+)?(?:some\s+|a\s+)?([a-z][a-z ]{1,24}?)\W*$/i.exec(bare)) && (baitKey(fm[1]) || baitKey(fm[1].replace(/s$/, "")))) text = `${prefix}bait ${fm[1]}`;
        // "give it to sam", "give sam the fish", "give my trout to sam": from someone who's been fishing lately
        else if (outdoor.fish.castRecently(line.nick, 30 * 60_000) && (fm = plainGive(bare))) {
          text = `${prefix}give ${fm.to} ${fm.what}`;
          plainGiven.set(low(line.nick), Date.now());
        }
        else if (fx.thief && bare.length <= 40 && /^(?:sh(?:o+|e+w+|u+)s?|scat|scram|go\s+away|get\s+(?:lost|out(?:\s+of\s+here)?)|back\s+off|hey)(?:[\s,]+(?:you|now|off|away|shoo|that|the|stupid|damn|dumb|bad|bird|sea\s*gull|gull|it))*\W*$/i.test(bare)) text = `${prefix}shoo`;
        // "grab it", "grabs the gull", "nab": bare hands on the thief
        else if (fx.thief && /^(?:grabs?|nabs?|snatch(?:es)?|catch(?:es)?)(?:\s+(?:it|the\s+(?:sea)?gull|the\s+bird|that\s+bird))?\W*$/i.test(bare)) text = `${prefix}grab`;
        // a seagull around and no duck: a bare "bang" (or "shoots the gull") is the shotgun
        else if (!outdoor.ducks.here(chan) && outdoor.fish.gullHere(chan) &&
          /^[.!]?(?:bang+|boom+|blam+|pew+|shoots?(?:\s+(?:it|the\s+(?:sea)?gull|at\s+(?:it|the\s+(?:sea)?gull)))?(?:\s+with\s+(?:a|the|my|his|her|their)\s+shotgun)?)\W*$/i.test(bare)) text = `${prefix}bang`;
      }
      // "~fish": a slipped prefix (shift on the same key), taken only before a real command name
      { const t = /^\s*~([a-z0-9]+)\b/i.exec(text);
        if (t && prefix !== "~" && (KNOWN.has(low(t[1])) || ALIASES[low(t[1])])) text = text.replace(/^\s*~/, prefix); }
      line = { ...line, text };
      const c = await command(line).catch((e) => ({ reply: `That didn't work: ${e.message}` }));
      if (typeof c === "string") return `${c}${STAY}`;
      if (c) return c;
      if (featureOn(cfg, chan, "trivia") && !(/^\s*[a-z]\s*[.!]?\s*$/i.test(text) && featureOn(cfg, chan, "wordGames") && words.looksLikeGuess(chan, text)) && trivia.looksLikeAnswer(text, chan)) {
        // checked right here, on the line's own time, not when the bot gets to it (or not at all, when
        // its model is down)
        const c = triviaClocks.get(low(chan)), timed = Boolean(c);
        if (c?.deadline && Date.now() >= c.deadline) { triviaTimeUp(chan); return false; }
        if (c && !c.deadline) armTrivia(chan, "someone answered, so it's out");
        const r = trivia.check({ nick: line.nick, guess: text.trim(), chan });
        played(line.nick);
        if (r.correct && timed) extras.add(line.nick, "clockWins");
        if (!trivia.openIn(chan)) stopTriviaClock(chan);
        const msg = String(r.message ?? "");
        if (timed && trivia.openIn(chan) && cfg.commandVoice !== false) holdClocks(chan, msg, "trivia");
        if (cfg.commandVoice === false) return { reply: msg };
        rememberRelay(chan, msg);
        ensureSent(chan, msg, 25_000);
        return `[trivia] ${line.nick} answered the trivia question, and it's already checked; don't call trivia_answer for it. ` +
          `Announce the result as the host: this game text word for word, plus one short sentence of your own if you like, all in one message under 350 characters: "${msg}"`;
      }
      if (featureOn(cfg, chan, "polls") && polls.looksLikeVote(chan, text))
        return "[poll] Someone is voting in the open poll without using your name. Record it with poll_vote (reply briefly, or NO_REPLY).";
      // A bare guess ("happy", "plaza.") is checked right here, like a typed command: left to the bot,
      // it sometimes took the word as chat ("glad you're happy") and the guess never counted.
      if (featureOn(cfg, chan, "wordGames") && words.looksLikeGuess(chan, text)) {
        const word = text.trim().replace(/[.!?]+$/, "");
        played(line.nick);
        const r = guessWord(chan, line.nick, word);
        const msg = String(r.message ?? "");
        if (cfg.commandVoice === false) return { reply: msg };
        rememberRelay(chan, msg);
        ensureSent(chan, msg, 25_000); // no reply carried it: it goes out plainly (and a late reply is dropped)
        return `[word game] ${line.nick} guessed ${word.toUpperCase()} in the word game, and it's already checked; don't call word_game_guess for it. ` +
          `Announce the result as the host: this game text word for word, plus one short sentence of your own if you like, all in one message under 350 characters: "${msg}"`;
      }
      // guess the number: a bare number is checked right here; hints go out plainly and at once,
      // the win is told in the bot's voice
      if (featureOn(cfg, chan, "numbers") && !madlibs.game(chan) && numbers.looksLikeGuess(chan, text)) {
        const r = numbers.guess({ chan, nick: line.nick, text });
        if (r?.silent) return { silent: true };
        if (r?.ok) played(line.nick);
        if (!r?.ok || cfg.commandVoice === false) return { reply: r?.message ?? "" };
        const msg = String(r.message);
        rememberRelay(chan, msg);
        ensureSent(chan, msg, 25_000);
        return `[number game] ${line.nick} guessed ${text.trim()} in the number game, and it's already checked; don't call any tools for it. ` +
          `Tell it as the host: this game text word for word, plus a few words of your own if you like, all in one short message under ${r.won ? 350 : 200} characters: "${msg}"`;
      }
      // word chain: a single word starting with the right letter is checked right here
      if (featureOn(cfg, chan, "wordChain") && chain.looksLikeWord(chan, text)) {
        const r = await chain.play({ chan, nick: line.nick, text });
        if (r) {
          if (r.ok) played(line.nick);
          if (!r.ok || cfg.commandVoice === false) return { reply: r.message };
          holdClocks(chan, r.message, "chain");
          rememberRelay(chan, r.message);
          ensureSent(chan, r.message, 15_000);
          return `[word chain] ${line.nick} played a word in the word chain, and it's already checked; don't call any tools for it. ` +
            `Tell it as the host in one short message under 200 characters: this game text word for word, plus a few words of your own if you like. The clock is paused until it's out. "${r.message}"`;
        }
      }
      if (featureOn(cfg, chan, "twentyQuestions") && parlor.twentyq.awake(chan) && looksLikeQuestion(text))
        return "[20 questions] A game of 20 Questions is open. If this line is a yes or no question for it, check it with twenty_q_ask; " +
          "if it names one specific thing as a guess (\"is it a cat?\"), use twenty_q_guess; if it's just chat, answer normally or NO_REPLY.";
      if (featureOn(cfg, chan, "madlibs") && madlibs.looksLikeWord(chan, text))
        return `[mad lib] A Mad Lib is open (${madlibs.status(chan).message.replace(/^Mad Lib "[^"]*": /, "")}). If this line is a word for it, record it with madlib_word; if it's just chat, answer normally or NO_REPLY.`;
      return false;
    });

    // Who has spoken lately, per channel: a bomb can only be handed to someone who's around.
    const recent = new Map(); // chan -> Map(nick -> ms)
    // the last few lines per channel (3 minutes), so story cards can be picked by what was just said
    const lastLines = new Map(); // chan -> [{ nick, text, at }]
    const plainGiven = new Map(); // nick -> when their plain words became a give
    // talk of giving a fish that didn't become a command: the bot points to `give, once a day each
    const giveHinted = new Map(); // nick -> day
    const GIVE_TALK = /\b(?:give|gives|giving|hand|hands)\b/i;
    const FISHY = /\b(?:fish|trout|salmon|halibut|grayling|burbot|lingcod|dolly|varden|catch|creel|king|sockeye|boot)\b/i;
    // someone who opted out of logging (irc-enhancements) isn't kept here either: not their lines,
    // not on disk, and nothing wild (an add-on's) picks them
    const optedOut = (nick) => { const f = globalThis[Symbol.for("openclaw.irc-enhancements.optedOut")]; return typeof f === "function" && Boolean(f(nick)); };
    function noteLine(chan, nick, text) {
      if (optedOut(nick)) return;
      const k = low(chan), now = Date.now();
      const l = (lastLines.get(k) ?? []).filter((x) => now - x.at < 3 * 60_000).slice(-5);
      l.push({ nick: String(nick ?? ""), text: String(text ?? "").slice(0, 400), at: now });
      lastLines.set(k, l);
    }
    let recentDirty = false;
    const shownAs = new Map(); // chan -> Map(nick -> nick as they type it)
    function heardFrom(chan, nick) {
      if (!nick) return;
      const m = recent.get(low(chan)) ?? new Map();
      m.set(low(nick), Date.now());
      recent.set(low(chan), m);
      const s = shownAs.get(low(chan)) ?? new Map();
      s.set(low(nick), String(nick));
      shownAs.set(low(chan), s);
      recentDirty = true;
    }
    // who has said something in the last 10 minutes (an add-on's splash zone, and who a wild thing picks)
    // kept on disk, so a plugin reload doesn't forget who's been talking
    const recentFile = path.join(dir, "recent.json");
    try {
      const saved = JSON.parse(fs.readFileSync(recentFile, "utf8"));
      for (const [c, people] of Object.entries(saved ?? {})) for (const [n, at] of Object.entries(people ?? {})) {
        if (!(Date.now() - at < 30 * 60_000) || recent.get(low(c))?.has(low(n))) continue;
        heardFrom(c, n);
        recent.get(low(c)).set(low(n), at);
      }
    } catch { /* nothing saved yet */ }
    function saveRecent() {
      if (!recentDirty) return;
      recentDirty = false;
      const o = {};
      for (const [c, m] of recent) {
        const names = shownAs.get(c);
        for (const [k, at] of m) if (Date.now() - at < 30 * 60_000 && !optedOut(k)) (o[c] ??= {})[names?.get(k) ?? k] = at;
      }
      try {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        fs.writeFileSync(`${recentFile}.tmp`, JSON.stringify(o), { mode: 0o600 });
        fs.renameSync(`${recentFile}.tmp`, recentFile);
      } catch (e) { log.warn?.(`${ID}: couldn't save who's around: ${e}`); }
    }
    const recentKey = Symbol.for(`openclaw.${ID}.recent`);
    if (globalThis[recentKey]) clearInterval(globalThis[recentKey]);
    globalThis[recentKey] = setInterval(saveRecent, 15_000);
    globalThis[recentKey].unref?.();
    const aroundFor = (chan, ms = 10 * 60_000) => [...(recent.get(low(chan)) ?? new Map())]
      .filter(([k, at]) => Date.now() - at < ms && !optedOut(k)).map(([k]) => shownAs.get(low(chan))?.get(k) ?? k);
    const present = (chan, nick) => Date.now() - (recent.get(low(chan))?.get(low(nick)) ?? -Infinity) < 30 * 60_000;
    // in the channel right now, talking or not
    const inRoom = (chan, nick) => { if (present(chan, nick)) return true; try { return Boolean(globalThis[Symbol.for("openclaw.irc-enhancements.people")]?.here?.(chan, nick)); } catch { return false; } };
    // or been here before: a gift, a hug or a challenge that keeps can wait for them
    const known = (chan, nick) => { if (inRoom(chan, nick)) return true; try { return Boolean(globalThis[Symbol.for("openclaw.irc-enhancements.people")]?.seen?.(chan, nick)); } catch { return false; } };
    // a name nobody has here, one letter off from exactly one person who's around
    const nearNick = (chan, name) => { const w = low(name), near = w.length < 3 || known(chan, name) ? [] : [...new Set(aroundFor(chan, 30 * 60_000).filter((n) => editDistance(low(n), w) === 1))]; return near.length === 1 ? near[0] : ""; };
    // how a regular talks (their own lines, from irc-enhancements): { nick, lines }, or null when there's too little or they opted out
    const voiceOf = (chan, name) => {
      const n = String(name ?? "").replace(/^@/, "");
      if (!n || optedOut(n)) return null;
      try {
        const r = globalThis[Symbol.for("openclaw.irc-enhancements.people")]?.sample?.(chan, addons.first("nickFor", n) || n);
        return r && r.lines.length >= 5 && !optedOut(r.nick) && low(r.nick) !== low(cfg.botNick ?? "Delaney") ? r : null;
      } catch { return null; }
    };
    const looksLikeQuestion = (t) => /\?\s*$/.test(t) || /^\s*(is|are|does|do|can|could|would|will|has|have|was|did|should|might)\s+(it|they|you)\b/i.test(t);

    // The bomb: it starts ticking when the bot's announcement goes out (seen on the way out below);
    // if no announcement comes within a minute, it's posted plainly and starts then. When time's
    // up the bot tells the explosion in its own words.
    const waitingBombs = new Map(); // chan -> timer
    function watchBomb(chan, plain) {
      clearTimeout(waitingBombs.get(low(chan)));
      const timer = setTimeout(() => {
        waitingBombs.delete(low(chan));
        if (!parlor.bomb.isWaiting(chan)) return;
        const send = helperSend();
        if (!send) { log.info?.(`${ID}: a bomb in ${chan}, but nothing can announce it`); return; }
        postPlain(chan, plain).then((ok) => { if (ok) armBomb(chan, "announced plainly"); });
      }, cfg.commandVoice === false ? 5_000 : 60_000);
      timer.unref?.();
      waitingBombs.set(low(chan), timer);
    }
    function armBomb(chan, how) {
      clearTimeout(waitingBombs.get(low(chan)));
      waitingBombs.delete(low(chan));
      if (parlor.bomb.arm(chan)) log.info?.(`${ID}: bomb in ${chan} is ticking (${how})`);
    }
    // Fishing on a clock, in the bot's voice. A bite or a fight call is announced by the bot, and its
    // clock starts once that message is out (fishing.arm, on the way out below); after 20 seconds
    // without it, tick hands it back (fallback) and it goes out plainly. Endings are voiced too, and
    // go out plainly if no reply carries them in 20 seconds. Either way, a late reply that carries
    // text already posted plainly is dropped, so nothing shows up twice.
    function voiceFish(p) {
      if (p.fallback) { log.info?.(`${ID}: fishing in ${p.chan}: no announcement in time; posting it plainly`); postPlain(p.chan, p.text); return; }
      if (cfg.commandVoice === false) { postPlain(p.chan, p.text).then(() => { if (p.cue) outdoor.fish.arm(p.chan, p.text); }); return; }
      const note = p.cue
        ? `[fishing] Something's happening on ${p.nick}'s line in ${p.chan}. Tell them in your own voice, in one short message under 200 characters. ` +
          `${FISH_EMOJI}${OPEN_FIRST}and end with this, word for word: "${p.text}" Don't call any tools. Their clock only starts once your message is out, so keep it quick.`
        : `[fishing] In ${p.chan}: tell the channel in your own voice, in one short message under 300 characters. ${FISH_EMOJI}include this word for word: "${p.text}" Don't call any tools.`;
      speak(p.chan, note, { relay: p.text, onFail: () => postPlain(p.chan, p.text).then(() => { if (p.cue) outdoor.fish.arm(p.chan, p.text); }) })
        .then((run) => { if (run && !p.cue) ensureSent(p.chan, p.text, 20_000); });
    }
    // Achievements and level-ups: told in the bot's own voice with the facts word for word. A big
    // batch, or a turn that can't start or doesn't carry them in time, goes out plainly.
    // While a game is going on they wait (checked each minute, up to 5 minutes), so they don't land
    // in the middle of someone's bomb or bite.
    const heldNews = (achievements.state.heldNews ??= { lines: [], since: 0 }); // (saved, so a restart doesn't lose it)
    const startedAt = Date.now();
    function voiceAnnounce(chan, fresh) {
      if (!chan) return;
      if (fresh.length && !heldNews.lines.length) heldNews.since = Date.now();
      heldNews.lines.push(...fresh);
      if (fresh.length) achievements.save();
      if (!heldNews.lines.length) return;
      // just after a restart the bot can't take a turn yet (it would go out through the plain
      // fallback): news waits for the next minute's check
      if (Date.now() - startedAt < 120_000) return;
      if (channelBusy(chan) && Date.now() - heldNews.since < 5 * 60_000) return;
      // as much as fits in one message; the rest a minute later
      let n = 1;
      while (n < heldNews.lines.length && heldNews.lines.slice(0, n + 1).join(" ").length <= 300) n++;
      const lines = heldNews.lines.splice(0, cfg.commandVoice === false ? heldNews.lines.length : n);
      achievements.save();
      const facts = lines.join(" ");
      if (cfg.commandVoice === false || facts.length > 300) return announce(chan, lines);
      speak(chan, `[levels] Game news in ${chan}. Congratulate them in your own voice, in one message under 400 characters: ` +
        `"${facts}" ${RETELL} Name each title exactly as it's written, and say what it was for. Don't call any tools.`,
      { relay: facts, loose: { extra: [...facts.matchAll(/(?:earned |, | and )([A-Z][^()]{1,50}?) \(/g)].map((m) => m[1]) }, onFail: () => postPlain(chan, facts) })
        .then((run) => { if (run) ensureSent(chan, facts, 20_000); });
    }
    // Swear jar news (a ding at a round number, someone's own milestone, a saint, a slipped halo): in the
    // bot's voice with the line word for word, like achievements; plain if voicing is off or fails
    function voiceJar(chan, text) {
      if (cfg.commandVoice === false || String(text).length > 300) return postPlain(chan, text);
      speak(chan, `[jar] Swear jar news in ${chan}. Tell the channel in your own voice, in one message under 300 characters: ` +
        `"${text}" ${RETELL} Add a playful jab, a nudge, or what the money might buy. Don't call any tools.`,
      { relay: text, loose: {}, onFail: () => postPlain(chan, text) })
        .then((run) => { if (run) ensureSent(chan, text, 20_000); });
    }
    // game text posted plainly (a fallback): taken out of what's waiting for a reply, and remembered
    // for two minutes so a late reply carrying it can be dropped
    // game text that's out (plainly, or in a reply from turn runId), kept two minutes
    const postedPlain = new Map(); // chan -> [{ text, at, runId }]
    function markSent(chan, text, runId) {
      const k = low(chan);
      postedPlain.set(k, [...(postedPlain.get(k) ?? []).filter((x) => Date.now() - x.at < 120_000), { text: String(text), at: Date.now(), runId: runId || null }]);
    }
    // Trivia on a clock, only when someone asks for one (`trivia 30, `trivia history hard 2m). The
    // clock starts once the question is out: the bot's message carrying it, or (if that hasn't been
    // seen in 27 seconds) the plain fallback. Answers to a timed question are checked as they're
    // typed; when time runs out the answer is told in the bot's voice.
    const triviaClocks = new Map(); // chan -> { ms, askedAt, question, deadline, timer }
    const openQuestion = (chan) => (trivia.openIn(chan) ? trivia.state.opens[low(chan)] : null);
    const spell = (secs) => (secs >= 60 && secs % 60 === 0 ? `${secs / 60} minute${secs === 60 ? "" : "s"}` : `${secs} seconds`);
    function clockOf(arg) {
      const m = /(?:^|\s)(\d{1,3})\s*(s|secs?|seconds?|m|mins?|minutes?)?(?=\s|$)/i.exec(String(arg ?? ""));
      if (!m) return null;
      const secs = Number(m[1]) * (/^m/i.test(m[2] ?? "") ? 60 : 1);
      if (secs < 10 || secs > 600) return { bad: "A trivia clock can be 10 seconds to 10 minutes." };
      return { ms: secs * 1000, match: m[0] };
    }
    function timedTrivia(chan, r, ms) {
      if (!ms || !r?.ok || !/^[#&]/.test(String(chan))) return r;
      const o = openQuestion(chan);
      if (!o) return r;
      stopTriviaClock(chan);
      const c = { ms, askedAt: o.askedAt, question: o.question, deadline: null, timer: null };
      triviaClocks.set(low(chan), c);
      trivia.setClock(chan, { ms });
      c.timer = setTimeout(() => armTrivia(chan, "no announcement seen, so the plain one"), 27_000);
      c.timer.unref?.();
      return { ...r, message: `${r.message} You have ${spell(ms / 1000)}.` };
    }
    function armTrivia(chan, how) {
      const c = triviaClocks.get(low(chan));
      if (!c || c.deadline) return;
      clearTimeout(c.timer);
      c.deadline = Date.now() + c.ms;
      trivia.setClock(chan, { ms: c.ms, deadline: c.deadline });
      log.info?.(`${ID}: trivia clock started in ${chan} (${how})`);
      c.timer = setTimeout(() => triviaTimeUp(chan), c.ms);
      c.timer.unref?.();
    }
    function stopTriviaClock(chan) {
      const c = triviaClocks.get(low(chan));
      if (c) { clearTimeout(c.timer); triviaClocks.delete(low(chan)); }
    }
    // After a restart: a timed question picks up where its clock was (at least 20 seconds, so nobody
    // loses it to the restart); one that ran out over 10 minutes ago just closes.
    function resumeTrivia() {
      for (const [chan, o] of Object.entries(trivia.state.opens ?? {})) {
        if (!o?.clock || triviaClocks.has(low(chan))) continue;
        const { ms, deadline } = o.clock, now = Date.now();
        if (deadline && now - deadline > 10 * 60_000) { trivia.reveal(chan); continue; }
        const left = Math.min(ms, Math.max(20_000, (deadline ?? now + ms) - now));
        const c = { ms, askedAt: o.askedAt, question: o.question, deadline: now + left, timer: setTimeout(() => triviaTimeUp(chan), left) };
        c.timer.unref?.();
        triviaClocks.set(low(chan), c);
        trivia.setClock(chan, { ms, deadline: c.deadline });
        log.info?.(`${ID}: trivia clock picked up again in ${chan} (${Math.round(left / 1000)}s left)`);
      }
    }
    function triviaTimeUp(chan) {
      const c = triviaClocks.get(low(chan));
      stopTriviaClock(chan);
      const o = openQuestion(chan);
      if (!c || !o || o.askedAt !== c.askedAt) return; // answered, skipped or stopped meanwhile
      const r = trivia.reveal(chan);
      if (!r.ok) return;
      const text = `Time's up! ${r.message}`;
      if (cfg.commandVoice === false) return void postPlain(chan, text);
      speak(chan, `[trivia] Time ran out on the trivia question in ${chan}. Tell it in your own voice, in one message under 300 characters, ` +
        `and include this word for word: "${text}" Don't call any tools.`, { relay: text, fallback: text })
        .then((run) => { if (run) ensureSent(chan, text, 20_000); });
    }
    // Clocks stand still while the bot is telling a move. When a game move comes in that the bot
    // will tell in its own voice, that channel's clocks (the bomb, an add-on's, a duel's countdown or
    // turn, word chain, a timed trivia question) pause; they start again the moment the bot's message
    // carrying the move is out (or the plain fallback goes). Never longer than 30 seconds.
    // Each game's pause is its own: a bomb move doesn't stop a duel's countdown in the same channel.
    const holds = new Map(); // "chan|game" -> { chan, game, texts: [], since, last }
    const justEnded = new Map(); // chan -> { kind: "bomb" or an add-on's game, at }: one that just ran out of time
    const GAMES = ["bomb", "duel", "chain", "trivia"]; // and add-ons' clocks, once they load
    function holdClocks(chan, text, game) {
      if (!/^[#&]/.test(String(chan)) || !text) return;
      const now = Date.now();
      for (const g of game ? [game] : GAMES) {
        const k = `${low(chan)}|${g}`;
        const h = holds.get(k) ?? { chan: low(chan), game: g, texts: [], since: now, last: now };
        h.texts.push(squash(text));
        h.since = now; // a fresh move gets its own 30 seconds
        holds.set(k, h);
      }
    }
    // The bot's own move in a game it's playing (a wire it cut, something it passed on): told in its
    // voice, with the game's clock held until the message is out if the game goes on.
    function botMoveTell(chan, game, r, what = "you made your move") {
      if (!r?.ok || r.quiet || !(r.facts ?? r.message)) return;
      const t = r.facts ?? r.message;
      const ending = Boolean(r.ending ?? (r.boom || r.defused || r.calmed || (r.sprayed && !r.rolled)));
      if (ending) justEnded.set(low(chan), { kind: game, at: Date.now() });
      else holdClocks(chan, t, game);
      if (cfg.commandVoice === false) { postPlain(chan, t); return; }
      speak(chan, `[${game}] You're playing this one yourself, and ${what}. Tell it in your own voice, in first person, in one message under ${ending ? 300 : 250} characters` +
        `${r.hint ? ` (${r.hint})` : ""}${ending ? "" : "; keep it short, the clock is paused until it's out"}. Include this word for word: "${t}" Don't call any tools.`, { relay: t, fallback: t })
        .then((run) => { if (run) ensureSent(chan, t, 20_000); });
    }
    function shiftClocks(chan, ms, game) {
      if (!(ms > 0)) return;
      const is = (g) => !game || game === g;
      if (is("bomb")) parlor.bomb.shift(chan, ms);
      for (const a of addons.list) for (const [g, shift] of Object.entries(a.clocks ?? {})) if (is(g)) { try { shift(chan, ms); } catch (e) { log.warn?.(`${ID}: add-on ${a.id} clock ${g} failed: ${e}`); } }
      if (is("duel")) duels.shift(chan, ms);
      if (is("chain")) chain.shift(chan, ms);
      const c = is("trivia") ? triviaClocks.get(low(chan)) : null;
      if (c?.deadline) {
        c.deadline += ms;
        clearTimeout(c.timer);
        c.timer = setTimeout(() => triviaTimeUp(chan), Math.max(0, c.deadline - Date.now()));
        c.timer.unref?.();
      }
    }
    // brings a held game's clock up to now (called each second, and when the hold ends)
    function catchUp(h) { const now = Date.now(); shiftClocks(h.chan, now - h.last, h.game); h.last = now; }
    // a message going out (the bot's, or a plain post): each hold whose move it carries ends
    function releaseFor(chan, text) {
      const said = squash(text);
      for (const [k, h] of holds) {
        if (h.chan !== low(chan)) continue;
        const i = h.texts.findIndex((t) => t && carries(said, t));
        if (i < 0) continue;
        h.texts.splice(i, 1);
        catchUp(h);
        if (!h.texts.length) holds.delete(k);
      }
    }
    function tickHolds() {
      for (const [k, h] of holds) { catchUp(h); if (Date.now() - h.since > 30_000) holds.delete(k); }
    }
    // A number game's guess by command: hints and the win in the bot's voice (no clock to pause)
    function numberResult(r, say) {
      if (!r) return null;
      if (r.silent) return { silent: true };
      return r.ok ? say(r) : { reply: r.message };
    }
    // A number game nobody's touched in a while: the number told in the bot's voice
    function numbersEnded(x) {
      if (cfg.commandVoice === false) return void postPlain(x.chan, x.text);
      speak(x.chan, `[number game] The number game in ${x.chan} ran out. Say so in your own voice, in one short message, ` +
        `and include this word for word: "${x.text}" Don't call any tools.`, { relay: x.text, fallback: x.text })
        .then((run) => { if (run) ensureSent(x.chan, x.text, 20_000); });
    }
    // A day's play for the streaks: a round-number streak waits with the other news for a quiet moment
    function played(nick) {
      const m = streaks.played(nick);
      // a game played between 2 and 5 in the morning, counted once per night
      // (once a day each, in the channel's own time zone, remembered across restarts)
      // (the hour is the player's own, when their time zone is known; the day is the channel's, as for streaks)
      let own = ""; try { own = globalThis[Symbol.for("openclaw.irc-enhancements.zones")]?.zoneOf?.(nick) || globalThis[Symbol.for("openclaw.chat-games.placeZone")]?.(nick) || ""; } catch { /* the channel's */ }
      let h; try { h = hourIn(Date.now(), own || streaks.timeZone); } catch { h = hourIn(Date.now(), streaks.timeZone); }
      const day = dayKey(Date.now(), streaks.timeZone);
      if (nick && h >= 2 && h < 5) extras.addOnce(nick, "lateNights", day);
      // and between 5 and 8, once a morning; and every day played in October, once a day
      if (nick && h >= 5 && h < 8) extras.addOnce(nick, "earlyBirds", day);
      if (nick && day.slice(5, 7) === "10") extras.addOnce(nick, "octoberGames", day);
      if (m && cfg.defaultChannel && featureOn(cfg, cfg.defaultChannel, "achievements")) voiceAnnounce(cfg.defaultChannel, [m]);
    }
    // the channel completed a line on the bingo card: told in the bot's voice
    // a win pays into the slots wallet: 10 credits for each person on the line, 15 for each star
    // (within today's cap); the game text says who got what
    const BINGO_LINE = 10, BINGO_STAR = 15;
    function bingoPay(chan, won) {
      if (!featureOn(cfg, chan, "slots")) return "";
      const paid = new Map();
      const pay = (n, amt) => { const got = slots.bonus(n, "bingo", amt); if (got) paid.set(n, (paid.get(n) ?? 0) + got); };
      for (const n of won.helpers ?? []) pay(n, BINGO_LINE);
      for (const n of won.stars ?? []) pay(n, BINGO_STAR);
      if (!paid.size) return "";
      const list = [...paid].map(([n, c]) => `${n} ${c}`);
      return ` Credits for the slots wallet: ${list.length < 2 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`}.`;
    }
    function bingoWon(chan, text) {
      if (cfg.commandVoice === false) return void postPlain(chan, text);
      speak(chan, `[bingo] The channel just completed a line on its hidden bingo card. Celebrate in your own voice, in one message under 400 characters, ` +
        `and include this word for word: "${text}" Don't call any tools.`, { relay: text, fallback: text })
        .then((run) => { if (run) ensureSent(chan, text, 20_000); });
    }
    // a game ending on its own (word chain running out, a bingo card's day ending): told in the
    // bot's voice; a bingo card that ends while nobody's around ends silently
    function endedOnOwn(x, label) {
      if (cfg.commandVoice === false) return void postPlain(x.chan, x.text);
      speak(x.chan, `[${label}] ${label[0].toUpperCase()}${label.slice(1)} in ${x.chan} just ended on its own. Say so in your own voice, in one short message, ` +
        `and include this word for word: "${x.text}" Don't call any tools.`, { relay: x.text, fallback: x.text })
        .then((run) => { if (run) ensureSent(x.chan, x.text, 20_000); });
    }
    // A rock paper scissors match between two people ending (both threw, or time ran out): told in
    // the channel in the bot's voice, plainly if no reply carries it in 20 seconds.
    // a blackjack hand left alone stood by itself
    function bjResult(x) {
      if (cfg.commandVoice === false || !/^[#&]/.test(String(x.chan))) return void postPlain(x.chan, x.message);
      speak(x.chan, `[blackjack] ${x.nick}'s hand in ${x.chan} just stood on its own. ${x.hint} Tell it in your own voice, in one message under 350 characters, ` +
        `and include this word for word: "${x.message}" Don't call any tools.`, { relay: x.message, fallback: x.message })
        .then((run) => { if (run) ensureSent(x.chan, x.message, 20_000); });
    }
    function rpsResult(x) {
      if (cfg.commandVoice === false) return void postPlain(x.chan, x.text);
      speak(x.chan, `[rock paper scissors] A match in ${x.chan} just ended. Tell it in your own voice, in one message under 300 characters, ` +
        `and include this word for word: "${x.text}" Don't call any tools.`, { relay: x.text, fallback: x.text })
        .then((run) => { if (run) ensureSent(x.chan, x.text, 20_000); });
    }
    // Any game text still waiting for a reply that this post already contains (a duck's "`bang to
    // shoot it" tail, a bomb's facts) counts as out too, so a late voiced reply can't repeat it.
    // Resolves true once it's sent.
    function postPlain(chan, text) {
      const k = low(chan), t = String(text), said = squash(t);
      const list = relayed.get(k) ?? [];
      const done = list.filter((x) => x.text === t || carries(said, x.text));
      for (const x of done) if (x.text !== t) markSent(chan, x.text, null);
      const left = list.filter((x) => !done.includes(x));
      if (left.length) relayed.set(k, left); else relayed.delete(k);
      markSent(chan, t, null);
      releaseFor(chan, t);
      // not sent after all: a late reply carrying it may still go out
      const unsent = () => { for (const x of [t, ...done.map((d) => d.text)]) { const l = postedPlain.get(k) ?? [], i = l.findLastIndex((y) => y.text === x && !y.runId); if (i >= 0) l.splice(i, 1); } return false; };
      const send = helperSend();
      if (!send) { log.info?.(`${ID}: nothing can post plainly in ${chan}`); return Promise.resolve(unsent()); }
      return Promise.resolve().then(() => send([{ to: chan, text: t }])).then(() => { kickAfterTold(chan, t); return true; }, (e) => { log.warn?.(`${ID}: plain post failed: ${e}`); return unsent(); });
    }
    const squash = (s) => String(s ?? "").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
    // does a message (squashed) carry this game text? A missing full stop at the end doesn't count
    // against it: the bot often ends its message on the game text and drops the final "."
    const carries = (said, text) => {
      const t = squash(text);
      if (!t) return false;
      if (said.includes(t)) return true;
      const core = t.replace(/[.!?]+$/, "");
      return core !== t && core.length >= 12 && said.includes(core);
    };
    // already out: posted plainly, or carried by another turn's reply
    function alreadyPosted(chan, text, runId) {
      const said = squash(text);
      const asked = runId ? prompts.get(runId)?.text : null;
      if (asked && (loosePlain.get(low(chan)) ?? []).some((x) => Date.now() - x.at < 120_000 && asked.includes(x.text) && !toldWrong(text, x.must))) return true;
      return said ? (postedPlain.get(low(chan)) ?? []).some((x) => Date.now() - x.at < 120_000 && (!x.runId || !runId || x.runId !== runId) && carries(said, x.text)) : false;
    }
    const bombKey = Symbol.for(`openclaw.${ID}.bombs`);
    if (globalThis[bombKey]) clearInterval(globalThis[bombKey]);
    globalThis[bombKey] = setInterval(() => {
      tickHolds();
      for (const b of parlor.bomb.expire().map((x) => { justEnded.set(low(x.chan), { kind: "bomb", at: Date.now(), holder: x.target }); return x; }).filter((x) => featureOn(cfg, x.chan, "bomb")).map((x) => (gameKick("bomb", x.chan, x.target, { ask: true }) ? { ...x, hint: `${x.hint}${KICK_ASK}` } : x)))
        speak(b.chan, `[bomb] Time ran out and the bomb in ${b.chan} went off. Tell it in your own voice, all in one message under 350 characters (${b.hint}). ` +
          `${BOMB_EMOJI}open with this, word for word: "${b.facts}" Then your own part. Don't call any tools.`, { relay: b.facts, fallback: b.facts }).then((run) => { if (run) ensureSent(b.chan, b.facts, 20_000); });
      for (const x of parlor.bomb.botMoves()) if (featureOn(cfg, x.chan, "bomb")) botMoveTell(x.chan, "bomb", x.r, "you just cut a wire on the bomb you're holding");
      for (const x of duels.tick()) {
        // Steady and DRAW are the quick draw's clock: plain and at once (and not remembered, so a
        // reply that happens to say "draw!" isn't dropped)
        if (x.live && x.bot) { botMoveTell(x.chan, "duel", { ok: true, ending: false, facts: x.text }, "you just cut a wire in the bomb duel against you"); continue; }
        if (x.live) { Promise.resolve(helperSend()?.([{ to: x.chan, text: x.text }])).catch((e) => log.warn?.(`${ID}: duel post failed: ${e}`)); continue; }
        const voiced = cfg.commandVoice !== false;
        if (x.boom) gameKick("bomb", x.chan, x.boom, { ask: voiced });
        if (!voiced) { postPlain(x.chan, x.text); continue; }
        if (x.bot) { botMoveTell(x.chan, "duel", { ok: true, ending: true, facts: x.text }, "the duel against you just ended"); continue; }
        speak(x.chan, `[duel] The duel in ${x.chan} just ended on its own. Tell it in your own voice, in one message under 300 characters, ` +
          `and include this word for word: "${x.text}" Don't call any tools.`, { relay: x.text, fallback: x.text })
          .then((run) => { if (run) ensureSent(x.chan, x.text, 20_000); });
      }
      const guard = (what, f) => { try { f(); } catch (e) { log.warn?.(`${ID}: the ${what} clock failed: ${e?.stack ?? e}`); } };
      guard("fishing", () => { for (const p of outdoor.fish.tick()) voiceFish(p); });
      guard("rps", () => { for (const x of rps.tick()) if (featureOn(cfg, x.chan, "rps")) rpsResult(x); });
      // a hand that stood on its own is posted even where blackjack has since been switched off
      guard("blackjack", () => { for (const x of blackjack.tick()) bjResult(x); });
      guard("number", () => { for (const x of numbers.tick()) if (featureOn(cfg, x.chan, "numbers")) numbersEnded(x); });
      guard("20 questions", () => parlor.twentyq.tick());
      guard("word chain", () => { for (const x of chain.tick()) if (featureOn(cfg, x.chan, "wordChain")) endedOnOwn(x, "word chain"); });
      guard("bingo", () => { for (const x of bingo.tick()) if (featureOn(cfg, x.chan, "bingo") && aroundFor(x.chan, 10 * 60_000).length) endedOnOwn(x, "bingo"); });
      guard("add-on", () => addons.all("tick")); // add-ons' own clocks (run out, wander in...)
    }, 1000);
    globalThis[bombKey].unref?.();

    // Ducks arriving and leaving: checked every 10 seconds, posted as the bot (or its helper).
    // The classic duck art goes only to people who asked for it (`duckart on), as a private notice,
    // so the channel stays plain words for screen readers.
    function sendDuckArt(chan, art) {
      const fans = art ? outdoor.ducks.artFans() : [];
      const send = fans.length ? helperSend() : null;
      if (!send) return;
      Promise.resolve().then(() => send(fans.map((n) => ({ to: n, text: `${chan}: ${art}`, notice: true }))))
        .catch((e) => log.warn?.(`${ID}: duck art failed: ${e}`));
    }
    // Start a turn of the bot's own in a channel (it speaks first, in its own voice): a background run
    // in the channel's conversation, delivered on its live connection. relay: game text the
    // reply must carry (restored if it's dropped). fallback: posted plainly if the turn can't start.
    const sessionFor = (chan) => `agent:${cfg.agentId || "main"}:irc:group:${low(chan)}`;
    // other plugins (irc-enhancements' birthday greeting) can have the bot say something in its own
    // voice, with a plain fallback, and ask who's been talking lately
    // (no text: a free turn, with nothing it must carry and nothing posted if the turn can't start)
    globalThis[Symbol.for("openclaw.chat-games.voice")] = async (chan, note, text) => {
      const run = await speak(chan, note, text ? { relay: text } : {});
      if (run && text) ensureSent(chan, text, 20_000);
      // (the caller has to know when it never went out either way, so it can try again)
      if (!run && text && (await postPlain(chan, text)) === false) throw new Error("it couldn't be posted");
      return run;
    };
    globalThis[Symbol.for("openclaw.chat-games.around")] = (chan, nick, ms = 30 * 60_000) => Date.now() - (recent.get(low(chan))?.get(low(nick)) ?? -Infinity) < ms;
    async function speak(chan, note, { relay, fallback, onFail, loose } = {}) {
      const id = `${ID}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (relay) rememberRelay(chan, relay, id, loose);
      try {
        if (cfg.commandVoice === false) throw new Error("commandVoice is off");
        // without irc-enhancements' live-send patch a background turn's reply would go out on a
        // second connection under a fallback nick, so post the plain text instead
        if (globalThis[Symbol.for("openclaw.irc.liveSendPatched")] !== true) throw new Error("no live-send patch, so posting it plainly");
        const r = await runTurn(ID, { sessionKey: sessionFor(chan), message: `${note}${STAY}`, deliver: true, idempotencyKey: id });
        log.info?.(`${ID}: asked the bot to speak in ${chan} (run ${r?.runId ?? id})`);
        return r?.runId ?? id;
      } catch (e) {
        log.warn?.(`${ID}: couldn't start a turn in ${chan}: ${e?.message ?? e}`);
        if (fallback) await postPlain(chan, fallback);
        onFail?.();
        return null;
      }
    }
    // A spotted duck goes live (the clock starts, people can shoot or befriend it) when the bot's
    // announcement is actually sent: seen on the way out below. If none comes within 90 seconds,
    // it's announced plainly instead.
    const duckNote = (chan, v = outdoor.ducks.visitor(chan) ?? { name: "duck", what: "a duck" }) => `[duck] ${v.what[0].toUpperCase()}${v.what.slice(1)} just turned up in ${chan}${v.how ? ` (${v.how.replace(/\.$/, "")})` : ""}, and you're the one who spotted it. ` +
      "Tell the channel in your own voice, in one message under 250 characters, how it showed up, however you like (be inventive, and never the same way twice). " +
      `Start with ${v.emoji ?? "the duck emoji"} (another fitting or funny one after it is fine), then ${OPEN_FIRST}and end with this, word for word: "${ARRIVE_TAIL}" Don't call any tools. Nobody can shoot or befriend it until your message is out.`;
    const waitingDucks = new Map(); // chan -> { text, art, timer }
    function watchDuck(chan, p) {
      const k = low(chan);
      clearTimeout(waitingDucks.get(k)?.timer);
      const timer = setTimeout(() => duckFallback(chan), 90_000);
      timer.unref?.();
      waitingDucks.set(k, { text: p.text, art: p.art, timer });
    }
    function goLive(chan, how) {
      const w = waitingDucks.get(low(chan));
      waitingDucks.delete(low(chan));
      clearTimeout(w?.timer);
      if (!outdoor.ducks.announced(chan)) return;
      log.info?.(`${ID}: duck in ${chan} is live (${how})`);
      if (w?.art) queueArt(chan, w.art, 1500);
    }
    function duckFallback(chan) {
      const w = waitingDucks.get(low(chan));
      if (!w || !outdoor.ducks.isWaiting(chan)) return void waitingDucks.delete(low(chan));
      const send = helperSend();
      if (!send) { log.info?.(`${ID}: a duck in ${chan}, but nothing can announce it`); return; }
      postPlain(chan, w.text).then((ok) => { if (ok) goLive(chan, "announced plainly"); });
    }
    // Art for the fans goes out just after the bot's line (or after 20 seconds if no line comes).
    const pendingArt = new Map(); // chan -> { art, timer }
    function queueArt(chan, art, ms = 20_000) {
      if (!art) return;
      const k = low(chan);
      const old = pendingArt.get(k);
      if (old) { clearTimeout(old.timer); sendDuckArt(chan, old.art); }
      const timer = setTimeout(() => { pendingArt.delete(k); sendDuckArt(chan, art); }, ms);
      timer.unref?.();
      pendingArt.set(k, { art, timer });
    }
    function artAfterLine(chan) {
      const p = pendingArt.get(low(chan));
      if (!p) return;
      clearTimeout(p.timer);
      p.timer = setTimeout(() => { pendingArt.delete(low(chan)); sendDuckArt(chan, p.art); }, 1500);
      p.timer.unref?.();
    }
    // wild ducks (and add-ons' wild things) turn up only when there's company: two or more people talking in the
    // last 10 minutes, and no game command in the last minute
    const tooQuietForWild = (c) => Boolean(globalThis[Symbol.for("openclaw.irc-enhancements.quiet")]?.(c)) || aroundFor(c).length < 2 || Date.now() - (lastGameCmd.get(low(c)) ?? 0) < 60_000;
    const hasPlayed = (n) => Boolean(streaks.state?.players?.[low(n)]);
    const duckKey = Symbol.for(`openclaw.${ID}.ducks`);
    if (globalThis[duckKey]) clearInterval(globalThis[duckKey]);
    globalThis[duckKey] = setInterval(async () => {
      for (const p of outdoor.ducks.tick({ busy: (c) => channelBusy(c) || tooQuietForWild(c) }).filter((x) => featureOn(cfg, x.chan, "ducks"))) {
        if (p.kind === "arrive") {
          watchDuck(p.chan, p);
          if (cfg.commandVoice === false) { duckFallback(p.chan); continue; }
          speak(p.chan, duckNote(p.chan), { relay: ARRIVE_TAIL, onFail: () => duckFallback(p.chan) });
        } else {
          queueArt(p.chan, p.art);
          speak(p.chan, `[duck] The ${p.visitor?.name ?? "duck"} in ${p.chan} hung around, but nobody shot it or made friends with it, so it left. ` +
            "Say so in one short line, in your own words. Don't call any tools.", { fallback: p.text });
        }
      }
    }, 10_000);
    globalThis[duckKey].unref?.();

    // Close polls whose time is up; announce through the irc-enhancements helper nick when there is one.
    const key = Symbol.for(`openclaw.${ID}.timer`);
    if (globalThis[key]) clearInterval(globalThis[key]);
    globalThis[key] = setInterval(async () => {
      const done = polls.expire().filter((p) => featureOn(cfg, p.chan, "polls"));
      if (!done.length) return;
      for (const p of done.filter((x) => /^[#&]/.test(x.chan)))
        speak(p.chan, `[poll] The poll in ${p.chan} just closed on its own. Announce the results as the host: this text word for word, ` +
          `plus one short sentence of your own in your usual voice, all in one message under 350 characters. Don't call any tools. "${p.message}"`, { relay: p.message, fallback: p.message })
          .then((run) => { if (run) ensureSent(p.chan, p.message, 20_000); });
    }, 15_000);
    globalThis[key].unref?.();

    // Game text handed to the bot this turn, per channel. If its reply doesn't carry it word for
    // word, the text goes back in (irc-enhancements runs this before its own cleanup).
    // Tied to the turn (run) that got the text when OpenClaw says which one: two overlapping turns
    // ("ugh" then "b" seconds apart) each keep their own, so a reply never gets another turn's text.
    const relayed = new Map(); // chan -> [{ text, at, runId, must? }]
    const loosePlain = new Map(); // chan -> results told freely that went out plainly instead: a late telling is dropped
    // game text that has to reach the channel: if no reply has carried it (it's still waiting in
    // relayed) after ms, it goes out plainly and is dropped, so it can't turn up in a later reply
    // plain: a fuller text to post instead (it must contain the game text), e.g. `wtfw's headline and quip
    function ensureSent(chan, text, ms, { plain } = {}) {
      const k = low(chan);
      const entry = (relayed.get(k) ?? []).findLast?.((x) => x.text === String(text)) ?? (relayed.get(k) ?? []).filter((x) => x.text === String(text)).at(-1);
      if (!entry) return;
      if (plain) entry.plain = plain;
      entry.due = true;
      globalThis.setTimeout(() => { // (even if a newer copy has taken over: the result still has to be told)
        const list = relayed.get(k) ?? [];
        if (!list.includes(entry)) return; // a reply carried it
        relayed.set(k, list.filter((x) => x !== entry));
        log.info?.(`${ID}: no reply carried the game text in ${chan}; posting it plainly`);
        // the game text itself counts as out too, so a late reply carrying it (with its own headline
        // round it, say) is dropped rather than posted as a second copy
        if (plain) markSent(chan, entry.text, null);
        if (entry.must) loosePlain.set(k, [...(loosePlain.get(k) ?? []).filter((x) => Date.now() - x.at < 120_000), { ...entry, at: Date.now() }]);
        postPlain(chan, plain ?? entry.text);
      }, ms + (warm ? 0 : 25_000)).unref?.();
    }
    // the bot answered a finished game command with nothing at all ("NO_REPLY"): it's asked once more, right away,
    // rather than the channel waiting out the clock for a plain line. Silent twice, and the plain line goes out
    function saidNothing(runId) {
      if (!runId || cfg.commandVoice === false) return;
      globalThis.setTimeout(() => {
        for (const [k, list] of relayed) for (const x of list.filter((y) => y.runId === runId && y.due && !y.again)) {
          relayed.set(k, (relayed.get(k) ?? []).filter((y) => y !== x));
          log.info?.(`${ID}: the bot said nothing about a game result in ${x.chan}; asking once more`);
          const plain = x.plain ?? x.text;
          speak(x.chan, `[game result] This already happened in ${x.chan}, and nobody there has been told yet. ${x.must ? `What happened: "${x.text}" ${RETELL} All in one message under 350 characters.`
            : `Tell it in your own voice, all in one message under 350 characters, and include this word for word: "${x.text}"`} Everyone is waiting to hear it, so do say it. Don't call any tools.`, { relay: x.text, fallback: plain, loose: x.loose })
            .then((run) => {
              if (!run) return;
              const e = (relayed.get(k) ?? []).findLast((y) => y.text === x.text); if (e) e.again = true;
              ensureSent(x.chan, x.text, 15_000, plain !== x.text ? { plain } : {});
            });
        }
      }, 1500).unref?.();
    }
    const isSilence = (t) => /^\W*NO_REPLY\W*$/.test(String(t ?? ""));
    // loose: { names, extra } when the bot may tell it in its own words (see lib/ownwords.js)
    function rememberRelay(chan, text, runId, loose) {
      if (!text || !/^[#&]/.test(String(chan))) return;
      const k = low(chan);
      // the same game text again is a new event (a second cast, a second bite): the earlier one being
      // out mustn't make this one count as already posted
      const fresh = squash(text);
      const old = (postedPlain.get(k) ?? []).filter((x) => squash(x.text) !== fresh);
      if (old.length !== (postedPlain.get(k) ?? []).length) postedPlain.set(k, old);
      // stale text is from a turn that ended without a reply and mustn't turn up in a later message
      relayed.set(k, [...(relayed.get(k) ?? []).filter((x) => Date.now() - x.at < (x.runId ? 120_000 : 30_000)),
        { text: String(text), at: Date.now(), runId: runId || undefined, chan, ...(loose ? { loose } : {}),
          ...(loose ? { must: mustOf(text, { names: [...(loose.names ?? []), ...aroundFor(chan, 24 * 3600_000)], extra: loose.extra ?? [], prefix, bit: Boolean(loose.bit), nicknames: cfg.nicknames, self: myNick, you: loose.you ?? "" }) } : {}) }]);
    }
    // OpenClaw doesn't say which turn a message it's sending came from, so it's matched by its text to
    // the model output just before it (llm_output has the turn). Without that, game text handed to
    // one turn could be put into another turn's reply that happened to go out first.
    const outputs = []; // { runId, text, at }
    let warm = false; // the model has answered since the start: until then a reply can take half a minute
    // turns that played a story game (a campaign tool ran, or a recap was asked for): their replies go
    // out as several short lines instead of "say more for the rest"
    const storyRuns = new Map(); // runId, or "chan:#x" when the turn isn't known -> ms
    const markStory = (key) => {
      const now = Date.now();
      for (const [k, at] of storyRuns) if (now - at > 5 * 60_000) storyRuns.delete(k);
      if (key) storyRuns.set(key, now);
    };
    function isStoryReply(chan, runId) {
      if (runId && storyRuns.has(runId)) return true;
      const k = `chan:${low(chan)}`;
      if (storyRuns.has(k) && Date.now() - storyRuns.get(k) < 3 * 60_000) { storyRuns.delete(k); return true; }
      return false;
    }
    const flat = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
    // Each turn's prompt, by run (llm_input): typed-command game text belongs to the turn whose prompt
    // carries it. Without this, a reply from another turn that went out first (an answer to a line
    // said just before the command) got the text, and the command's own reply then said it again.
    const prompts = new Map(); // runId -> { text, at }
    api.on?.("llm_input", (event) => {
      if (!event?.runId) return;
      const now = Date.now();
      const text = String(event.prompt ?? "");
      prompts.set(event.runId, { text, at: now });
      for (const [k, v] of prompts) if (now - v.at > 5 * 60_000) prompts.delete(k);
      for (const list of relayed.values()) for (const x of list) if (!x.runId && text.includes(x.text)) x.runId = event.runId;
    });
    // (seen in either place: which one still has the "NO_REPLY" in it depends on OpenClaw's version)
    api.on?.("agent_end", (event, ctx) => {
      const m = (event?.messages ?? []).findLast?.((x) => x?.role === "assistant"), c = m?.content;
      if (isSilence(typeof c === "string" ? c : (c ?? []).filter?.((x) => x?.type === "text").map((x) => x.text).join(" "))) saidNothing(event?.runId ?? ctx?.runId);
    });
    api.on?.("llm_output", (event) => {
      if (event?.assistantTexts?.length && event.assistantTexts.every((t) => isSilence(flat(t)))) saidNothing(event.runId);
      const text = flat(event?.assistantTexts?.[event.assistantTexts.length - 1]);
      if (!event?.runId || !text) return;
      warm = true;
      const now = Date.now();
      outputs.push({ runId: event.runId, text, at: now });
      while (outputs.length && (outputs.length > 40 || now - outputs[0].at > 180_000)) outputs.shift();
    });
    function runOf(text) {
      const t = flat(text);
      if (!t) return undefined;
      // a very short reply ("lol, true"): only an exact match says whose it is
      if (t.length < 12) return outputs.findLast((o) => o.text === t)?.runId;
      const probes = [t.slice(0, 40), t.slice(Math.max(0, Math.floor(t.length / 2) - 20), Math.floor(t.length / 2) + 20)].filter((x) => x.length >= 12);
      for (let i = outputs.length - 1; i >= 0; i--) if (probes.some((p) => outputs[i].text.includes(p))) return outputs[i].runId;
      return undefined;
    }

    // Story games: a reminder to the bot when someone who has a story going is talking.
    const chanOfKey = (key) => { const m = /:group:([#&][^:]+)$/i.exec(String(key ?? "")); return m ? m[1] : ""; };
    function giveHint(chan) {
      if (!featureOn(cfg, chan, "fishing")) return "";
      const last = (lastLines.get(low(chan)) ?? []).filter((x) => Date.now() - x.at < 60_000).at(-1);
      if (!last || !GIVE_TALK.test(last.text) || String(last.text).trimStart().startsWith(prefix)) return "";
      const k = low(last.nick);
      if (Date.now() - (plainGiven.get(k) ?? 0) < 60_000) return ""; // it already became a give
      if (!FISHY.test(last.text) && !outdoor.fish.castRecently(last.nick, 30 * 60_000)) return "";
      const today = dayKey(Date.now(), streaks.timeZone);
      if (giveHinted.get(k) === today) return "";
      giveHinted.set(k, today);
      return `[fishing] If ${last.nick} means giving a fish to someone: any fish or junk in their creel can be given, with ${prefix}give and a nick ` +
        `(${prefix}give nick last for the one they just caught, or name the fish). Mention that once, briefly. Don't make up rules about what can't be given; a record stays with whoever caught it either way.`;
    }
    api.on?.("before_prompt_build", (event, ctx) => {
      const chan = chanOfKey(ctx?.sessionKey);
      const hint = chan ? giveHint(chan) : "";
      // add-ons' background for what was just said (a game pet's name, say), so the bot doesn't take it for a person
      const lines = chan ? (lastLines.get(low(chan)) ?? []).filter((x) => Date.now() - x.at < 3 * 60_000).map((x) => ({ nick: x.nick, text: x.text })) : [];
      const notes = lines.length ? addons.all("promptNote", { chan, lines }).map(String) : [];
      const v = chan && featureOn(cfg, chan, "ducks") ? outdoor.ducks.out(chan) : null; // (so nobody's told it left when it hasn't)
      if (v) notes.push(`(Background, only if it comes up: ${v.what} is in the channel right now. It hasn't left, and nobody has shot or befriended it yet.)`);
      const r = storyNote(event, ctx, chan);
      if (!hint && !notes.length) return r;
      return { appendContext: [r?.appendContext, hint, ...notes].filter(Boolean).join("\n") };
    });
    function storyNote(event, ctx, chan) {
      // a DM: that person's stories, their private ones included
      const dm = chan ? "" : privateWith(ctx);
      if (dm) {
        if (!featureOn(cfg, cfg.defaultChannel ?? "", "stories")) return undefined;
        const note = stories.context({ nicks: [dm], text: String(event?.prompt ?? "").slice(-600), where: { private: true, nick: dm } });
        return note ? { appendContext: `${note}
This is a private message with ${dm}.` } : undefined;
      }
      if (!chan || !featureOn(cfg, chan, "stories")) return undefined;
      const said = (lastLines.get(low(chan)) ?? []).filter((x) => Date.now() - x.at < 3 * 60_000).map((x) => x.text).join(" ");
      const note = stories.context({ nicks: aroundFor(chan, 3 * 60_000), text: said });
      return note ? { appendContext: note } : undefined;
    }

    // after a reply is dropped (its game text already went out), the gateway posts its own
    // "No answer was returned" for the empty turn; that one goes too
    const droppedAt = new Map();
    const failNotes = new FailNotes();
    // 20 Questions: turns that called its tools; only their replies get the secret masked
    const twentyqRuns = new Map(); // runId -> at
    const twentyqAt = new Map(); // chan -> when a 20 Questions tool last ran there
    const noteTwentyq = (chan, runId) => {
      const now = Date.now();
      for (const [k, at] of twentyqRuns) if (now - at > 10 * 60_000) twentyqRuns.delete(k);
      if (runId) twentyqRuns.set(runId, now);
      twentyqAt.set(low(chan), now);
    };
    onOutgoing(ID, (o) => {
      // the gateway's own notes for an empty turn never help the channel
      if (/^\s*No answer was returned\b/i.test(String(o.text ?? "")) && /^[#&]/.test(String(o.chan ?? ""))) {
        log.info?.(`${ID}: dropped the "No answer was returned" note in ${o.chan}${Date.now() - (droppedAt.get(low(o.chan)) ?? 0) < 20_000 ? " (after a dropped reply)" : ""}`);
        return { text: "" };
      }
      // "New session started." after the idle or daily reset is noise; it stays when an owner typed /new or /reset
      if (/^\s*New session started\.?\s*$/i.test(String(o.text ?? "")) && /^[#&]/.test(String(o.chan ?? ""))
        && !(lastLines.get(low(o.chan)) ?? []).some((x) => Date.now() - x.at < 60_000 && /(^|[:,]\s*)\/(new|reset)\b/i.test(x.text))) {
        log.info?.(`${ID}: dropped the automatic "New session started." in ${o.chan}`);
        return { text: "" };
      }
      // "Agent was aborted", "Nothing was running" and the like: only worth saying right after someone typed /stop
      if (/^\s*(?:\u2699\ufe0f?\s*)?(?:Agent was aborted|Cancellation was incomplete|Nothing was running)\b/iu.test(String(o.text ?? "")) && /^[#&]/.test(String(o.chan ?? ""))
        && !(lastLines.get(low(o.chan)) ?? []).some((x) => Date.now() - x.at < 60_000 && /(^|[:,]\s*)\/(stop|abort|cancel)\b/i.test(x.text))) {
        log.info?.(`${ID}: dropped an abort note in ${o.chan}`);
        return { text: "" };
      }
      let failed = null; // it's nothing but the gateway's failed-request note
      let front; // the reply with something taken off: a failed-request note, a doubled line
      // The gateway's note for a failed model request, in a channel: tacked onto game text that did go
      // out, the note goes and the game text stays; on its own, "Couldn't sign in" (which is what a
      // content refusal used to look like) becomes the plain "having trouble" line.
      if (/^[#&]/.test(String(o.chan ?? ""))) {
        const cur = String(o.text ?? "");
        const m = failNote(cur);
        if (m?.index > 0) {
          log.info?.(`${ID}: took a failed-request note off game text in ${o.chan}`);
          front = cur.slice(0, m.index).trimEnd(); // (and the rest of the checks below still see the game text)
          o = { ...o, text: front };
        } else if (m) failed = m;
      }
      // the duck's closing line sometimes comes out twice, once at the front: the front one goes
      {
        const cur = String(o.text ?? "");
        if (cur.trimStart().startsWith(ARRIVE_TAIL) && cur.indexOf(ARRIVE_TAIL, cur.indexOf(ARRIVE_TAIL) + ARRIVE_TAIL.length) > 0) {
          front = cur.trimStart().slice(ARRIVE_TAIL.length).trimStart();
          o = { ...o, text: front };
          log.info?.(`${ID}: took a doubled duck line off the front of a reply in ${o.chan}`);
        }
      }
      const rid = o.runId ?? runOf(o.text);
      const story = isStoryReply(o.chan, rid);
      const fx = outgoingFix({ ...o, runId: rid, failed: Boolean(failed) });
      let out = fx.fixed ?? front;
      if (failed) {
        // game text was waiting for this reply: it goes out without the note. Nothing waiting: a plain
        // line about it, once in a while, instead of the gateway's own words every time
        if (!out) {
          const text = failNotes.say(o.chan, failed.kind);
          log.info?.(`${ID}: ${text ? "reworded" : "dropped"} a failed-request note (${failed.kind}) in ${o.chan}`);
          return { text };
        }
        log.info?.(`${ID}: took a failed-request note (${failed.kind}) off game text in ${o.chan}`);
      }
      let game = fx.game; // this line carries game text: keep it in one line
      // the bot sometimes wraps the game text in quotation marks; a screen reader reads those out
      // ("quote ... quote"), so they come off
      for (const t of fx.texts ?? []) {
        const core = String(t).trim().replace(/[.!?]+$/, "");
        if (core.length < 12) continue;
        const esc = core.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(`["“”]\\s*(${esc}[.!?]*)\\s*["“”]`);
        const cur = String(out ?? o.text ?? "");
        if (re.test(cur)) out = cur.replace(re, "$1");
      }
      // the bot's own sentence saying the result again ("got it in 7.6 seconds" right before
      // "amy: 7.6 seconds."): it goes, and the game text stays
      {
        const cur = String(out ?? o.text ?? "");
        const cut = dropEchoes(cur, [...(fx.texts ?? []), ...(outdoor.ducks.isWaiting(o.chan) ? [ARRIVE_TAIL] : [])]);
        if (cut !== cur) { out = cut; log.info?.(`${ID}: took a sentence repeating the game text out of a reply in ${o.chan}`); }
      }
      // game text that starts with a nick ("amy: It's slowing down...") goes first: her lead-in
      // glued in front of it ("Still rolling out there: amy: It's...") reads as one squashed line
      for (const t of fx.texts ?? []) {
        if (!/^[^\s:]{2,32}: /.test(t)) continue;
        const cur = String(out ?? o.text ?? ""), i = cur.indexOf(t);
        if (i <= 0) continue;
        const lead = cur.slice(0, i).trim(), after = cur.slice(i + t.length).trim();
        const keepLead = lead && !/[:\u2014\u2013-]$/.test(lead) ? lead : "";
        out = [t, after, keepLead].filter(Boolean).join(" ");
        log.info?.(`${ID}: moved game text to the front of a reply in ${o.chan}`);
      }
      if (outdoor.ducks.isWaiting(o.chan) && carries(squash(out ?? o.text), ARRIVE_TAIL)) {
        game = true;
        goLive(o.chan, `the bot's announcement${o.runId ? `, run ${o.runId}` : ""}`);
      }
      // an add-on's announcement going out (true: it started a game's clock), or anything else it watches for
      // ({ text }: the add-on's own tidying of that line; { drop: true }: it doesn't go out, the add-on has something coming)
      const said = addons.all("outgoing", { chan: o.chan, raw: String(o.text ?? ""), text: String(out ?? o.text ?? ""), runId: o.runId });
      if (!game && said.some((x) => x?.drop === true)) { droppedAt.set(low(o.chan), Date.now()); return { text: "" }; }
      for (const x of said) if (x === true) game = true; else if (typeof x?.text === "string" && x.text.trim()) out = x.text;
      if (parlor.bomb.isWaiting(o.chan) && String(out ?? o.text ?? "").includes("The wires are ")) {
        game = true;
        armBomb(o.chan, `the bot's announcement${o.runId ? `, run ${o.runId}` : ""}`);
      }
      // a late reply carrying game text that already went out plainly: dropped, so it isn't there twice
      if (alreadyPosted(o.chan, out ?? o.text, rid)) {
        log.info?.(`${ID}: dropped a reply in ${o.chan}: its game text already went out`);
        droppedAt.set(low(o.chan), Date.now());
        return { text: "" };
      }
      for (const t of fx.texts ?? []) if (carries(squash(out ?? o.text), t)) markSent(o.chan, t, rid);
      for (const t of fx.told ?? []) { markSent(o.chan, t, rid); releaseFor(o.chan, t); }
      releaseFor(o.chan, out ?? o.text);
      const tq = triviaClocks.get(low(o.chan));
      if (tq && !tq.deadline && carries(squash(out ?? o.text), tq.question)) { game = true; armTrivia(o.chan, `the bot's announcement${o.runId ? `, run ${o.runId}` : ""}`); }
      const fishClocks = outdoor.fish.arm(o.chan, String(out ?? o.text ?? ""));
      if (fishClocks.length) { game = true; log.info?.(`${ID}: fishing clock started in ${o.chan} (the bot's announcement)`); }
      // 20 Questions: the secret never goes out while the game is on
      const names = parlor.twentyq.secretNames(o.chan);
      const tqTurn = rid ? twentyqRuns.has(rid) : Date.now() - (twentyqAt.get(low(o.chan)) ?? 0) < 60_000;
      if (names.length && tqTurn) {
        const before = String(out ?? o.text ?? "");
        let t = before;
        for (const n of names) t = t.replace(new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(e?s)?\\b`, "gi"), "(the secret)");
        if (t !== before) { log.info?.(`${ID}: kept the 20 Questions secret out of a reply in ${o.chan}`); out = t; }
      }
      artAfterLine(o.chan);
      // "honestly" is a filler she's told to drop and keeps reaching for: it comes off her own words
      // (never inside game text, which doesn't use it)
      {
        const cur = String(out ?? o.text ?? "");
        const cleaned = dropSlights(dropHonestly(cur));
        if (cleaned !== cur) { out = cleaned; log.info?.(`${ID}: took a filler or a slight out of a reply in ${o.chan}`); }
      }
      // two games' texts in one reply (a cast and a feed answered together): one message each, the
      // later ones a moment after
      if (game) {
        const parts = splitAtGameTexts(String(out ?? o.text ?? ""), fx.texts ?? []).map((t) => fitLine(t, fx.texts ?? []) ?? t);
        if (parts.length === 1 && (fx.texts ?? []).length > 1) out = parts[0];
        if (parts.length > 1) {
          out = parts[0];
          log.info?.(`${ID}: split a reply carrying ${parts.length} games' texts in ${o.chan}`);
          parts.slice(1).forEach((t, i) => setTimeout(() => postPlain(o.chan, t), 1200 * (i + 1)).unref?.());
        }
      }
      // a hardcore kick waiting on this message goes half a second after it
      kickAfterTold(o.chan, String(out ?? o.text ?? ""));
      // a weather report the model balked at ("I can't do impressions of..."): the plain one goes out instead
      { const w = wtfwWatch.get(low(o.chan)), cur = String(out ?? o.text ?? "");
        if (w?.plain && Date.now() - w.at < 60_000 && !cur.includes(w.facts) && /\b(?:can['’]?t|cannot|won['’]?t|don['’]?t|not going to|not comfortable|shouldn['’]?t)\b[^.]{0,80}\b(?:impressions?|imperson\w*|voices?|imitat\w*|likeness|real (?:person|people|individual)|persona)\b/i.test(cur)) {
          log.info?.(`${ID}: the weather came back as a refusal; the plain report instead`);
          relayed.set(low(o.chan), (relayed.get(low(o.chan)) ?? []).filter((x) => x.text !== w.facts));
          out = w.plain;
        } }
      // a weather report going out: remembered, so the next one says something else
      const ww = wtfwWatch.get(low(o.chan));
      if (ww && Date.now() - ww.at < 120_000 && String(out ?? o.text ?? "").includes(ww.facts)) { wtfwWatch.delete(low(o.chan)); wtfw.noteSaid(String(out ?? o.text ?? ""), ww.facts); }
      // "...waddles off.`bang": the model drops the space before a command now and then
      { const cur = String(out ?? o.text ?? ""), sp = cur.replace(/([.!?,;:)])`(?=[a-z])/gi, "$1 `"); if (sp !== cur) out = sp; }
      // the bot pays for its own swearing (not for reading out the jar's words, a vote or the cuss dictionary)
      if (/^[#&]/.test(String(o.chan ?? "")) && featureOn(cfg, o.chan, "swearJar") && Date.now() - (jarAsked.get(low(o.chan)) ?? 0) > 45_000) {
        const cur = String(out ?? o.text ?? "");
        if (!/^\s*(?:🗳|📖|🏆|🤬|🫙)/u.test(cur)) jar.ownLine(cur);
      }
      // irc-enhancements splits chatty replies into several lines; game lines stay whole
      if (story && globalThis[Symbol.for("openclaw.irc-enhancements.outgoingLines")] === true) return { text: out, lines: true };
      if (game && globalThis[Symbol.for("openclaw.irc-enhancements.outgoingWhole")] === true) return { text: out, whole: true };
      return out;
    });
    // a reply that can't be used at all (the model's own planning, a stock refusal): irc-enhancements
    // drops it and asks for the game text it was carrying, to send that by itself
    { const mine = globalThis[Symbol.for("openclaw.irc-enhancements.outgoing")]?.get?.(ID);
      if (mine) mine.gameText = ({ chan, runId }) => (/^[#&]/.test(String(chan ?? "")) ? outgoingFix({ chan, text: "", runId, failed: true }).fixed ?? "" : ""); }
    function outgoingFix({ chan, text, runId, failed }) {
      const k = low(chan);
      if (!runId && isDirectOut(chan, text)) return { fixed: undefined, game: false };
      const all = (relayed.get(k) ?? []).filter((x) => Date.now() - x.at < 120_000);
      // this message's own turn, plus text with no turn attached (typed commands)
      // its own turn's text when there is some; otherwise typed-command text (no turn) that's still fresh
      const exact = runId ? all.filter((x) => x.runId === runId) : [];
      // typed-command text (no turn yet) never goes into a reply from a turn whose prompt didn't carry it
      const ownPrompt = runId ? prompts.get(runId)?.text : undefined;
      let mine = exact.length ? exact : all.filter((x) => (!x.runId || (!runId && squash(text).length >= 12)) && Date.now() - x.at < 30_000 && (ownPrompt == null || ownPrompt.includes(x.text)));
      // two commands close together and no telling whose reply this is: only the results it really tells, or else the
      // oldest (turns answer in order). The others keep waiting for their own reply, which is checked against them
      if (!runId && !failed && mine.length > 1) {
        const hit = mine.filter((x) => carries(squash(text), x.text) || (x.must && !toldWrong(text, x.must)));
        mine = hit.length ? hit : [mine[0]];
      }
      const rest = all.filter((x) => !mine.includes(x));
      if (rest.length) relayed.set(k, rest); else relayed.delete(k);
      const list = mine;
      if (!list.length) return { fixed: undefined, game: false };
      // no reply at all, only a failed-request note: the game text goes out by itself
      if (failed) {
        // (as it reads on its own: a duck's whole arrival, not just the closing line)
        const t = list.map((x) => (x.text === ARRIVE_TAIL ? waitingDucks.get(k)?.text : x.plain) ?? x.text);
        return { fixed: t.join(" "), game: true, texts: t, told: list.map((x) => x.text) };
      }
      // told in the bot's own words: right as it is when the names, numbers and commands are all there
      if (list.length === 1 && list[0].must && !carries(squash(text), list[0].text)) {
        const wrong = Buffer.byteLength(String(text), "utf8") > 680 ? "too long" : toldWrong(text, list[0].must);
        if (!wrong) return { fixed: undefined, game: true, texts: [], told: [list[0].text] };
        log.info?.(`${ID}: the bot's own telling in ${chan} ${wrong}; sent the game text instead`);
        return { fixed: list[0].text, game: true, texts: [list[0].text] };
      }
      let fixed = restoreGameText(text, list.map((x) => x.text));
      if (fixed) log.info?.(`${ID}: the reply in ${chan} reworded the game text; restored it`);
      // the turn that was handed the game text answered with none of it: a result it made up ("too
      // soon, it hadn't nibbled" when the fish was hooked), so the game text goes out instead
      else if (exact.length && !list.some((x) => carries(squash(text), x.text))) {
        fixed = list.map((x) => x.text).join(" ");
        log.info?.(`${ID}: the reply in ${chan} left out its game text and said something else; sent the game text instead`);
      }
      // (several texts at once go out one by one, each fitted then: see splitAtGameTexts)
      const fit = list.length > 1 ? undefined : fitLine(fixed ?? text, list.map((x) => x.text));
      if (fit) { fixed = fit; log.info?.(`${ID}: trimmed a game reply in ${chan} to fit two IRC lines`); }
      return { fixed, game: true, texts: list.map((x) => x.text) };
    }
    // A game reply may take up to two IRC lines (irc-enhancements breaks it at a sentence end);
    // longer, and OpenClaw would break it mid-sentence. Too long: drop the bot's own sentences after the game text,
    // then before it. The game text itself is never cut. Returns the new text, or undefined.
    function fitLine(text, gameTexts, max = 680) {
      const bytes = (x) => Buffer.byteLength(x, "utf8");
      const t = String(text ?? "");
      if (bytes(t) <= max) return undefined;
      const g = gameTexts.map(String).filter((x) => t.includes(x)).sort((a, b) => b.length - a.length)[0];
      if (!g) return undefined;
      const at = t.indexOf(g);
      const SENT = /(?<=[.!?…]["'”’)\]]*)\s+(?=\S)/u;
      let pre = t.slice(0, at).trim().split(SENT).filter(Boolean);
      let post = t.slice(at + g.length).trim().split(SENT).filter(Boolean);
      const join = () => [...pre, g, ...post].join(" ").replace(/\s+([.,!?])/g, "$1").trim();
      while (bytes(join()) > max && post.length) post.pop();
      while (bytes(join()) > max && pre.length) pre.shift();
      return join() === t ? undefined : join();
    }

    api.registerTool((tctx) => {
      const from = nickOf(tctx?.requesterSenderId) || "someone";
      const chan = chanFor(tctx, cfg.defaultChannel);
      const owner = isOwner(tctx, owners);
      const out = (r) => ({ content: [{ type: "text", text: r.message ?? r.text }], details: { ok: r.ok } });
      // Game text: handed over as a quote to pass on intact. The model can't see the answer, so
      // anything it works out itself is a guess; its voice goes around the facts.
      const relay = (r) => (rememberRelay(chan, r.message, tctx?.runId), { content: [{ type: "text", text:
        `Game text: "${r.message}" ` +
        "You're the host: put this game text in your reply word for word, and add one short sentence of your own in your usual voice before or after it (a reaction, a tease, encouragement), every time, all in one message under 350 characters. " +
        "Only the game text is fixed: don't reword it or restate its letters, numbers or patterns in your own words, don't work anything out yourself (you can't see the answer), and never mention tool names. If it says the game is over, it's over." + STAY }],
        details: { ok: r.ok } });
      const p0 = (props, required) => ({ type: "object", additionalProperties: false, properties: props, ...(required ? { required } : {}) });
      // Saved story games: a character and an adventure that carry on across sessions. The bot tells
      // the story; these keep the record, so nothing hangs on the bot's own memory.
      // a DM is private: private stories show up only there, with their own players
      const dm = privateWith(tctx);
      const where = { private: Boolean(dm), nick: dm };
      const storyTools = () => {
        const who = { type: "string", description: "The player's nick, if it isn't the person you're answering" };
        const title = { type: "string", description: "The story's title, when the player has more than one" };
        return [
          {
            name: "campaign_start",
            description: "Start a saved story game: an adventure or role-play that carries on across days and sessions until its ending (the character dies, gets rich, wins a kingdom...). Use it when someone wants a long-running story with a character, not for a one-off tale. Save the character sheet in detail, from what the player told you; anything you had to invent (even a name) is a placeholder they can change. Set the scene and stop at their first choice: don't play their character for them.",
            parameters: p0({ title: { type: "string" }, player: who, players: { type: "array", items: { type: "string" }, description: "Other players joining in" },
              character: { type: "string", description: "The character sheet: name, build, skills, gear, quirks" },
              ending: { type: "string", description: "How the story can end (win and lose conditions)" },
              setting: { type: "string", description: "The world and starting situation" },
              tone: { type: "string", description: "One line on the style: gritty, slapstick, slow-burn horror..." },
              private: { type: "boolean", description: "Keep it private: it only comes up in a private message with its players. Started in a private message, it's private unless they say otherwise." } }, ["title"]),
            async execute(_id, p) { return out(stories.start({ where, chan, by: from, player: p?.player, players: p?.players ?? [], title: p?.title, character: p?.character, ending: p?.ending, setting: p?.setting, tone: p?.tone, private: p?.private })); },
          },
          {
            name: "campaign_load",
            description: "Load a saved story game: the character sheet, where things stand, a summary, and the latest scenes. Call it whenever a player picks their story back up, before you continue it, and whenever you're unsure of a detail. Never make up past events: if it isn't in the save, it didn't happen.",
            parameters: p0({ player: who, title, card: { type: "string", description: "Just one story card, by name" } }),
            async execute(_id, p) { return out(stories.load({ where, nick: p?.player || from, title: p?.title, card: p?.card })); },
          },
          {
            name: "campaign_save",
            description: "Save progress in a story game, after every scene: scene is one line on what just happened (who, what, the result). fields sets details that changed, each as complete current text " +
              "(it replaces the old value): character, location, inventory, money, health, quests, party, world, notes, or any short name; story is a short running summary of the whole tale so far, " +
              "kept up to date; tone is one line on the style. An empty value removes a field. facts_add: things now settled for good, short (who died, a promise, a secret revealed); " +
              "facts_remove: by number or text, only when the story itself undoes one. People, places and factions go on story cards (campaign_card), not in fields. " +
              "Use the random tool for dice and chances, never decide them yourself.",
            parameters: p0({ player: who, title, scene: { type: "string" },
              fields: { type: "object", additionalProperties: { type: "string" }, description: "Field name to its full new text" },
              players: { type: "array", items: { type: "string" }, description: "Players joining the story" },
              facts_add: { type: "array", items: { type: "string" } }, facts_remove: { type: "array", items: { type: "string" } },
              went: { type: "string", enum: ["as expected", "not as expected"], description: "How the scene went, for the oracle's chaos (dice stories only)" },
              privacy: { type: "string", enum: ["private", "shared"], description: "Only when the player asks: private keeps the story to private messages with its players; shared lets it come up in the channel again" } }),
            async execute(_id, p) {
              return out(stories.update({ where, nick: p?.player || from, title: p?.title, fields: p?.fields ?? {}, scene: p?.scene, players: p?.players,
                facts_add: p?.facts_add ?? [], facts_remove: p?.facts_remove ?? [], went: p?.went, privacy: p?.privacy, by: from, owner }));
            },
          },
          {
            name: "campaign_card",
            description: "Add or update a story card: one person, place, faction or thing in a story game, with what matters about it (who they are, how they talk, what they want, how they feel about the player). " +
              "It's brought back to you whenever its name comes up, so recurring characters stay the same. Make one as soon as someone or somewhere will matter again; update it when it changes. Empty text removes it.",
            parameters: p0({ player: who, title, name: { type: "string" }, text: { type: "string" },
              keys: { type: "array", items: { type: "string" }, description: "Other words that should bring it up (nicknames, titles)" } }, ["name", "text"]),
            async execute(_id, p) { return out(stories.card({ where, nick: p?.player || from, title: p?.title, name: p?.name, keys: p?.keys, text: p?.text, by: from, owner })); },
          },
          {
            name: "story_rules",
            description: "Show a story game's rules dial, or change it when the player asks (it's their call, never yours): story is pure story with no dice (the default), light rolls only on risky, uncertain moments, crunchy rolls for anything risky and tracks numbers. luck: points per session (default 3).",
            parameters: p0({ player: who, title, mode: { type: "string", enum: ["story", "light", "crunchy"] }, luck: { type: "number" } }),
            async execute(_id, p) { return out(stories.setRules({ where, nick: p?.player || from, title: p?.title, mode: p?.mode, luck: p?.luck, by: from, owner })); },
          },
          {
            name: "story_check",
            description: "Roll a check in a story game that uses dice (light or crunchy): two six-sided dice plus edge. Say yes or roll: only roll when the outcome is truly uncertain and failing would be interesting; things the character is good at just work. " +
              "edge: -2 bad odds, 0 average, +1 trained, +2 expert, +3 master. Narrate the result honestly: a miss changes the situation, it never stops the story or decides how their character feels.",
            parameters: p0({ player: who, title, what: { type: "string", description: "What they're trying, in a few words" }, edge: { type: "number" } }, ["what"]),
            async execute(_id, p) { return out(stories.check({ where, nick: p?.player || from, title: p?.title, what: p?.what, edge: p?.edge, by: from })); },
          },
          {
            name: "story_luck",
            description: "Spend one of the player's luck points, only when they say they want to: reroll the last roll, or works (the last roll, or the next try, just works).",
            parameters: p0({ player: who, title, how: { type: "string", enum: ["reroll", "works"] } }, ["how"]),
            async execute(_id, p) { return out(stories.useLuck({ where, nick: p?.player || from, title: p?.title, how: p?.how, by: from, owner })); },
          },
          {
            name: "story_track",
            description: "Tracked numbers in a story game (gold, health, darts...). Only track what the player wants counted: ask before adding something. Give name alone to see it, set or change (+n / -n) to update, remove to stop. " +
              "end (like \"<= 0\" or \">= 10000\") with end_label marks one of their endings: when it's reached you're told, and you ask them whether to end there; never end it yourself. With no name, lists them.",
            parameters: p0({ player: who, title, name: { type: "string" }, set: { type: "number" }, change: { type: "number" }, min: { type: "number" }, max: { type: "number" },
              end: { type: "string" }, end_label: { type: "string" }, remove: { type: "boolean" } }),
            async execute(_id, p) {
              return out(stories.track({ where, nick: p?.player || from, title: p?.title, by: from, owner, name: p?.name, set: p?.set, change: p?.change, min: p?.min, max: p?.max, end: p?.end, endLabel: p?.end_label, remove: p?.remove === true }));
            },
          },
          {
            name: "story_oracle",
            description: "Ask the oracle a yes or no question about the world in a story game that uses dice (is the guard asleep? is the ship still in port?), when you're unsure and want the world to surprise you too. " +
              "Never about what the player's character does or feels. Chaos rises when scenes go unexpectedly (campaign_save went), and sometimes it throws in a random event.",
            parameters: p0({ player: who, title, question: { type: "string" }, likelihood: { type: "string", enum: ["certain", "likely", "even", "unlikely", "very unlikely"] } }, ["question"]),
            async execute(_id, p) { return out(stories.oracle({ where, nick: p?.player || from, title: p?.title, question: p?.question, likelihood: p?.likelihood, by: from })); },
          },
          {
            name: "campaign_end",
            description: "End a story game when it reaches its ending (the character died, won, retired) or the player wants to stop for good. It stays saved to look back on.",
            parameters: p0({ player: who, title, outcome: { type: "string", description: "How it ended" } }, ["outcome"]),
            async execute(_id, p) { return out(stories.end({ where, nick: p?.player || from, title: p?.title, outcome: p?.outcome, by: from, owner })); },
          },
          {
            name: "campaign_manage",
            description: "Change a story game itself, when its owner (whoever started it) asks: rename it (new_title), add or remove players, hand it to another player (new_owner), or reopen it after it ended. Any player can leave it (remove_players with their own nick). Bot owners can too.",
            parameters: p0({ player: who, title, new_title: { type: "string" }, add_players: { type: "array", items: { type: "string" } }, remove_players: { type: "array", items: { type: "string" } },
              new_owner: { type: "string" }, reopen: { type: "boolean" } }),
            async execute(_id, p) {
              return out(stories.manage({ where, nick: p?.player || from, title: p?.title, by: from, owner, newTitle: p?.new_title, addPlayers: p?.add_players ?? [],
                removePlayers: p?.remove_players ?? [], newOwner: p?.new_owner, reopen: p?.reopen === true }));
            },
          },
          {
            name: "campaign_list",
            description: "List saved story games: someone's (player), or everyone's.",
            parameters: p0({ player: { type: "string" } }),
            async execute(_id, p) { return out(stories.list({ where, nick: p?.player })); },
          },
        ];
      };
      // a private message has no channel game: answering trivia or 20 Questions there would play
      // the channel's game out of sight, so those tools say so instead
      const CHANNEL_ONLY = new Set(["trivia_ask", "trivia_answer", "trivia_reveal", "word_game_start", "word_game_guess", "word_game_status",
        "madlib_start", "madlib_word", "madlib_status", "poll_start", "poll_vote", "poll_close", "twenty_q_start", "twenty_q_ask", "twenty_q_guess", "twenty_q_status"]);
      const chanOnly = (t) => !dm || !CHANNEL_ONLY.has(t.name) ? t
        : { ...t, async execute() { return out({ ok: false, message: "That game is played in the channel, not in a private message. Say so briefly; don't play it here." }); } };
      return [
        {
          // Words only. It can't start, aim, delay or stop a kick: a kick is decided by the bomb game
          // (owner's hardcore switch + the player's own opt-in) and fires on its own timer regardless.
          name: "bomb_kick_message",
          description: "Only when a hardcore bomb (or another game's hardcore ending) just went off on someone and you were asked for a kick line: the short, funny, friendly line shown on their kick (under 80 characters, no links). It doesn't kick anyone and can't choose who; with no kick waiting it does nothing.",
          parameters: p0({ text: { type: "string" } }, ["text"]),
          async execute(_id, p) {
            const c = /^[#&]/.test(chanFor(tctx, "")) ? chanFor(tctx, "") : "";
            const k = pendingKicks.get(low(c));
            if (!c || !k) return { content: [{ type: "text", text: "No kick is waiting here, so there's nothing to write. You can't kick anyone." }], details: { ok: false } };
            if (k.line) return { content: [{ type: "text", text: "The kick line is already written." }], details: { ok: false } };
            const r = cleanKickLine(p?.text);
            if (!r.ok) return { content: [{ type: "text", text: `Not used (${r.why}); a stock line will go out instead. Carry on with your reply.` }], details: { ok: false } };
            k.line = r.text;
            log.info?.(`${ID}: kick line for ${k.nick} in ${c} written by the bot`);
            return { content: [{ type: "text", text: `Kick line set: "${r.text}". Now tell the explosion; don't mention this tool.` }], details: { ok: true } };
          },
        },
        {
          name: "player_stats",
          description: "Someone's level, XP and stats across every game (trivia, word games, snowballs, ducks, fishing, the bomb, roulette, duels, rock paper scissors, the swear jar, 20 Questions, shared stories), with their place on each board. Default: the person asking.",
          parameters: p0({ nick: { type: "string" } }),
          async execute(_id, p) {
            const n = String(p?.nick || from).replace(/^@/, "").trim();
            return { content: [{ type: "text", text: playerLine({ ...buildStats(dir), achievements: achievements.export() }, n) }], details: { ok: true } };
          },
        },
        {
          name: "game_help",
          description: "How the channel's games work, to explain them in your own words: trivia, words, madlib, polls, snowball, ducks, fish, bomb, duel, slots, blackjack, rps (rock paper scissors), gtn (guess the number), chain (word chain), bingo, streak, title, birthday, dice, 8ball, jar, levels, roulette, 20q, any other game in the help list, or stories (story games: saving, story cards, the rules dial, dice, luck, tracking, the oracle). No game: the list.",
          parameters: p0({ game: { type: "string" } }),
          async execute(_id, p) {
            const k = String(p?.game ?? "").toLowerCase().replace(/^\W+/, "").split(/\s+/)[0];
            const g = HELP_ALIAS[k] ?? k;
            const text = g === "stories" ? STORY_GUIDE : (addons.first("toolHelp", g) ?? HELP_FOR[g] ?? HELP);
            return { content: [{ type: "text", text: `${text} (Explain it in your own words; the commands start with ${prefix}.)` }], details: { ok: true } };
          },
        },
        {
          name: "random",
          description: "Fair randomness. Use it for any dice roll (\"2d6+3\", \"d20\"), coin flip, random number (\"1-100\"), picking between options, a magic 8-ball answer (kind 8ball) or a fortune cookie (kind fortune). Never make up a random result yourself. To pick a person, list only people who've spoken here in the last few minutes, never regulars from memory. Never use it to move a game along (who gets the bomb, whose turn it is): the games pick for themselves, and their own replies say what happened.",
          parameters: p0({
            roll: { type: "string", description: "Dice like 2d6+3 or d20, a range like 1-100, or coin" },
            options: { type: "array", items: { type: "string" }, description: "Things to pick from" },
            count: { type: "number", description: "How many options to pick (default 1)" },
            kind: { type: "string", enum: ["8ball", "fortune"] },
          }),
          async execute(_id, p) {
            return out(p?.kind === "8ball" ? eightBall() : p?.kind === "fortune" ? fortune()
              : Array.isArray(p?.options) && p.options.length ? pick(p.options, p.count) : roll(p?.roll ?? "coin"));
          },
        },
        {
          name: "trivia_ask",
          description: "Start a trivia question (Open Trivia DB). Read out exactly what it returns; the plugin keeps the answer. If one is open and someone wants the next, pass skip true. Categories: general, books, film, music, tv, games, science, computers, math, mythology, sports, geography, history, art, animals, cars, comics, anime, cartoons.",
          parameters: p0({ category: { type: "string" }, difficulty: { type: "string", enum: ["easy", "medium", "hard"] }, skip: { type: "boolean" },
            seconds: { type: "number", description: "Only when someone asked for a timed question: seconds to answer (10 to 600). Leave it out otherwise." } }),
          async execute(_id, p) {
            const secs = Number(p?.seconds);
            const ms = secs >= 10 && secs <= 600 ? Math.round(secs) * 1000 : p?.skip === true ? triviaClocks.get(low(chan))?.ms : undefined;
            if (p?.skip === true) stopTriviaClock(chan);
            return relay(timedTrivia(chan, await trivia.ask({ category: p?.category, difficulty: p?.difficulty, skip: p?.skip === true, chan }), ms));
          },
        },
        {
          name: "trivia_answer",
          description: "Check a guess at the open trivia question (a letter A-D or the answer text). The point goes to the person whose line you're answering. Two guesses per person; wrong letters are ruled out. Never judge answers yourself.",
          parameters: p0({ guess: { type: "string" } }, ["guess"]),
          async execute(_id, p) {
            const c = triviaClocks.get(low(chan));
            if (c?.deadline && Date.now() >= c.deadline) { triviaTimeUp(chan); return out({ ok: false, message: "Too late: time ran out on that question." }); }
            const r = trivia.check({ nick: from, guess: p?.guess, chan });
            if (r.ok) played(from);
            if (!trivia.openIn(chan)) stopTriviaClock(chan);
            return relay(r);
          },
        },
        {
          name: "trivia_reveal",
          description: "Reveal the open trivia question's answer and close it.",
          parameters: p0({}),
          async execute() { stopTriviaClock(chan); return relay(trivia.reveal(chan)); },
        },
        {
          name: "trivia_scores",
          description: "Trivia leaderboard (all-time or this week) or one person's stats. Scores are permanent.",
          parameters: p0({ period: { type: "string", enum: ["all", "week"] }, nick: { type: "string" } }),
          async execute(_id, p) { return out(trivia.scores({ period: p?.period, nick: p?.nick })); },
        },
        {
          name: "word_game_start",
          description: "Start a word game here: hangman, wordle (5-letter word, 6 guesses) or unscramble. Anyone can guess.",
          parameters: p0({ game: { type: "string", enum: ["hangman", "wordle", "unscramble"] } }, ["game"]),
          async execute(_id, p) { const r = startWord(chan, p?.game, from); return r.ok ? relay(r) : out(r); },
        },
        {
          name: "word_game_guess",
          description: "Check a guess in this conversation's word game (a letter or a word). Call it for every guess, even one with punctuation or said casually. It returns the result to pass on; you add the personality.",
          parameters: p0({ guess: { type: "string" } }, ["guess"]),
          async execute(_id, p) { const r = guessWord(chan, from, p?.guess); if (r?.ok) played(from); return relay(r); },
        },
        {
          name: "word_game_status",
          description: "Word game state, a hint (hint true), give up (give_up true), the all-time wins board (scores true), or the Wordle board for sighted players (board true; only when someone asks to see the board).",
          parameters: p0({ hint: { type: "boolean" }, give_up: { type: "boolean" }, scores: { type: "boolean" }, board: { type: "boolean" } }),
          async execute(_id, p) {
            if (p?.board) {
              const b = await showBoard(chan, from);
              return b.viaHelper ? out({ ok: true, message: `The board was just posted. Don't repeat it; a few words at most. (Next time: ${prefix}board.)` }) : relay(b);
            }
            if (p?.scores) return out(words.scores());
            return relay(p?.give_up ? stopWord(chan) : p?.hint ? words.hint(chan) : words.status(chan));
          },
        },
        {
          name: "madlib_start",
          description: "Start a Mad Lib here: the game keeps a story with blanks hidden, and you ask the room for one word at a time, then reveal it. " +
            "Pass title to pick one of the built-in stories by name, or template for your own story (blanks written like {adjective}, {body part}, {celebrity}; 3 to 25 of them; make it fit any theme someone asks for).",
          parameters: p0({ title: { type: "string" }, template: { type: "string" } }),
          async execute(_id, p) {
            if (!featureOn(cfg, chan, "madlibs")) return out({ ok: false, message: "Mad Libs are off here." });
            const r = madlibs.start({ chan, by: from, title: p?.title, template: p?.template });
            return r.ok ? relay(r) : out(r);
          },
        },
        {
          name: "madlib_word",
          description: "Record a word someone gave for the open Mad Lib (the next blank). Use the word as they said it, even if it's silly or rude. When the last blank is filled it returns the finished story to reveal.",
          parameters: p0({ word: { type: "string" } }, ["word"]),
          async execute(_id, p) { const r = madlibs.word({ chan, nick: from, word: p?.word }); if (r?.ok) { extras.add(from, "madlibWords"); played(from); } return relay(r); },
        },
        {
          name: "madlib_status",
          description: "The open Mad Lib: what blank is next (no options), skip the current blank (skip true), or stop it (stop true).",
          parameters: p0({ skip: { type: "boolean" }, stop: { type: "boolean" } }),
          async execute(_id, p) { return relay(p?.stop ? madlibs.stop(chan) : p?.skip ? madlibs.skip(chan) : madlibs.status(chan)); },
        },
        {
          name: "twenty_q_start",
          description: "Start a game of 20 Questions here: the game secretly picks the thing (category animal, food, thing, vehicle or place; empty = any) and the channel asks you yes or no questions about it.",
          parameters: p0({ category: { type: "string", enum: ["", "animal", "food", "thing", "vehicle", "place"] } }),
          async execute(_id, p) {
            if (!featureOn(cfg, chan, "twentyQuestions")) return out({ ok: false, message: "20 Questions is off here." });
            const r = parlor.twentyq.start({ chan, by: from, category: p?.category });
            return r.ok ? relay(r) : out(r);
          },
        },
        {
          name: "twenty_q_ask",
          description: "A yes or no question in the open 20 Questions game. Call it for every question so it's counted; it tells you the secret so you can answer honestly. Never reveal the secret.",
          parameters: p0({ question: { type: "string" } }, ["question"]),
          async execute(_id, p) {
            noteTwentyq(chan, tctx?.runId);
            const r = parlor.twentyq.ask({ chan, nick: from, question: p?.question });
            if (r.ok) { rememberRelay(chan, r.count, tctx?.runId); played(from); }
            return out(r);
          },
        },
        {
          name: "twenty_q_guess",
          description: "Check a guess at the open 20 Questions game (one specific thing, like \"a penguin\"). The game judges it. Pass accept true only when the game said no but the guess means exactly the secret under another name.",
          parameters: p0({ guess: { type: "string" }, accept: { type: "boolean" } }, ["guess"]),
          async execute(_id, p) {
            noteTwentyq(chan, tctx?.runId);
            const r = parlor.twentyq.guess({ chan, nick: from, guess: p?.guess, accept: p?.accept === true });
            if (!r.ok) return out(r);
            played(from);
            const res = relay(r);
            if (r.note) res.content[0].text += ` ${r.note}`;
            return res;
          },
        },
        {
          name: "twenty_q_status",
          description: "The open 20 Questions game: how many questions are left, stop it and reveal the secret (stop true), or the wins board (scores true).",
          parameters: p0({ stop: { type: "boolean" }, scores: { type: "boolean" } }),
          async execute(_id, p) { noteTwentyq(chan, tctx?.runId); return p?.scores ? out(parlor.twentyq.scores()) : relay(p?.stop ? parlor.twentyq.stop(chan) : parlor.twentyq.status(chan)); },
        },
        ...(featureOn(cfg, chan, "stories") ? storyTools().map((t) => ({ ...t, async execute(...a) { markStory(tctx?.runId || `chan:${low(chan)}`); return t.execute(...a); } })) : []),
        {
          name: "poll_start",
          description: "Start a poll here: a question and 2-8 options, open for some minutes (default 10). People vote by number.",
          parameters: p0({ question: { type: "string" }, options: { type: "array", items: { type: "string" } }, minutes: { type: "number" } }, ["question", "options"]),
          async execute(_id, p) { return relay(polls.start({ chan, by: from, question: p?.question, options: p?.options, minutes: p?.minutes })); },
        },
        {
          name: "poll_vote",
          description: "Record the asker's vote (a number or the option's text). One vote each; voting again changes it.",
          parameters: p0({ choice: { type: "string" } }, ["choice"]),
          async execute(_id, p) { const r = polls.vote({ chan, nick: from, choice: p?.choice }); if (r?.ok && /votes \d/.test(r.message ?? "")) extras.add(from, "pollVotes"); return out(r); },
        },
        {
          name: "poll_results",
          description: "Current or final results of this conversation's poll.",
          parameters: p0({}),
          async execute() { return relay(polls.results(chan)); },
        },
        {
          name: "poll_close",
          description: "Close the poll early (whoever started it, or an owner) and give the results.",
          parameters: p0({}),
          async execute() { return relay(polls.close({ chan, nick: from, isAdmin: owner })); },
        },
      ].map(chanOnly);
    }, { names: ["random", "trivia_ask", "trivia_answer", "trivia_reveal", "trivia_scores", "word_game_start", "word_game_guess", "word_game_status", "madlib_start", "madlib_word", "madlib_status", "poll_start", "poll_vote", "poll_results", "poll_close", "twenty_q_start", "twenty_q_ask", "twenty_q_guess", "twenty_q_status"] });

    // ---- the add-on host (lib/addons.js): games of your own, kept outside this package ----
    // Loaded last, so everything they may use exists. What they're given is all they can touch.
    const lib = { kickSwitches, statGames: STAT_GAMES, statExtras: STAT_EXTRAS, achievements: ACHIEVEMENTS, played: PLAYED, achievementValues: ACH_VALUES,
        xp: XP, titles: TITLES, fishSpecials: FISH_SPECIALS, baits: BAITS, baitNames: BAIT_NAMES, baitKey, jarGuards: GUARDS, bingoPhrases: BINGO_PHRASES, eightBall: EIGHT_BALL, slotSymbols: SLOT_SYMBOLS,
        bingoAlso: BINGO_ALSO, fishCatches: FISH_CATCHES, fishWeights: FISH_WEIGHTS, weatherMoods: WEATHER_MOODS, weatherMoodsExplicit: WEATHER_RUDE, loreTrivia: LORE_TRIVIA, visitors: VISITORS, weatherStyles: wtfw.styles };
    pristine(lib);
    addons = loadAddons(cfg.addons, {
      chatCfg: cfg, dir, prefix, log, low, cmd: prefix, OPEN_FIRST,
      lib,
      chat: {
        commandVoice: () => cfg.commandVoice !== false,
        featureOn: (chan, f) => featureOn(cfg, chan, f),
        aroundFor, present, inRoom, known, nearNick, optedOut, channelBusy,
        // what's taking bare numbers as answers here right now, if anything
        jarLocked: () => jar.lockedFor(),
        numbersTaken: (chan) => (numbers.awake(chan) ? "Guess the number" : polls.open(chan) ? "A poll" : ""), tooQuietForWild, hasPlayed,
        playedRecently: (nick, days) => streaks.recent(nick, days),
        lastGameCmdAt: (chan) => lastGameCmd.get(low(chan)) ?? 0,
        speak, postPlain, ensureSent, rememberRelay, holdClocks, clockResult, botMoveTell,
        // the swear jar, for add-on shops: cents in it, and buying straight from it
        jarTotal: () => jar.state.total ?? 0, jarBuy: (by, cents, what) => jar.buy(by, cents, what),
        // and for taking the whole jar away and bringing (what's left of) it back
        jarTake: (by) => jar.takeAll(by),
        jarWords: (list) => addFamilies(list), jarUnword: (root) => dropFamily(root),
        // a word of its own: whether it's an ordinary dictionary word (null: no word list here)
        isWord: (w) => (wordList?.has ? wordList.has(low(w)) : null),
        // something in someone's creel ({ name, lbs, junk } or null), and taking it out for good
        creelFind: (nick, what) => outdoor.fish.find(nick, what), creelLose: (nick, what) => outdoor.fish.lose(nick, what),
        // moving one between people (a trade): out of one creel, into another
        creelTake: (nick, item) => outdoor.fish.take(nick, item), creelPut: (nick, item, from) => outdoor.fish.put(nick, item, from),
        duckSummon: (chan, key) => outdoor.ducks.summon(chan, key), duckTruce: (chan, ms) => outdoor.ducks.truce(chan, ms), fishLuck: (nick, how) => outdoor.fish.luck(nick, how),
        // what's here now ({ name, what }) or null; whether they mean it; whose feed is it ("named", "here" or ""); liking them more or less;
        // won over for certain (paid like any other), or seen off
        duckOut: (chan) => outdoor.ducks.out(chan), duckNamed: (chan, raw) => { const v = outdoor.ducks.out(chan); return v && namesIt(raw, v.name) ? v : null; },
        duckFeed: (chan, raw) => { const v = featureOn(cfg, chan, "ducks") ? outdoor.ducks.out(chan) : null; return v ? (feedParse(raw, v.name).named ? "named" : "here") : ""; },
        duckCoax: (chan, nick, by) => outdoor.ducks.coax(chan, nick, by), duckBoot: (chan) => outdoor.ducks.boot(chan),
        duckCharm: (chan, nick) => { const r = outdoor.ducks.charm(chan, nick, featureOn(cfg, chan, "slots") ? slots.bonusLeft(nick, "ducks") : 0); if (r?.coin) slots.bonus(nick, "ducks", r.coin); return r; },
        duckCharmToo: (chan, nick) => outdoor.ducks.charmToo(chan, nick),
        duckRaise: (chan) => outdoor.ducks.raise(chan), gullSmack: (chan, nick, how) => outdoor.fish.smack(chan, nick, how),
        jarPut: (by, cents, what) => jar.put(by, cents, what), jarLetOff: (nick, cents) => jar.letOff(nick, cents),
        // whatever they're holding as bait (already taken off them)
        fishOddBait: (nick, name) => outdoor.fish.oddBait(nick, name),
        // where people saved themselves with wtfw ({ name, lat, lon, cc, tz? }), and finding a place
        placeOf: (nick) => wtfw.placeOf(nick), geocode: (q) => wtfw.geocode(q), setPlace: (nick, place) => wtfw.setPlace(nick, place),
        gameKick, KICK_ASK,
        markEnded: (chan, kind, extra = {}) => justEnded.set(low(chan), { kind, at: Date.now(), ...extra }),
        duelRole: (chan, nick) => duels.role(chan, nick),
        duckHere: (chan) => outdoor.ducks.here(chan), duckFriended: (chan) => outdoor.ducks.friended(chan),
        duckName: (chan) => outdoor.ducks.visitor(chan)?.name ?? "", // "duck", or in December maybe "reindeer"
        duckFriends: (nick) => outdoor.ducks.friendsOf(nick),
        countExtra: (nick, what) => extras.add(nick, what),
        ownerNicks: () => [...new Set(owners.map((m) => String(m).split("!")[0]).filter((x) => /^[A-Za-z0-9_\-\[\]\^{}|`]{1,30}$/.test(x)))],
        helperSend,
      },
    }, log);
    if (addons.list.length) {
      Object.assign(HELP_FOR, addons.merged("help"));
      Object.assign(HELP_ALIAS, addons.merged("helpAlias"));
      for (const [t, more] of Object.entries(addons.merged("helpExtra"))) if (HELP_FOR[t]) HELP_FOR[t] += String(more);
      // add-ons' own groups first, then their entries into groups (games unless they say otherwise)
      for (const [k, c] of Object.entries(addons.merged("helpCategories"))) if (!CATEGORIES[k] && c?.title) CATEGORIES[k] = { title: c.title, list: [...(c.list ?? [])], text: c.text };
      const where = addons.merged("helpCategory");
      for (const g of addons.listed("helpGames")) {
        const c = CATEGORIES[where[g]] ?? CATEGORIES.games;
        if (!c.list.includes(g)) c.list.push(g);
      }
      HELP = makeHelp();
      Object.assign(ALIASES, addons.merged("aliases"));
      for (const n of Object.keys(addons.merged("commands"))) KNOWN.add(n);
      for (const n of addons.listed("notPlay")) NOT_PLAY.add(n);
      for (const [g, k] of Object.entries(addons.merged("kicks"))) { GAME_OF[g] = () => k.switches; if (k.lines?.length) KICK_LINES[g] = k.lines; }
      for (const g of Object.keys(addons.merged("clocks"))) if (!GAMES.includes(g)) GAMES.push(g);
      setTimeout(() => addons.all("started"), 5_000).unref?.();
      // joins, from irc-enhancements' live presence (the add-ons' joined hook)
      (globalThis[Symbol.for("openclaw.irc-enhancements.onJoin")] ??= new Map()).set(ID, (x) => { try { addons.all("joined", x); } catch (e) { log.warn?.(`${ID}: joined hook failed: ${e}`); } });
    }
    setTimeout(() => { try { resumeTrivia(); } catch (e) { log.warn?.(`${ID}: picking up the trivia clock failed: ${e?.stack ?? e}`); } }, 15_000).unref?.();
    log.info?.(`${ID}: ready${wordList ? ` (word chain: ${wordList.size} words on the server)` : " (word chain: no word list, using the online dictionary)"}`);
  },
});
