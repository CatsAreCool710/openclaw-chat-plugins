// chat-games: fair randomness (dice, coins, picks, magic 8-ball, fortunes), trivia with lasting
// scores, word games (hangman, wordle, unscramble) and polls. Everything is per channel.
// With openclaw-irc-enhancements installed, plain answers, guesses and votes on IRC reach the bot
// without its name while a game or poll is open.
import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import path from "node:path";
import { roll, pick, eightBall, fortune, Trivia } from "./lib/games.js";
import { WordGames, ircTiles, emojiRow } from "./lib/wordgames.js";
import { MadLibs } from "./lib/madlibs.js";
import { Polls } from "./lib/polls.js";
import { makeOutdoor, ARRIVE_TAIL } from "./lib/outdoor.js";
import { makeParlor } from "./lib/parlor.js";
import { nickOf, chanFor, isOwner, featureOn, dataDirFor, letThrough, helperSend, helperStay, onForget, onOutgoing } from "./lib/util.js";
import { restoreGameText } from "./lib/restore.js";

const ID = "chat-games";

export default definePluginEntry({
  id: ID,
  name: "Chat Games",
  description: "Dice and random picks, trivia with scores, word games and polls, per channel.",
  register(api) {
    const log = api.logger ?? console;
    const cfg = api.pluginConfig ?? {};
    const dir = dataDirFor(cfg, ID);
    const trivia = new Trivia({ file: path.join(dir, "trivia.json"), defaultChan: cfg.defaultChannel || "#default" });
    const words = new WordGames({ file: path.join(dir, "wordgames.json") });
    const polls = new Polls({ file: path.join(dir, "polls.json") });
    const madlibs = new MadLibs({ file: path.join(dir, "madlibs.json") });
    const outdoor = makeOutdoor({ file: path.join(dir, "outdoor.json"), ducks: cfg.ducks ?? {} });
    const secs = (n) => (typeof n === "number" && n >= 0 ? n * 1000 : undefined);
    const parlor = makeParlor({ file: path.join(dir, "parlor.json"),
      bomb: { seconds: cfg.bomb?.seconds, cooldownMs: secs(cfg.bomb?.cooldownSeconds), cmd: String(cfg.commandPrefix ?? "`") },
      roulette: { cooldownMs: secs(cfg.roulette?.cooldownSeconds) },
      twentyq: { maxQuestions: cfg.twentyQuestions?.maxQuestions } });
    const owners = cfg.ownerMasks ?? [];
    onForget(ID, (nick) => {
      const n = String(nick).toLowerCase();
      const parts = [];
      if (trivia.state.players[n]) { delete trivia.state.players[n]; trivia.save(); parts.push("trivia scores"); }
      if (words.state.wins[n]) { delete words.state.wins[n]; words.save(); parts.push("word game wins"); }
      if (words.state.tiles?.[n]) { delete words.state.tiles[n]; words.save(); parts.push("squares setting"); }
      const ml = madlibs.forgetNick(n); if (ml) parts.push(ml);
      const od = outdoor.forget(n); if (od) parts.push(od);
      const pa = parlor.forget(n); if (pa) parts.push(pa);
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
      const r = words.start({ chan, kind, by });
      // the helper comes in for tiles while a Wordle runs (not awaited: the answer goes out at once)
      if (r.ok && words.game(chan)?.kind === "wordle" && needHelper(chan) && helperReady())
        helperStay().stay(stayId(chan), chan).catch((e) => log.warn?.(`${ID}: helper couldn't join for the game: ${e}`));
      return r;
    }
    function guessWord(chan, nick, guess) {
      const g = words.game(chan);
      const r = words.guess({ chan, nick, guess });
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
    const HELP = `Games: trivia, words (wordle, hangman, unscramble), madlib, polls, snowball, ducks, fish, bomb, roulette, 20q. ` +
      `Say ${prefix}help and a game for its commands, like ${prefix}help ducks. Also ${prefix}status and ${prefix}scores, or just ask me.`;
    const p_ = prefix;
    const HELP_FOR = {
      trivia: `${p_}trivia starts a question (add a category and/or easy, medium or hard, like ${p_}trivia history hard); answer with the letter. ${p_}skip for the next one, ${p_}reveal for the answer, ${p_}stop to end it, ${p_}scores (or ${p_}scores week).`,
      words: `${p_}wordle, ${p_}hangman or ${p_}unscramble starts one; just type your guess. ${p_}hint, ${p_}stop, ${p_}status. For Wordle, ${p_}board shows the board, and ${p_}tiles on sends you each guess privately as coloured squares.`,
      madlib: `${p_}madlib starts one (optionally a story title); give a word when I ask. ${p_}skip a blank, ${p_}stop, ${p_}status.`,
      polls: `Ask me to start a poll; vote by number. ${p_}results, ${p_}close.`,
      snowball: `${p_}snowball nick throws one. ${p_}snowstats for the weekly board, or ${p_}snowstats nick.`,
      ducks: `When a duck shows up: ${p_}bang to shoot it, ${p_}befriend to make friends. ${p_}duckstats; ${p_}duckart on gets you the ASCII duck privately. Owners: ${p_}ducks on or off, ${p_}ducks release.`,
      fish: `${p_}fish casts a line (once every 30 seconds). ${p_}fishstats, ${p_}fishboard.`,
      bomb: `${p_}bomb nick hands someone a bomb; they ${p_}cut a colour (or just say it) before time runs out. ${p_}bombstats.`,
      roulette: `${p_}roulette (or ${p_}rr) pulls the trigger; ${p_}roulette spin respins it. ${p_}roulettestats.`,
      "20q": `${p_}20q starts 20 Questions (or ${p_}20q animal, food, thing, vehicle or place); ask yes or no questions, then guess. ${p_}20q stop reveals it, ${p_}20q scores.`,
    };
    const HELP_ALIAS = { wordle: "words", hangman: "words", unscramble: "words", word: "words", wordgames: "words", madlibs: "madlib", poll: "polls",
      snow: "snowball", snowballs: "snowball", duck: "ducks", bang: "ducks", befriend: "ducks", fishing: "fish", bombs: "bomb", cut: "bomb",
      rr: "roulette", "20": "20q", twentyq: "20q", twenty: "20q", questions: "20q" };
    const helpFor = (topic) => {
      const k = String(topic ?? "").toLowerCase().replace(/^\W+/, "").split(/\s+/)[0];
      return HELP_FOR[HELP_ALIAS[k] ?? k] ?? HELP;
    };
    const cmdRe = new RegExp(`^\\s*${esc}([a-z0-9]+)(?:\\s+(.*?))?\\s*$`, "i");
    async function command({ chan, nick, senderId, text, botNick }) {
      const m = cmdRe.exec(text);
      if (!m) return null;
      const name = m[1].toLowerCase(), arg = String(m[2] ?? "").trim().toLowerCase();
      const rawArg = String(m[2] ?? "").trim();
      const on = (f) => featureOn(cfg, chan, f);
      const owner = owners.map(low).includes(low(senderId));
      // The command has already run (instantly and exactly). The bot, as host, announces the
      // result in its own voice; the game text is checked on the way out (restoreGameText), so
      // whatever it adds, the facts match. cfg.commandVoice: false answers straight from the game.
      const say = (r) => {
        const msg = String(r.message ?? r);
        if (cfg.commandVoice === false) return { reply: msg };
        rememberRelay(chan, msg);
        return `[game command] ${nick} typed ${prefix}${name}${arg ? ` ${arg}` : ""}, and it's already done; don't call a game tool for it. ` +
          `Announce it as the host, all in one message under 350 characters: set the scene in one short sentence of your own (or land a punchline after it), ` +
          `plus this game text word for word; ${HOST_STYLE}: "${msg}"`;
      };
      // Told in the bot's own words around fixed facts (duck results): it describes what happened.
      // How the bot hosts: the moment first, then the game text, then at most a punchline.
      const HOST_STYLE = "don't repeat the result in your own words, skip compliments, and don't end on a question";
      const tell = (r, lines = "all in one message under 350 characters") => {
        if (r.quiet) return { reply: r.message };
        if (!r.facts) return say(r);
        if (cfg.commandVoice === false) return { reply: r.message };
        rememberRelay(chan, r.facts);
        return `[game command] ${nick} typed ${prefix}${name}, and it's already done; don't call a game tool for it. ${r.hint ?? ""} ` +
          `Tell it like a storyteller, in your own voice, ${lines}: open with a short, vivid beat that builds up to the moment (what it looks and sounds like) ` +
          `but stops just before it, giving nothing away and not describing what the game text describes, so the game text lands as the reveal; ` +
          `then this game text word for word, then at most a short punchline; ${HOST_STYLE}: "${r.facts}"`;
      };
      switch (name) {
        case "help": case "games": case "commands": return say(helpFor(arg));
        case "trivia": {
          if (!on("trivia")) return say("Trivia is off here.");
          const difficulty = ["easy", "medium", "hard"].find((d) => arg.split(/\s+/).includes(d));
          const category = arg.split(/\s+/).filter((w) => w && w !== difficulty).join(" ");
          return say(await trivia.ask({ category, difficulty, chan }));
        }
        case "skip": case "next":
          if (on("madlibs") && madlibs.game(chan)) return say(madlibs.skip(chan)); // skip this blank
          return on("trivia") ? say(await trivia.ask({ skip: true, chan })) : null;
        case "madlib": case "madlibs": return on("madlibs") ? say(madlibs.start({ chan, by: nick, title: arg })) : null;
        case "reveal": return on("trivia") ? say(trivia.reveal(chan)) : null;
        case "wordle": case "hangman": case "unscramble": return on("wordGames") ? say(startWord(chan, name, nick)) : null;
        case "hint": return on("wordGames") ? say(words.hint(chan)) : null;
        case "stop": case "giveup": {
          if (words.game(chan)) return say(stopWord(chan));
          if (madlibs.game(chan)) return say(madlibs.stop(chan));
          if (trivia.openIn?.(chan)) return say(`Trivia stopped. ${trivia.reveal(chan).message.replace(/^Nobody got it\. /, "")}`);
          if (parlor.twentyq.game(chan)) return say(parlor.twentyq.stop(chan));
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
          const bo = parlor.bomb.get(chan);
          if (bo) parts.push(`${bo.target} is holding a bomb.`);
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
        case "snowball": case "throw": case "snow": {
          if (!on("snowball")) return null;
          if (["stats", "scores", "board"].includes(arg)) return say(outdoor.snow.stats());
          const r = outdoor.snow.throw({ from: nick, target: rawArg, botNick });
          if (r.quiet) return { reply: r.message };
          // told like the other outdoor results: the throw first, then the game text, then a punchline
          const hint = r.atBot ? "They threw it at you and you sent it straight back: gloat a little."
            : /CRITICAL HIT/.test(r.message) ? "A critical hit: make it big." : / but /.test(r.message) ? "It missed." : "";
          return tell({ ...r, facts: r.message, hint });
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
        case "bang": case "shoot": case "befriend": case "bef": case "friend": {
          if (!on("ducks")) return null;
          const r = name === "bang" || name === "shoot" ? outdoor.ducks.bang(chan, nick) : outdoor.ducks.befriend(chan, nick);
          if (r.art) queueArt(chan, r.art);
          return tell(r, "all in one message under 250 characters");
        }
        case "duckart": return say(outdoor.ducks.duckArt(nick, arg === "on" || arg === "off" ? arg : ""));
        case "duckstats": case "duckscores": return on("ducks") ? say(outdoor.ducks.stats(rawArg)) : null;
        case "fish": case "cast": {
          if (!on("fishing")) return null;
          if (["stats", "board", "scores"].includes(arg)) return say(arg === "stats" ? outdoor.fish.stats(nick) : outdoor.fish.board());
          const r = outdoor.fish.cast(nick);
          if (r.quiet) return { reply: r.message };
          const hint = r.legend ? "The legendary catch: make it a huge moment." : r.big ? "A big one: make the fight on the line dramatic." : "";
          return tell({ ...r, facts: r.message, hint });
        }
        case "fishstats": return on("fishing") ? say(outdoor.fish.stats(rawArg || nick)) : null;
        case "fishboard": case "fishscores": return on("fishing") ? say(outdoor.fish.board()) : null;
        // ---- parlor games: the bomb, Russian roulette, 20 Questions ----
        case "bomb": {
          if (!on("bomb")) return null;
          if (["stats", "scores", "board"].includes(arg)) return say(parlor.bomb.stats());
          const r = parlor.bomb.plant({ chan, from: nick, target: rawArg, botNick, present: (t) => present(chan, t) });
          if (!r.ok) return { reply: r.message };
          const plain = `${r.back ? `${nick} tries to hand me a bomb, so I hand it right back.` : r.self ? `${nick} picks up a bomb.` : `${nick} hands ${r.target} a bomb.`} ${r.facts}`;
          watchBomb(chan, plain);
          if (cfg.commandVoice === false) return { reply: plain };
          rememberRelay(chan, r.facts);
          const how = r.back ? `${nick} tried to hand YOU a bomb, so you hand it straight back to ${nick}` : r.self ? `${nick} picked up a bomb themself` : `${nick} just handed ${r.target} a bomb`;
          return `[bomb] ${how}. Tell the channel in your own voice, all in one message under 350 characters, building the tension (be inventive, never the same way twice), ` +
            `and end with this, word for word: "${r.facts}" Don't call any tools. The clock only starts once your message is out.`;
        }
        case "cut": {
          if (!on("bomb")) return null;
          return tell(parlor.bomb.cut({ chan, nick, color: rawArg }));
        }
        case "bombstats": case "bombscores": return on("bomb") ? say(parlor.bomb.stats(rawArg)) : null;
        case "roulette": case "rr": {
          if (!on("roulette")) return null;
          if (["stats", "scores", "board"].includes(arg)) return say(parlor.roulette.stats());
          if (arg === "spin" || arg === "reload") return tell(parlor.roulette.spin(chan, nick));
          return tell(parlor.roulette.pull({ chan, nick }));
        }
        case "roulettestats": case "rrstats": return on("roulette") ? say(parlor.roulette.stats(rawArg)) : null;
        case "20q": case "twentyq": case "twenty": {
          if (!on("twentyQuestions")) return null;
          if (["stop", "giveup", "quit", "end"].includes(arg)) return say(parlor.twentyq.stop(chan));
          if (["scores", "stats", "board"].includes(arg)) return say(parlor.twentyq.scores());
          if (arg === "status") return say(parlor.twentyq.status(chan));
          return say(parlor.twentyq.start({ chan, by: nick, category: arg }));
        }
        case "20qscores": return on("twentyQuestions") ? say(parlor.twentyq.scores()) : null;
        default: return say(`I don't know ${prefix}${name}. ${prefix}help lists the game commands.`);
      }
    }

    // Let open games and polls hear plain answers on IRC (needs openclaw-irc-enhancements), and
    // answer typed commands directly.
    letThrough(ID, async (line) => {
      const { chan } = line;
      if (/^[#&]/.test(String(chan))) outdoor.ducks.heard(chan); // ducks only turn up while people are around
      if (/^[#&]/.test(String(chan))) heardFrom(chan, line.nick);
      // "Juniper: p", "juniper p", "b, Juniper": the guess (or command) without the bot's name
      let text = String(line.text ?? "");
      if (line.botNick) {
        const n = String(line.botNick).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        // "Juniper_" too: the fallback nick the bot can be on for a while after a reconnect
        text = text.replace(new RegExp(`^\\s*@?${n}_*\\s*[:,]?\\s+`, "i"), "").replace(new RegExp(`[\\s,]+@?${n}_*\\s*[.!?]*\\s*$`, "i"), "");
      }
      // the bomb's holder can just say the colour ("red", "cut the blue one")
      const bo = parlor.bomb.isArmed(chan) ? parlor.bomb.get(chan) : null;
      if (bo && low(bo.target) === low(line.nick) && featureOn(cfg, chan, "bomb")) {
        const w = /^\s*(?:cut\s+)?(?:the\s+)?([a-z]+)(?:\s+(?:wire|one))?\s*[.!]*\s*$/i.exec(text);
        if (w && bo.wires.includes(w[1].toLowerCase())) text = `${prefix}cut ${w[1]}`;
      }
      line = { ...line, text };
      const c = await command(line).catch((e) => ({ reply: `That didn't work: ${e.message}` }));
      if (c) return c;
      if (featureOn(cfg, chan, "trivia") && trivia.looksLikeAnswer(text, chan))
        return "[trivia] Someone is answering the open trivia question without using your name. Check it with trivia_answer.";
      if (featureOn(cfg, chan, "polls") && polls.looksLikeVote(chan, text))
        return "[poll] Someone is voting in the open poll without using your name. Record it with poll_vote (reply briefly, or NO_REPLY).";
      // A bare guess ("happy", "plaza.") is checked right here, like a typed command: left to the bot,
      // it sometimes took the word as chat ("glad you're happy") and the guess never counted.
      if (featureOn(cfg, chan, "wordGames") && words.looksLikeGuess(chan, text)) {
        const word = text.trim().replace(/[.!?]+$/, "");
        const r = guessWord(chan, line.nick, word);
        const msg = String(r.message ?? "");
        if (cfg.commandVoice === false) return { reply: msg };
        rememberRelay(chan, msg);
        return `[word game] ${line.nick} guessed ${word.toUpperCase()} in the word game, and it's already checked; don't call word_game_guess for it. ` +
          `Announce the result as the host: this game text word for word, plus one short sentence of your own if you like (a beat before it or a punchline after), ` +
          `all in one message under 350 characters; don't repeat the result in your own words: "${msg}"`;
      }
      if (featureOn(cfg, chan, "twentyQuestions") && parlor.twentyq.game(chan) && looksLikeQuestion(text))
        return "[20 questions] A game of 20 Questions is open. If this line is a yes or no question for it, check it with twenty_q_ask; " +
          "if it names one specific thing as a guess (\"is it a cat?\"), use twenty_q_guess; if it's just chat, answer normally or NO_REPLY.";
      if (featureOn(cfg, chan, "madlibs") && madlibs.looksLikeWord(chan, text))
        return `[mad lib] A Mad Lib is open (${madlibs.status(chan).message.replace(/^Mad Lib "[^"]*": /, "")}). If this line is a word for it, record it with madlib_word; if it's just chat, answer normally or NO_REPLY.`;
      return false;
    });

    // Who has spoken lately, per channel: a bomb can only be handed to someone who's around.
    const recent = new Map(); // chan -> Map(nick -> ms)
    function heardFrom(chan, nick) {
      if (!nick) return;
      const m = recent.get(low(chan)) ?? new Map();
      m.set(low(nick), Date.now());
      recent.set(low(chan), m);
    }
    const present = (chan, nick) => Date.now() - (recent.get(low(chan))?.get(low(nick)) ?? -Infinity) < 30 * 60_000;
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
        Promise.resolve(send([{ to: chan, text: plain }])).then(() => armBomb(chan, "announced plainly"))
          .catch((e) => log.warn?.(`${ID}: bomb post failed: ${e}`));
      }, cfg.commandVoice === false ? 5_000 : 60_000);
      timer.unref?.();
      waitingBombs.set(low(chan), timer);
    }
    function armBomb(chan, how) {
      clearTimeout(waitingBombs.get(low(chan)));
      waitingBombs.delete(low(chan));
      if (parlor.bomb.arm(chan)) log.info?.(`${ID}: bomb in ${chan} is ticking (${how})`);
    }
    const bombKey = Symbol.for(`openclaw.${ID}.bombs`);
    if (globalThis[bombKey]) clearInterval(globalThis[bombKey]);
    globalThis[bombKey] = setInterval(() => {
      for (const b of parlor.bomb.expire().filter((x) => featureOn(cfg, x.chan, "bomb")))
        speak(b.chan, `[bomb] Time ran out and the bomb in ${b.chan} went off. Tell it in your own voice, all in one message under 350 characters (${b.hint}), ` +
          `and include this word for word: "${b.facts}" Don't call any tools.`, { relay: b.facts, fallback: b.facts });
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
    async function speak(chan, note, { relay, fallback, onFail } = {}) {
      const id = `${ID}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (relay) rememberRelay(chan, relay, id);
      try {
        if (cfg.commandVoice === false) throw new Error("commandVoice is off");
        // without irc-enhancements' live-send patch a background turn's reply would go out on a
        // second connection under a fallback nick, so post the plain text instead
        if (globalThis[Symbol.for("openclaw.irc.liveSendPatched")] !== true) throw new Error("no live-send patch, so posting it plainly");
        const r = await api.runtime.subagent.run({ sessionKey: sessionFor(chan), message: note, deliver: true, idempotencyKey: id });
        log.info?.(`${ID}: asked the bot to speak in ${chan} (run ${r?.runId ?? id})`);
        return r?.runId ?? id;
      } catch (e) {
        log.warn?.(`${ID}: couldn't start a turn in ${chan}: ${e?.message ?? e}`);
        if (fallback) await Promise.resolve(helperSend()?.([{ to: chan, text: fallback }])).catch((x) => log.warn?.(`${ID}: fallback post failed: ${x}`));
        onFail?.();
        return null;
      }
    }
    // A spotted duck goes live (the clock starts, people can shoot or befriend it) when the bot's
    // announcement is actually sent: seen on the way out below. If none comes within 90 seconds,
    // it's announced plainly instead.
    const duckNote = (chan) => `[duck] A duck just turned up in ${chan}, and you're the one who spotted it. ` +
      "Tell the channel in your own voice, in one message under 250 characters, how it showed up, however you like (be inventive, and never the same way twice). " +
      `Start with the duck emoji and end with this, word for word: "${ARRIVE_TAIL}" Don't call any tools. Nobody can shoot or befriend it until your message is out.`;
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
      Promise.resolve(send([{ to: chan, text: w.text }]))
        .then(() => goLive(chan, "announced plainly"))
        .catch((e) => log.warn?.(`${ID}: duck post failed: ${e}`));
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
    const duckKey = Symbol.for(`openclaw.${ID}.ducks`);
    if (globalThis[duckKey]) clearInterval(globalThis[duckKey]);
    globalThis[duckKey] = setInterval(async () => {
      for (const p of outdoor.ducks.tick().filter((x) => featureOn(cfg, x.chan, "ducks"))) {
        if (p.kind === "arrive") {
          watchDuck(p.chan, p);
          if (cfg.commandVoice === false) { duckFallback(p.chan); continue; }
          speak(p.chan, duckNote(p.chan), { relay: ARRIVE_TAIL, onFail: () => duckFallback(p.chan) });
        } else {
          queueArt(p.chan, p.art);
          speak(p.chan, `[duck] The duck in ${p.chan} hung around, but nobody shot it or made friends with it, so it left. ` +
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
          `plus one short sentence of your own in your usual voice, all in one message under 350 characters. Don't call any tools. "${p.message}"`, { relay: p.message, fallback: p.message });
    }, 15_000);
    globalThis[key].unref?.();

    // Game text handed to the bot this turn, per channel. If its reply doesn't carry it word for
    // word, the text goes back in (irc-enhancements runs this before its own cleanup).
    // Tied to the turn (run) that got the text when OpenClaw says which one: two overlapping turns
    // ("ugh" then "b" seconds apart) each keep their own, so a reply never gets another turn's text.
    const relayed = new Map(); // chan -> [{ text, at, runId }]
    function rememberRelay(chan, text, runId) {
      if (!text || !/^[#&]/.test(String(chan))) return;
      const k = low(chan);
      // stale text is from a turn that ended without a reply and mustn't turn up in a later message
      relayed.set(k, [...(relayed.get(k) ?? []).filter((x) => Date.now() - x.at < (x.runId ? 120_000 : 30_000)),
        { text: String(text), at: Date.now(), runId: runId || undefined }]);
    }
    onOutgoing(ID, (o) => {
      const fx = outgoingFix(o);
      let out = fx.fixed;
      let game = fx.game; // this line carries game text: keep it in one line
      if (outdoor.ducks.isWaiting(o.chan) && String(out ?? o.text ?? "").includes("`bang")) {
        game = true;
        goLive(o.chan, `the bot's announcement${o.runId ? `, run ${o.runId}` : ""}`);
      }
      if (parlor.bomb.isWaiting(o.chan) && String(out ?? o.text ?? "").includes(`${prefix}cut`)) {
        game = true;
        armBomb(o.chan, `the bot's announcement${o.runId ? `, run ${o.runId}` : ""}`);
      }
      // 20 Questions: the secret never goes out while the game is on
      const names = parlor.twentyq.secretNames(o.chan);
      if (names.length) {
        const before = String(out ?? o.text ?? "");
        let t = before;
        for (const n of names) t = t.replace(new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(e?s)?\\b`, "gi"), "(the secret)");
        if (t !== before) { log.info?.(`${ID}: kept the 20 Questions secret out of a reply in ${o.chan}`); out = t; }
      }
      artAfterLine(o.chan);
      // irc-enhancements splits chatty replies into several lines; game lines stay whole
      if (game && globalThis[Symbol.for("openclaw.irc-enhancements.outgoingWhole")] === true) return { text: out, whole: true };
      return out;
    });
    function outgoingFix({ chan, text, runId }) {
      const k = low(chan);
      const all = (relayed.get(k) ?? []).filter((x) => Date.now() - x.at < 120_000);
      // this message's own turn, plus text with no turn attached (typed commands)
      const mine = all.filter((x) => !x.runId || !runId || x.runId === runId);
      const rest = all.filter((x) => !mine.includes(x));
      if (rest.length) relayed.set(k, rest); else relayed.delete(k);
      const list = mine;
      if (!list.length) return { fixed: undefined, game: false };
      let fixed = restoreGameText(text, list.map((x) => x.text));
      if (fixed) log.info?.(`${ID}: the reply in ${chan} reworded the game text; restored it`);
      const fit = fitLine(fixed ?? text, list.map((x) => x.text));
      if (fit) { fixed = fit; log.info?.(`${ID}: trimmed a game reply in ${chan} to fit one IRC line`); }
      return { fixed, game: true };
    }
    // A game reply must fit one IRC line (about 400 bytes once the server adds the nick and target),
    // or it's broken in two mid-sentence. Too long: drop the bot's own sentences after the game text,
    // then before it. The game text itself is never cut. Returns the new text, or undefined.
    function fitLine(text, gameTexts, max = 400) {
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
        "You're the host: put this game text in your reply word for word, and add one short sentence of your own in your usual voice, every time: set the scene before it or land a punchline after it, never a restatement of what it says, all in one message under 350 characters. " +
        "Only the game text is fixed: don't reword it or restate its letters, numbers or patterns in your own words, don't work anything out yourself (you can't see the answer), and never mention tool names. If it says the game is over, it's over." }],
        details: { ok: r.ok } });
      const p0 = (props, required) => ({ type: "object", additionalProperties: false, properties: props, ...(required ? { required } : {}) });
      return [
        {
          name: "random",
          description: "Fair randomness. Use it for any dice roll (\"2d6+3\", \"d20\"), coin flip, random number (\"1-100\"), picking between options, a magic 8-ball answer (kind 8ball) or a fortune cookie (kind fortune). Never make up a random result yourself.",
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
          parameters: p0({ category: { type: "string" }, difficulty: { type: "string", enum: ["easy", "medium", "hard"] }, skip: { type: "boolean" } }),
          async execute(_id, p) { return relay(await trivia.ask({ category: p?.category, difficulty: p?.difficulty, skip: p?.skip === true, chan })); },
        },
        {
          name: "trivia_answer",
          description: "Check a guess at the open trivia question (a letter A-D or the answer text). The point goes to the person whose line you're answering. Two guesses per person; wrong letters are ruled out. Never judge answers yourself.",
          parameters: p0({ guess: { type: "string" } }, ["guess"]),
          async execute(_id, p) { return relay(trivia.check({ nick: from, guess: p?.guess, chan })); },
        },
        {
          name: "trivia_reveal",
          description: "Reveal the open trivia question's answer and close it.",
          parameters: p0({}),
          async execute() { return relay(trivia.reveal(chan)); },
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
          async execute(_id, p) { return relay(guessWord(chan, from, p?.guess)); },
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
          async execute(_id, p) { return relay(madlibs.word({ chan, nick: from, word: p?.word })); },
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
            const r = parlor.twentyq.ask({ chan, nick: from, question: p?.question });
            if (r.ok) rememberRelay(chan, r.count, tctx?.runId);
            return out(r);
          },
        },
        {
          name: "twenty_q_guess",
          description: "Check a guess at the open 20 Questions game (one specific thing, like \"a penguin\"). The game judges it. Pass accept true only when the game said no but the guess means exactly the secret under another name.",
          parameters: p0({ guess: { type: "string" }, accept: { type: "boolean" } }, ["guess"]),
          async execute(_id, p) {
            const r = parlor.twentyq.guess({ chan, nick: from, guess: p?.guess, accept: p?.accept === true });
            if (!r.ok) return out(r);
            const res = relay(r);
            if (r.note) res.content[0].text += ` ${r.note}`;
            return res;
          },
        },
        {
          name: "twenty_q_status",
          description: "The open 20 Questions game: how many questions are left, stop it and reveal the secret (stop true), or the wins board (scores true).",
          parameters: p0({ stop: { type: "boolean" }, scores: { type: "boolean" } }),
          async execute(_id, p) { return p?.scores ? out(parlor.twentyq.scores()) : relay(p?.stop ? parlor.twentyq.stop(chan) : parlor.twentyq.status(chan)); },
        },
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
          async execute(_id, p) { return out(polls.vote({ chan, nick: from, choice: p?.choice })); },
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
      ];
    }, { names: ["random", "trivia_ask", "trivia_answer", "trivia_reveal", "trivia_scores", "word_game_start", "word_game_guess", "word_game_status", "madlib_start", "madlib_word", "madlib_status", "poll_start", "poll_vote", "poll_results", "poll_close", "twenty_q_start", "twenty_q_ask", "twenty_q_guess", "twenty_q_status"] });

    log.info?.(`${ID}: ready`);
  },
});
