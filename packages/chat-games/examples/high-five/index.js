// An example chat-games add-on: `highfive nick. Copy this folder somewhere of your own, change it, and
// list it in the chat-games config:
//   "addons": [{ "path": "~/chat-addons/high-five/index.js", "config": { "missChance": 0.2 } }]
// Everything an add-on can do is listed in lib/addons.js.
import fs from "node:fs";
import path from "node:path";

const ID = "highfive";

export default function highFive(host) {
  const { cfg, dir, prefix, low, lib } = host;
  const missChance = Number(cfg.missChance ?? 0.2);
  // its own file in chat-games' data folder
  const file = path.join(dir, "highfive.json");
  let state = { players: {} };
  try { state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* a fresh start */ }
  const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(state, null, 1)); };
  const player = (nick) => (state.players[low(nick)] ??= { nick, given: 0, missed: 0 });

  // shared lists: a stats board, an achievement, a bingo phrase
  lib.statGames.push({ key: ID, title: "High fives", file: "highfive.json", rows: (d) => d.players, rank: "given", fields: [["given", "Given"], ["missed", "Missed"]] });
  lib.achievements.push({ id: "highfive-10", game: "High fives", title: "Up top", desc: "gave 10 high fives", test: (v) => (v[ID]?.given ?? 0) >= 10 });
  lib.bingoPhrases.push("high five");

  return {
    id: ID, // owners switch it off per channel with features/channels: { "highfive": false }
    commands: {
      // c: { name, arg, rawArg, chan, nick, inChan, owner, botNick, on, say, tell, ... }
      highfive(c) {
        const to = c.rawArg.replace(/^@/, "").split(/\s+/)[0];
        if (!to) return { reply: `${c.nick}: ${prefix}highfive and a nick.` };
        const p = player(c.nick);
        const missed = Math.random() < missChance;
        if (missed) p.missed++; else p.given++;
        p.nick = c.nick;
        save();
        // say(): the bot announces it in its own voice, with this text word for word
        return c.say(missed ? `${c.nick} goes for a high five with ${to} and misses completely.` : `${c.nick} high-fives ${to}. Up top!`);
      },
    },
    aliases: { hi5: "highfive", highfives: "highfive" },
    help: { highfive: `${prefix}highfive nick gives someone a high five (sometimes you miss).` },
    helpGames: [ID],
    forget(nick) {
      if (!state.players[low(nick)]) return "";
      delete state.players[low(nick)];
      save();
      return "high fives";
    },
  };
}
