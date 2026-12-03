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
    const owners = cfg.ownerMasks ?? [];
    onForget(ID, (nick) => {
      const n = String(nick).toLowerCase();
      const parts = [];
      if (trivia.state.players[n]) { delete trivia.state.players[n]; trivia.save(); parts.push("trivia scores"); }
      if (words.state.wins[n]) { delete words.state.wins[n]; words.save(); parts.push("word game wins"); }
      if (words.state.tiles?.[n]) { delete words.state.tiles[n]; words.save(); parts.push("squares setting"); }
      const ml = madlibs.forgetNick(n); if (ml) parts.push(ml);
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
    const HELP = `Game commands: ${prefix}trivia (or ${prefix}trivia history, ${prefix}trivia hard), ${prefix}skip, ${prefix}reveal; ` +
      `${prefix}wordle, ${prefix}hangman, ${prefix}unscramble, ${prefix}hint, ${prefix}stop, ${prefix}board, ${prefix}tiles on or off; ${prefix}madlib (and ${prefix}skip a blank); ` +
      `${prefix}status, ${prefix}scores (or ${prefix}scores week), ${prefix}results, ${prefix}close. Or just ask me.`;
    const cmdRe = new RegExp(`^\\s*${esc}([a-z]+)(?:\\s+(.*?))?\\s*$`, "i");
    async function command({ chan, nick, senderId, text }) {
      const m = cmdRe.exec(text);
      if (!m) return null;
      const name = m[1].toLowerCase(), arg = String(m[2] ?? "").trim().toLowerCase();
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
          `Announce it as the host: this game text word for word, plus a short line of your own in your usual voice: "${msg}"`;
      };
      switch (name) {
        case "help": case "games": case "commands": return say(HELP);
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
          return say("No game is running.");
        }
        case "status": {
          const parts = [];
          if (words.game(chan)) parts.push(words.status(chan).message);
          if (madlibs.game(chan)) parts.push(madlibs.status(chan).message);
          const t = trivia.status?.(chan);
          if (t) parts.push(t);
          if (polls.open(chan)) parts.push(polls.results(chan).message);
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
        default: return say(`I don't know ${prefix}${name}. ${prefix}help lists the game commands.`);
      }
    }

    // Let open games and polls hear plain answers on IRC (needs openclaw-irc-enhancements), and
    // answer typed commands directly.
    letThrough(ID, async (line) => {
      const { chan } = line;
      // "Juniper: p", "juniper p", "b, Juniper": the guess (or command) without the bot's name
      let text = String(line.text ?? "");
      if (line.botNick) {
        const n = String(line.botNick).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        text = text.replace(new RegExp(`^\\s*@?${n}\\s*[:,]?\\s+`, "i"), "").replace(new RegExp(`[\\s,]+@?${n}\\s*[.!?]*\\s*$`, "i"), "");
      }
      line = { ...line, text };
      const c = await command(line).catch((e) => ({ reply: `That didn't work: ${e.message}` }));
      if (c) return c;
      if (featureOn(cfg, chan, "trivia") && trivia.looksLikeAnswer(text, chan))
        return "[trivia] Someone is answering the open trivia question without using your name. Check it with trivia_answer.";
      if (featureOn(cfg, chan, "polls") && polls.looksLikeVote(chan, text))
        return "[poll] Someone is voting in the open poll without using your name. Record it with poll_vote (reply briefly, or NO_REPLY).";
      if (featureOn(cfg, chan, "wordGames") && words.looksLikeGuess(chan, text))
        return "[word game] Someone is guessing in the word game without using your name. Check it with word_game_guess.";
      if (featureOn(cfg, chan, "madlibs") && madlibs.looksLikeWord(chan, text))
        return `[mad lib] A Mad Lib is open (${madlibs.status(chan).message.replace(/^Mad Lib "[^"]*": /, "")}). If this line is a word for it, record it with madlib_word; if it's just chat, answer normally or NO_REPLY.`;
      return false;
    });

    // Close polls whose time is up; announce through the irc-enhancements helper nick when there is one.
    const key = Symbol.for(`openclaw.${ID}.timer`);
    if (globalThis[key]) clearInterval(globalThis[key]);
    globalThis[key] = setInterval(async () => {
      const done = polls.expire().filter((p) => featureOn(cfg, p.chan, "polls"));
      if (!done.length) return;
      const send = helperSend();
      if (!send || !done.some((p) => /^[#&]/.test(p.chan))) return log.info?.(`${ID}: ${done.length} poll(s) closed (no helper bot to announce)`);
      try { await send(done.filter((p) => /^[#&]/.test(p.chan)).map((p) => ({ to: p.chan, text: p.message }))); }
      catch (e) { log.warn?.(`${ID}: poll announce failed: ${e}`); }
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
    onOutgoing(ID, ({ chan, text, runId }) => {
      const k = low(chan);
      const all = (relayed.get(k) ?? []).filter((x) => Date.now() - x.at < 120_000);
      // this message's own turn, plus text with no turn attached (typed commands)
      const mine = all.filter((x) => !x.runId || !runId || x.runId === runId);
      const rest = all.filter((x) => !mine.includes(x));
      if (rest.length) relayed.set(k, rest); else relayed.delete(k);
      const list = mine;
      if (!list.length) return undefined;
      const fixed = restoreGameText(text, list.map((x) => x.text));
      if (fixed) log.info?.(`${ID}: the reply in ${chan} reworded the game text; restored it`);
      return fixed;
    });

    api.registerTool((tctx) => {
      const from = nickOf(tctx?.requesterSenderId) || "someone";
      const chan = chanFor(tctx, cfg.defaultChannel);
      const owner = isOwner(tctx, owners);
      const out = (r) => ({ content: [{ type: "text", text: r.message ?? r.text }], details: { ok: r.ok } });
      // Game text: handed over as a quote to pass on intact. The model can't see the answer, so
      // anything it works out itself is a guess; its voice goes around the facts.
      const relay = (r) => (rememberRelay(chan, r.message, tctx?.runId), { content: [{ type: "text", text:
        `Game text: "${r.message}" ` +
        "You're the host: put this game text in your reply word for word, and add a short line of your own in your usual voice before or after it (a reaction, a tease, encouragement), every time. " +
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
    }, { names: ["random", "trivia_ask", "trivia_answer", "trivia_reveal", "trivia_scores", "word_game_start", "word_game_guess", "word_game_status", "madlib_start", "madlib_word", "madlib_status", "poll_start", "poll_vote", "poll_results", "poll_close"] });

    log.info?.(`${ID}: ready`);
  },
});
