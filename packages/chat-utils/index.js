// chat-utils: exact maths, unit conversion, world time and time-zone conversion, countdowns,
// moon phase, and the host machine's CPU, RAM and disk use. Works on any channel.
import { liveApi, runTurn } from "./lib/live.js";
import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { calculate, convertUnits, timeIn, convertTime, countdown, moonPhase } from "./lib/calc.js";
import { SystemStatus } from "./lib/sysinfo.js";
import { LaterChecks, checkPrompt } from "./lib/later.js";
import { Godville } from "./lib/godville.js";
import { Kiwix, docsHint, makeCatalog } from "./lib/kiwix.js";
import { ArchPackages } from "./lib/arch.js";
import { ProjectNews } from "./lib/news.js";
import { Xkcd } from "./lib/xkcd.js";
import { Braille } from "./lib/braille.js";
import { nickOf, isOwner, dataDirFor, onForget, helperSend, helperTrigger } from "./lib/util.js";
import { randomBytes } from "node:crypto";
import path from "node:path";

const ID = "chat-utils";

export default definePluginEntry({
  id: ID,
  name: "Chat Utilities",
  description: "Calculator, unit and time-zone conversion, countdowns, moon phase and host status.",
  register(realApi) {
    const api = liveApi(realApi, ID);
    const log = api.logger ?? console;
    const cfg = api.pluginConfig ?? {};
    const tz = cfg.timeZone || "UTC";
    const host = new SystemStatus({ mode: cfg.hostMode || "auto", excludeDrives: cfg.excludeDrives ?? [], label: cfg.hostLabel || "Host",
      gpu: cfg.gpu !== false, gpuIndex: cfg.gpuIndex ?? 0 });
    const say = (text) => ({ content: [{ type: "text", text }], details: {} });
    const p0 = (props, required) => ({ type: "object", additionalProperties: false, properties: props, ...(required ? { required } : {}) });
    const tools = [
      { name: "calculate", description: "Exact arithmetic. Use it for any maths instead of working it out yourself: + - * / % ^, brackets, '15% of 80', sqrt, abs, round, floor, ceil, ln, log, sin/cos/tan (degrees), pi, e.",
        parameters: p0({ expression: { type: "string" } }, ["expression"]),
        async execute(_id, p) { return say(calculate(p?.expression).text); } },
      { name: "convert_units", description: "Convert units: length, weight, volume (incl. cups, tbsp), speed, temperature (c/f/k), data sizes, time, area.",
        parameters: p0({ value: { type: "number" }, from: { type: "string" }, to: { type: "string" } }, ["value", "from", "to"]),
        async execute(_id, p) { return say(convertUnits(p?.value, p?.from, p?.to).text); } },
      { name: "time_in", description: "Current local time in a time zone or region: eastern, uk, Europe/Berlin, UTC+2, Asia/Tokyo...",
        parameters: p0({ where: { type: "string" } }, ["where"]),
        async execute(_id, p) { return say(timeIn(p?.where).text); } },
      { name: "convert_time", description: "Convert a clock time between time zones, e.g. 6pm eastern in uk time.",
        parameters: p0({ time: { type: "string" }, from_zone: { type: "string" }, to_zone: { type: "string" } }, ["time", "from_zone", "to_zone"]),
        async execute(_id, p) { return say(convertTime(p?.time, p?.from_zone, p?.to_zone).text); } },
      { name: "countdown", description: `Days until a date or holiday (Christmas, Halloween, 'March 14', '2027-01-01'). Pass the asker's time zone if not ${tz}.`,
        parameters: p0({ date: { type: "string" }, timezone: { type: "string" } }, ["date"]),
        async execute(_id, p) { return say(countdown(p?.date, p?.timezone || tz).text); } },
      { name: "moon_phase", description: "Current moon phase and illumination, or for a date.",
        parameters: p0({ date: { type: "string" } }),
        async execute(_id, p) { return say(moonPhase(p?.date ? Date.parse(/\d{4}/.test(p.date) ? p.date : `${p.date} ${new Date().getFullYear()}`) : Date.now()).text); } },
    ];
    if (cfg.hostStatus !== false) tools.push({
      name: "system_status", description: "The host machine's current CPU load, RAM, GPU memory (the GPU your local models run on) and local disk use. Answer in one short sentence.",
      parameters: p0({}),
      async execute() {
        try { return say(await host.get()); } catch (e) { log.warn?.(`${ID}: host status failed: ${e}`); return say("Couldn't read the host's stats right now."); }
      },
    });
    if (cfg.braille !== false) {
      const br = new Braille();
      tools.push({
        name: "braille",
        description: "Print to braille or braille back to print (liblouis); use it instead of working braille out yourself. Gives Unicode cells, dot numbers (read those to people without a display) and ASCII braille. " +
          "Braille cells, or ASCII braille with direction from_braille, are read back as print.",
        parameters: p0({
          text: { type: "string" },
          direction: { type: "string", enum: ["to_braille", "from_braille"] },
          code: { type: "string", description: "ueb2 (default), ueb1, ebae2, ebae1, computer, or a liblouis table file name." },
        }, ["text"]),
        async execute(_id, p) { return say(await br.translate({ text: p?.text, direction: p?.direction, code: p?.code })); },
      });
    }
    // what the bot knows about the docs server's books (aliases, projects, how to describe them)
    let docsCatalog = makeCatalog(null);
    if (cfg.docs?.enabled !== false && cfg.docs?.catalogFile) {
      try { docsCatalog = makeCatalog(cfg.docs.catalogFile); }
      catch (e) { log.warn?.(`${ID}: ${e.message}; using the built-in docs catalog`); }
    }
    if (cfg.docs?.enabled !== false && cfg.docs?.hints !== false) {
      // the latest user message of this turn
      const latest = (event) => {
        if (typeof event?.prompt === "string") return event.prompt.slice(-2000);
        const msgs = event?.messages ?? [];
        for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i]?.role === "user") {
          const c = msgs[i].content;
          return typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => x?.text ?? "").join(" ") : "";
        }
        return "";
      };
      api.on("before_prompt_build", async (event) => {
        const note = docsHint(latest(event), docsCatalog);
        return note ? { appendContext: note } : undefined;
      });
    }
    if (cfg.docs?.enabled !== false) {
      const kiwix = new Kiwix({ baseUrl: cfg.docs?.baseUrl, vectorsDir: cfg.docs?.vectorsDir, embedUrl: cfg.docs?.embedUrl, minScore: cfg.docs?.minScore, catalog: docsCatalog });
      tools.push({
        name: "docs_lookup",
        description: docsCatalog.toolDescription,
        parameters: p0({ query: { type: "string", description: "What to search for" },
          source: { type: "string", description: docsCatalog.sourceDescription },
          read: { type: "string", description: "A page path from a search result (/content/...), to read it" },
          offset: { type: "number", description: "Where to continue a long page" } }),
        async execute(_id, p) {
          try {
            if (p?.read) return say((await kiwix.read(p.read, { offset: p.offset })).message);
            if (!p?.query) return say(await kiwix.list());
            return say((await kiwix.search(p.query, p.source)).message);
          } catch (e) { return say(String(e?.message ?? e)); }
        },
      });
    }
    if (cfg.arch !== false) {
      const arch = new ArchPackages();
      tools.push({
        name: "arch_package",
        description: "Look up an Arch Linux package in the official repos and the AUR: version, repo, description, dependencies, last update and out-of-date flag (it also checks the -git version in the AUR). " +
          "If the name doesn't match exactly, it lists close matches. Use it for 'is X in Arch?', 'what version of X does Arch have?', 'is X in the AUR?'. Answer briefly.",
        parameters: p0({ name: { type: "string", description: "Package name, e.g. orca, fenrir, espeak-ng" } }, ["name"]),
        async execute(_id, p) { return say((await arch.lookup(p?.name)).message); },
      });
    }
    if (cfg.news !== false) {
      const pn = cfg.projectNews ?? {};
      const news = new ProjectNews({ gitea: pn.gitea, projects: pn.projects, aliases: pn.aliases });
      tools.push({
        name: "project_news",
        description: "What's new in a project: the latest stable release and its changes (channel dev only for betas, RCs, git or what's coming next). " +
          `Knows ${news.known()}, or owner/repo on GitHub. Summarize in plain words.`,
        parameters: p0({ project: { type: "string", description: "Project name (nvda, orca...) or owner/repo" },
          channel: { type: "string", enum: ["stable", "dev"], description: "stable (default): latest stable release. dev: pre-releases and unreleased changes" },
          count: { type: "number", description: "How many changes to list, 1 to 10 (default 5)" } }, ["project"]),
        async execute(_id, p) { return say((await news.news(p?.project, p?.count, p?.channel)).message); },
      });
    }
    if (cfg.xkcd !== false) {
      // the picture described by a vision model in a one-off call, so no image sits in the chat history
      const xv = cfg.xkcdVision ?? {};
      const xkcd = new Xkcd({ vision: xv.model ? { url: xv.url, model: xv.model, apiKey: process.env[xv.apiKeyEnv || "OPENROUTER_API_KEY"], extra: xv.extra } : null });
      tools.push({
        name: "xkcd",
        description: "An xkcd comic: random (default), the latest, or a number. Returns its title, year, alt text, link, a transcript, and the comic's picture so you can see it. " +
          "Use it for every xkcd request, and describe the comic from what it returns (people here use screen readers).",
        parameters: p0({ comic: { type: "string", description: "A number, 'latest', or 'random' (default)" } }),
        async execute(_id, p) {
          try { return { content: Xkcd.content(await xkcd.comic(p?.comic)), details: {} }; } catch (e) { return say(`Couldn't get an xkcd: ${e?.message ?? e}`); }
        },
      });
    }
    for (const t of tools) api.registerTool(t);

    // ---- godville: a god's hero from Godville's public API ----
    if (cfg.godville !== false) {
      const gv = new Godville({ file: path.join(dataDirFor(cfg, ID), "godville.json") });
      onForget(`${ID}:godville`, (nick) => gv.forgetNick(nick));
      api.registerTool((tctx) => {
        const nick = nickOf(tctx?.requesterSenderId) || "someone";
        return {
          name: "godville",
          description: "Godville (the zero-player RPG at godvillegame.com): look up a god's hero by god name (level, motto, pet, temple bricks, ark, arena record, clan). " +
            "With no god given, it looks up the asker's saved god. set_my_god saves the asker's own god name. Public profiles only: no current health, quest or diary. Tell it in your own words, briefly.",
          parameters: p0({ god: { type: "string", description: "Godville god name; omit for the asker's own" }, set_my_god: { type: "string" } }),
          async execute(_id, p) {
            if (p?.set_my_god) {
              const r = await gv.lookup(p.set_my_god);
              if (!r.ok) return say(r.message);
              return say(`${gv.setGod(nick, r.data.godname).message} ${r.message}`);
            }
            const god = p?.god || gv.godOf(nick);
            if (!god) return say(`${nick} hasn't saved a Godville god yet; ask for their god name and save it with set_my_god.`);
            return say((await gv.lookup(god)).message);
          },
        };
      }, { names: ["godville"] });
    }

    // ---- check_later: "look again in a few minutes" ----
    // At the time, a real turn runs in the same conversation with the bot's usual tools (whatever
    // the conversation's tool policy allows), and the reply is delivered there.
    const later = new LaterChecks({ file: path.join(dataDirFor(cfg, ID), "later.json"),
      maxPerPerson: cfg.checkLater?.perPerson ?? 3, maxMinutes: cfg.checkLater?.maxMinutes ?? 180 });
    onForget(`${ID}:later`, (nick) => later.forgetNick(nick));
    if (cfg.checkLater?.enabled !== false) {
      api.registerTool((tctx) => {
        const nick = nickOf(tctx?.requesterSenderId) || "someone";
        const owner = isOwner(tctx, cfg.ownerMasks ?? []);
        return {
          name: "check_later",
          description: "Check back on something later, when someone asks you to look again or check in a while: the laptop's stats in a minute, the weather in an hour, whether a site is back up in ten minutes. " +
            "At that time you get a turn here with your usual tools and reply to them. 1 to 180 minutes, up to 3 waiting per person. " +
            "Pass list true to see waiting checks, or cancel with a check number. For a plain reminder to a person, use remind instead.",
          parameters: p0({ in_minutes: { type: "number" }, what: { type: "string", description: "What to check, in a few words, e.g. 'the laptop's CPU and RAM again'" },
            list: { type: "boolean" }, cancel: { type: "string" } }),
          async execute(_id, p) {
            if (p?.cancel) return say(later.cancel({ id: p.cancel, nick, isOwner: owner }).message);
            if (p?.list) return say(later.list({ nick, all: owner, sessionKey: tctx?.sessionKey }).message);
            const r = later.add({ sessionKey: tctx?.sessionKey, nick, isOwner: owner, minutes: p?.in_minutes, what: p?.what });
            if (r.ok) log.info?.(`${ID}: check ${r.item.id} for ${nick} in ${r.item.minutes} min: ${r.item.what}`);
            return say(r.message);
          },
        };
      }, { names: ["check_later"] });

      const key = Symbol.for(`openclaw.${ID}.laterTimer`);
      if (globalThis[key]) clearInterval(globalThis[key]);
      globalThis[key] = setInterval(async () => {
        const { due, stale } = later.takeDue();
        for (const x of stale) log.warn?.(`${ID}: dropped check ${x.id} for ${x.nick} (missed while the gateway was down): ${x.what}`);
        for (const x of due) {
          // IRC with irc-enhancements' helper: the helper posts a short line and the bot answers it on
          // its own live connection. (A background delivery would go out on OpenClaw's one-off
          // connection, under a fallback nick like "Bot_".)
          const chan = /:irc:group:([#&][^\s:]+)/.exec(x.sessionKey)?.[1];
          const send = helperSend();
          // With the local IRC live-send patch (irc-enhancements' scripts/irc-live-send.mjs), a
          // background delivery already goes out on the bot's own connection: no helper line needed.
          const liveSend = globalThis[Symbol.for("openclaw.irc.liveSendPatched")] === true;
          if (chan && send && !liveSend) {
            const token = `${x.id}-${randomBytes(3).toString("hex")}`;
            helperTrigger(token, { note: checkPrompt(x), forNick: x.nick, id: `check ${x.id}` });
            try {
              await send([{ to: chan, text: `[check ${token}] Checking on "${x.what}" for ${x.nick}.` }]);
              log.info?.(`${ID}: check ${x.id} for ${x.nick} started in ${chan} via the helper`);
              continue;
            } catch (e) { log.warn?.(`${ID}: helper couldn't post check ${x.id}, delivering directly: ${e?.message ?? e}`); }
          }
          try {
            const r = await runTurn(ID, { sessionKey: x.sessionKey, message: checkPrompt(x), deliver: true, idempotencyKey: `${ID}-check-${x.id}-${x.at}` });
            log.info?.(`${ID}: check ${x.id} for ${x.nick} started (run ${r?.runId ?? "?"})`);
          } catch (e) { log.warn?.(`${ID}: check ${x.id} for ${x.nick} couldn't start: ${e?.message ?? e}`); }
        }
      }, 15_000);
      globalThis[key].unref?.();
    }

    log.info?.(`${ID}: ready (host mode ${host.mode})`);
  },
});
