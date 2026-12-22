// Long-running story games: a character and an adventure that carry on across days and sessions
// until the character dies, gets rich, wins a kingdom, or whatever ending the player picked. The
// bot tells the story; this keeps the record on disk, so nothing depends on the bot's own memory:
// the character sheet and other details (fields), a running summary, and a short line per scene.
import fs from "node:fs";
import path from "node:path";
import { StoryRules } from "./storyrules.js";

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, n);
const nickOk = (s) => clean(s, 30).replace(/^@/, "").replace(/[.!?,:;]+$/, "");
const FIELD_RE = /^[a-z][a-z0-9_]{0,23}$/;
// the usual fields, in the order they're shown; others can be added
const ORDER = ["character", "ending", "tone", "story", "location", "inventory", "money", "health", "quests", "party", "world", "notes"];
const ago = (ms) => {
  const m = Math.round(ms / 60_000);
  if (m < 2) return "just now";
  if (m < 90) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} hours ago`;
  return `${Math.round(h / 24)} days ago`;
};

export class Campaigns {
  constructor({ file, now = () => Date.now(), maxScenes = 300, showScenes = 12, maxFields = 20, fieldChars = 1500, sceneChars = 400,
    maxCards = 60, cardChars = 800, maxFacts = 30, factChars = 200, recapAfterHours = 3, rand = Math.random } = {}) {
    Object.assign(this, { file, now, maxScenes, showScenes, maxFields, fieldChars, sceneChars, maxCards, cardChars, maxFacts, factChars, recapAfterMs: recapAfterHours * 3_600_000 });
    this.rules = new StoryRules({ rand, now, sessionGapMs: recapAfterHours * 3_600_000 });
    try { this.state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.state = {}; }
    this.state.campaigns ??= {};
    for (const c of Object.values(this.state.campaigns)) { c.owner ??= c.players?.[0] ?? ""; c.cards ??= {}; c.facts ??= []; c.rolledAt ??= c.fields?.story ? c.sceneCount : 0; }
    this.recapped = new Map(); // story id -> when the bot was last told to open with a recap
  }
  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.state, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  // Private stories (started in a DM) exist only in a DM with one of their players: in a channel, or
  // in anyone else's DM, they aren't listed, loaded or mentioned. where: { private, nick } of the conversation.
  #sees(c, where) { return !c.private || Boolean(where?.private && where.nick && this.#plays(c, where.nick)); }
  #all(where = {}) { return Object.values(this.state.campaigns).filter((c) => this.#sees(c, where)); }
  #plays(c, nick) { return c.players.some((p) => low(p) === low(nick)); }
  #mine(nick, where) { return this.#all(where).filter((c) => this.#plays(c, nick)); }
  // every story, private ones included and marked, for the stats export (never shown in chat)
  everything() { return Object.values(this.state.campaigns); }
  #pick(nick, title, where) {
    const t = low(clean(title, 80));
    if (t) {
      const all = this.#all(where).filter((c) => low(c.title) === t || low(c.id) === t);
      const loose = all.length ? all : this.#all(where).filter((c) => low(c.title).includes(t));
      const theirs = loose.filter((c) => !nick || this.#plays(c, nick));
      const list = (theirs.length ? theirs : loose).sort((a, b) => (a.status === "active") - (b.status === "active") || a.updated - b.updated);
      return list.length ? { c: list[list.length - 1] } : { err: `There's no story called "${clean(title, 80)}".` };
    }
    const on = this.#mine(nick, where).filter((c) => c.status === "active");
    if (on.length === 1) return { c: on[0] };
    if (!on.length) return { err: `${nick} has no story going. Start one with campaign_start.` };
    return { err: `${nick} has ${on.length} stories going: ${on.map((c) => `"${c.title}"`).join(", ")}. Say which (title).` };
  }
  #canEdit(c, by, owner) { return owner || this.#plays(c, by); }

  start({ chan, by, player, players = [], title, character, ending, setting, tone, where = {}, private: priv }) {
    const who = nickOk(player) || by;
    const name = clean(title, 80) || `${who}'s adventure`;
    if (this.#mine(who, { private: true, nick: who }).some((c) => c.status === "active" && low(c.title) === low(name)))
      return { ok: false, message: `${who} already has a story called "${name}" going. Load it with campaign_load.` };
    let id = low(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "story";
    for (let n = 2, base = id; this.state.campaigns[id]; n++) id = `${base}-${n}`;
    const now = this.now();
    const fields = {};
    if (clean(character, this.fieldChars)) fields.character = clean(character, this.fieldChars);
    if (clean(ending, this.fieldChars)) fields.ending = clean(ending, this.fieldChars);
    if (clean(setting, this.fieldChars)) fields.world = clean(setting, this.fieldChars);
    if (clean(tone, 300)) fields.tone = clean(tone, 300);
    const ps = [who, ...players.map(nickOk).filter(Boolean)].filter((p, i, a) => a.findIndex((x) => low(x) === low(p)) === i);
    // started in a DM: private unless they say otherwise; in a channel: shared unless they ask
    const isPrivate = priv == null ? Boolean(where.private) : Boolean(priv);
    this.state.campaigns[id] = { id, title: name, owner: who, players: ps, chan: where.private ? "" : chan || "", ...(isPrivate ? { private: true } : {}), status: "active", created: now, updated: now, fields, scenes: [], sceneCount: 0,
      cards: {}, facts: [], rolledAt: 0 };
    this.save();
    return { ok: true, id, message: `Started ${isPrivate ? "a private story, " : ""}"${name}" for ${ps.join(" and ")}.${isPrivate ? " It only comes up in a private message with its players, never in the channel or on the stats site." : ""} Saved so far: ${Object.keys(fields).join(", ") || "nothing yet"}. ` +
      "Save after every scene (campaign_save): a one-line scene summary, plus any field that changed." };
  }

  load({ nick, title, card, where }) {
    const { c, err } = this.#pick(nick, title, where);
    if (err) return { ok: false, message: err };
    if (clean(card, 60)) {
      const hit = this.#cardsIn(c, clean(card, 60), 1)[0] ?? c.cards[low(clean(card, 60))];
      return hit ? { ok: true, id: c.id, message: `Card "${hit.name}" (${hit.keys.join(", ")}): ${hit.text}` }
        : { ok: false, message: `"${c.title}" has no card for "${clean(card, 60)}". Cards: ${this.#cardNames(c) || "none yet"}.` };
    }
    const now = this.now();
    const keys = [...ORDER.filter((k) => c.fields[k]), ...Object.keys(c.fields).filter((k) => !ORDER.includes(k)).sort()];
    const shown = c.scenes.slice(-this.showScenes);
    const older = c.sceneCount - shown.length;
    // cards for whatever is in play right now (where they are, the latest scenes); the rest by name
    const live = this.#cardsIn(c, [c.fields.location, ...shown.slice(-3).map((s) => s.text)].join(" "), 5);
    const lines = [
      `${c.private ? "Private story" : "Story"} "${c.title}" (${c.status === "active" ? "still going" : `ended: ${c.outcome || "no outcome saved"}`}), players: ${c.players.join(", ")}${c.owner && c.players.length > 1 ? ` (${c.owner} started it)` : ""}. ` +
        `Started ${ago(now - c.created)}, last played ${ago(now - c.updated)}, ${c.sceneCount} scene${c.sceneCount === 1 ? "" : "s"} so far.`,
      this.rules.describe(c).replace(/^"[^"]*": /, "Rules: "),
      ...(c.facts.length ? [`Settled (always true, never contradict): ${c.facts.map((f, i) => `${i + 1}. ${f}`).join(" ")}`] : []),
      ...keys.map((k) => `${k}: ${c.fields[k]}`),
      ...live.map((k) => `card "${k.name}": ${k.text}`),
      ...(Object.keys(c.cards).length > live.length ? [`Other cards (campaign_load with card for one): ${this.#cardNames(c, live)}.`] : []),
      shown.length ? `Latest scenes${older > 0 ? ` (${older} earlier ones are only in "story")` : ""}:` : "No scenes saved yet.",
      ...shown.map((s) => `${s.n}. ${s.text}`),
    ];
    return { ok: true, id: c.id, message: lines.join("\n") };
  }

  // ---- story cards: one per person, place, faction or thing, brought up when its name is mentioned ----
  #cardNames(c, skip = []) { return Object.values(c.cards).filter((k) => !skip.includes(k)).map((k) => k.name).join(", "); }
  #cardsIn(c, text, max = 4) {
    const t = ` ${low(text).replace(/[^a-z0-9']+/g, " ")} `;
    if (!t.trim()) return [];
    return Object.values(c.cards).map((k) => ({ k, n: k.keys.filter((w) => t.includes(` ${low(w).replace(/[^a-z0-9']+/g, " ").trim()} `)).length }))
      .filter((x) => x.n).sort((a, b) => b.n - a.n || b.k.updated - a.k.updated).slice(0, max).map((x) => x.k);
  }
  card({ nick, title, name, keys, text, by, owner = false, where }) {
    const { c, err } = this.#pick(nick || by, title, where);
    if (err) return { ok: false, message: err };
    if (!this.#canEdit(c, by, owner)) return { ok: false, message: `Only ${c.players.join(" or ")} (or an owner) can change "${c.title}".` };
    const n = clean(name, 60);
    if (!n) return { ok: false, message: "A card needs a name (a person, place, faction or thing)." };
    const id = low(n);
    const body = clean(text, this.cardChars);
    if (!body) {
      if (!c.cards[id]) return { ok: false, message: `There's no card called "${n}".` };
      delete c.cards[id];
      this.save();
      return { ok: true, message: `Removed the card for "${n}".` };
    }
    if (!c.cards[id] && Object.keys(c.cards).length >= this.maxCards) return { ok: false, message: `"${c.title}" already has ${this.maxCards} cards: remove one first.` };
    // the words that bring it up: the ones given, or the name and its longer words ("Old Mag", "Mag")
    const given = (Array.isArray(keys) ? keys : String(keys ?? "").split(",")).map((k) => clean(k, 40)).filter(Boolean);
    const words = n.split(/\s+/).filter((w) => w.length >= 4 && !/^(the|and|of|with|from)$/i.test(w));
    const ks = [...new Set([n, ...given, ...words].map((k) => k.trim()).filter(Boolean))].slice(0, 8);
    const isNew = !c.cards[id];
    c.cards[id] = { name: n, keys: ks, text: body, updated: this.now() };
    this.save();
    return { ok: true, message: `${isNew ? "Added" : "Updated"} the card for "${n}" (it comes up when someone says ${ks.join(", ")}).` };
  }

  // What the bot is told when people with stories going are talking: the story's tone, what's
  // settled, the cards for whatever was just mentioned, and nudges to recap or to roll up the summary.
  context({ nicks = [], text = "", where } = {}) {
    const now = this.now();
    const out = [];
    for (const g of this.activeFor(nicks, where)) {
      const c = this.state.campaigns[g.id];
      const bits = [`${g.nick} has a saved ${c.private ? "private " : ""}story going: "${c.title}" (${g.scenes} scene${g.scenes === 1 ? "" : "s"}, last played ${g.last}).`];
      if (c.fields.tone) bits.push(`Its tone: ${c.fields.tone}.`);
      bits.push(this.rules.contextLine(c));
      if (c.facts.length) bits.push(`Settled in it: ${c.facts.join("; ")}.`);
      const cards = this.#cardsIn(c, `${text} ${c.scenes.at(-1)?.text ?? ""}`, 3);
      let room = 1200;
      for (const k of cards) { const s = `Card "${k.name}": ${k.text}`; if (s.length > room) break; bits.push(s); room -= s.length; }
      if (now - c.updated > this.recapAfterMs && !((this.recapped.get(c.id) ?? 0) > c.updated)) {
        this.recapped.set(c.id, now);
        bits.push(`It's been ${ago(now - c.updated).replace(/ ago$/, "")} since it was last played: if they're picking it back up, load it and open with a short "previously on" recap (two or three sentences) before going on.`);
      }
      if (c.sceneCount - (c.rolledAt ?? 0) >= this.showScenes - 2)
        bits.push(`When you next save it, also rewrite fields.story so the summary covers everything up to now (scenes ${(c.rolledAt ?? 0) + 1} to ${c.sceneCount} aren't in it yet).`);
      out.push(bits.join(" "));
    }
    if (!out.length) return "";
    return "[story games] " + out.join("\n") +
      "\nIf this line is them playing, call campaign_load first (unless you already did in the last few messages) and campaign_save after each scene. Never make up what happened before: it's in the save. " +
      "Their character is theirs: never decide what it does, says, thinks or feels beyond what they wrote, and don't move it on without them; describe the world, play everyone else, and end on what they do next.";
  }

  // fields: { name: "new text" }; an empty string removes the field. scene: one line on what just happened.
  // ---- the optional rules (storyrules.js): set by the player; checks, luck, tracked numbers, oracle ----
  #play(nick, title, by, owner, fn, { write = true, where } = {}) {
    const { c, err } = this.#pick(nick || by, title, where);
    if (err) return { ok: false, message: err };
    if (write && !this.#canEdit(c, by, owner)) return { ok: false, message: `Only ${c.players.join(" or ")} (or an owner) can do that in "${c.title}".` };
    if (c.status !== "active") return { ok: false, message: `"${c.title}" has ended.` };
    const r = fn(c);
    this.save();
    return { ...r, title: c.title };
  }
  setRules({ nick, title, mode, luck, by, owner = false, where }) { return this.#play(nick, title, by, owner, (c) => this.rules.set(c, { mode, luck }), { write: Boolean(mode || (luck != null && luck !== "")), where }); }
  check({ nick, title, what, edge, by, owner = false, where }) { return this.#play(nick, title, by, true, (c) => this.rules.check(c, { what, edge }), { where }); }
  useLuck({ nick, title, how, by, owner = false, where }) { return this.#play(nick, title, by, owner, (c) => this.rules.luck(c, { how }), { where }); }
  track({ nick, title, by, owner = false, where, ...o }) { return this.#play(nick, title, by, owner, (c) => this.rules.track(c, o), { write: Boolean(o.name), where }); }
  oracle({ nick, title, question, likelihood, by, where }) { return this.#play(nick, title, by, true, (c) => this.rules.oracle(c, { question, likelihood }), { where }); }

  update({ nick, title, fields = {}, scene, players, facts_add = [], facts_remove = [], went, privacy, by, owner = false, where }) {
    const { c, err } = this.#pick(nick || by, title, where);
    if (err) return { ok: false, message: err };
    if (!this.#canEdit(c, by, owner)) return { ok: false, message: `Only ${c.players.join(" or ")} (or an owner) can change "${c.title}".` };
    if (c.status !== "active") return { ok: false, message: `"${c.title}" has ended. Start a new story to keep playing.` };
    const changed = [], removed = [], refused = [];
    for (const [k0, v] of Object.entries(fields && typeof fields === "object" ? fields : {})) {
      const k = low(k0).trim().replace(/\s+/g, "_");
      if (!FIELD_RE.test(k)) { refused.push(k0); continue; }
      const text = clean(v, this.fieldChars);
      if (!text) { if (c.fields[k] != null) { delete c.fields[k]; removed.push(k); } continue; }
      if (c.fields[k] == null && Object.keys(c.fields).length >= this.maxFields) { refused.push(k); continue; }
      c.fields[k] = text;
      changed.push(k);
    }
    for (const p of (Array.isArray(players) ? players : []).map(nickOk).filter(Boolean))
      if (!this.#plays(c, p)) { c.players.push(p); changed.push(`player ${p}`); }
    // settled facts: removed by number (1 is the first) or by their text, then the new ones added
    const drop = new Set();
    for (const r of (Array.isArray(facts_remove) ? facts_remove : [facts_remove]).map((x) => String(x ?? "").trim()).filter(Boolean)) {
      const i = /^\d+$/.test(r) ? Number(r) - 1 : c.facts.findIndex((f) => low(f) === low(r) || low(f).includes(low(r)));
      if (i >= 0 && i < c.facts.length) drop.add(i);
    }
    if (drop.size) { c.facts = c.facts.filter((_, i) => !drop.has(i)); changed.push(`${drop.size} settled fact${drop.size === 1 ? "" : "s"} removed`); }
    let added = 0;
    for (const f of (Array.isArray(facts_add) ? facts_add : [facts_add]).map((x) => clean(x, this.factChars)).filter(Boolean)) {
      if (c.facts.some((x) => low(x) === low(f))) continue;
      if (c.facts.length >= this.maxFacts) { refused.push(`fact "${f.slice(0, 30)}" (at most ${this.maxFacts}: fold some into the story summary)`); continue; }
      c.facts.push(f);
      added++;
    }
    if (added) changed.push(`${added} settled fact${added === 1 ? "" : "s"} added`);
    const s = clean(scene, this.sceneChars);
    if (s) {
      c.sceneCount++;
      c.scenes.push({ n: c.sceneCount, at: this.now(), text: s });
      if (c.scenes.length > this.maxScenes) c.scenes.splice(0, c.scenes.length - this.maxScenes);
    }
    // a player can make their story private (only from a DM, so it isn't decided in front of everyone) or shared again
    if (privacy === "private" && !c.private) {
      if (!where?.private) refused.push("privacy (make a story private from a private message)");
      else { c.private = true; c.chan = ""; changed.push("made it private"); }
    } else if (privacy === "shared" && c.private) { delete c.private; changed.push("shared it again (it can come up in the channel and on the stats site)"); }
    if (changed.includes("story")) c.rolledAt = c.sceneCount; // the summary covers everything so far
    const ch = this.rules.went(c, went);
    if (ch) changed.push(ch);
    if (!changed.length && !removed.length && !s) return { ok: false, message: `Nothing to save${refused.length ? ` (field names must be short words: ${refused.join(", ")})` : ""}.` };
    c.updated = this.now();
    this.save();
    const long = c.sceneCount > this.showScenes && (c.sceneCount % this.showScenes === 0 || !c.fields.story);
    return { ok: true, message: `Saved "${c.title}"${s ? `, scene ${c.sceneCount}` : ""}${changed.length ? `; updated ${changed.join(", ")}` : ""}${removed.length ? `; removed ${removed.join(", ")}` : ""}` +
      `${refused.length ? `; skipped ${refused.join(", ")} (short field names only, at most ${this.maxFields})` : ""}.` +
      (long ? ` Only the latest ${this.showScenes} scenes are shown when it's loaded, so keep the "story" field a short summary of everything so far.` : "") };
  }

  // The story's owner (whoever started it), or a bot owner: rename it, add or remove players, hand it
  // to someone else, reopen it after it ended. Any player can leave it themself.
  manage({ nick, title, by, owner = false, where, newTitle, addPlayers = [], removePlayers = [], newOwner, reopen = false }) {
    const { c, err } = this.#pick(nick || by, title, where);
    if (err) return { ok: false, message: err };
    const isOwner = owner || low(c.owner) === low(by);
    const asList = (v) => (Array.isArray(v) ? v : String(v ?? "").split(/[\s,]+/)).map(nickOk).filter(Boolean);
    const rm = asList(removePlayers), add = asList(addPlayers);
    const onlySelf = rm.length && rm.every((p) => low(p) === low(by)) && !clean(newTitle, 80) && !add.length && !newOwner && !reopen;
    if (!isOwner && !onlySelf) return { ok: false, message: `Only ${c.owner || c.players[0]}, who started "${c.title}" (or a bot owner), can change that. Players can leave it themselves.` };
    const done = [];
    // nothing changes unless it all can
    if (rm.length && ![...c.players, ...add, nickOk(newOwner)].some((p) => p && !rm.some((x) => low(x) === low(p))))
      return { ok: false, message: `${rm.join(" and ")} ${rm.length > 1 ? "are the only players" : "is the only player"}; end the story instead (or add someone first).` };
    const t = clean(newTitle, 80);
    if (t && t !== c.title) {
      if (this.everything().some((x) => x !== c && x.status === "active" && low(x.title) === low(t) && x.players.some((p) => this.#plays(c, p))))
        return { ok: false, message: `There's already a story called "${t}" going with these players.` };
      done.push(`renamed "${c.title}" to "${t}"`);
      c.title = t;
    }
    for (const p of add) if (!this.#plays(c, p)) { c.players.push(p); done.push(`added ${p}`); }
    for (const p of rm) {
      if (!this.#plays(c, p)) continue;
      if (c.players.length === 1 && nickOk(newOwner)) c.players.push(nickOk(newOwner));
      c.players = c.players.filter((x) => low(x) !== low(p));
      done.push(low(p) === low(by) ? `${p} left` : `removed ${p}`);
      if (low(c.owner) === low(p)) { c.owner = c.players[0]; done.push(`${c.owner} owns it now`); }
    }
    const no = nickOk(newOwner);
    if (no && low(no) !== low(c.owner)) {
      if (!this.#plays(c, no)) c.players.push(no);
      c.owner = no; done.push(`${no} owns it now`);
    }
    if (reopen && c.status !== "active") { c.status = "active"; delete c.outcome; done.push("reopened it"); }
    if (!done.length) return { ok: false, message: `Nothing changed in "${c.title}".` };
    c.updated = this.now();
    this.save();
    return { ok: true, message: `"${c.title}": ${done.join(", ")}.` };
  }

  end({ nick, title, outcome, by, owner = false, where }) {
    const { c, err } = this.#pick(nick || by, title, where);
    if (err) return { ok: false, message: err };
    if (!this.#canEdit(c, by, owner)) return { ok: false, message: `Only ${c.players.join(" or ")} (or an owner) can end "${c.title}".` };
    c.status = "ended";
    c.outcome = clean(outcome, 400) || "ended";
    c.updated = this.now();
    this.save();
    return { ok: true, message: `"${c.title}" has ended: ${c.outcome}. It's kept, so it can still be looked back on.` };
  }

  list({ nick, where } = {}) {
    const n = nickOk(nick);
    const cs = (n ? this.#mine(n, where) : this.#all(where)).sort((a, b) => b.updated - a.updated);
    if (!cs.length) return { ok: true, message: n ? `${n} has no stories saved.` : "No stories saved yet." };
    const now = this.now();
    return { ok: true, message: cs.slice(0, 10).map((c) => `"${c.title}" (${c.private ? "private; " : ""}${c.players.join(", ")}; ${c.status === "active" ? `${c.sceneCount} scenes, last played ${ago(now - c.updated)}` : `ended: ${c.outcome}`})`).join("; ") };
  }

  // the stories these people have going (for a short reminder to the bot)
  activeFor(nicks, where) {
    const now = this.now();
    const out = [];
    for (const n of nicks) for (const c of this.#mine(n, where)) if (c.status === "active" && !out.some((x) => x.id === c.id))
      out.push({ id: c.id, nick: n, title: c.title, scenes: c.sceneCount, last: ago(now - c.updated) });
    return out;
  }

  // forget: their own stories go; shared ones just lose them as a player
  forget(nick) {
    let n = 0;
    for (const c of this.everything()) {
      if (!this.#plays(c, nick)) continue;
      c.players = c.players.filter((p) => low(p) !== low(nick));
      if (!c.players.length) delete this.state.campaigns[c.id];
      else if (low(c.owner) === low(nick)) c.owner = c.players[0];
      n++;
    }
    if (n) this.save();
    return n ? "stories" : "";
  }
}
