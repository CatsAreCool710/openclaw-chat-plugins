// Optional rules for story games, chosen by the player for each story (the "rules dial"):
//   story   - pure story, no dice (the default)
//   light   - a 2d6 check only when the outcome is truly uncertain and failing would be interesting
//   crunchy - checks for anything risky, and the tracked numbers kept current
// The mechanics serve the story, never steer it: a failed check changes the situation instead of
// blocking it, the player has luck points to reroll or simply say "this works", they choose what gets
// counted, an ending they set is only ever offered (never forced), and the oracle answers questions
// about the world, never about what their character does.

// lowercased, and safe as an object key: a nick of __proto__ or constructor (both legal on IRC)
// would otherwise reach the shared prototype and corrupt every record
const low = (s) => { const k = String(s ?? "").toLowerCase(); return k === "__proto__" || k === "constructor" ? `${k}\u2063` : k; };
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
export const MODES = { story: "pure story", light: "light", crunchy: "crunchy" };
const MODE_ALIAS = { pure: "story", none: "story", off: "story", nodice: "story", "no-dice": "story", narrative: "story",
  lite: "light", some: "light", dice: "light", full: "crunchy", crunch: "crunchy", heavy: "crunchy", rules: "crunchy" };

// the oracle's odds of a yes, before chaos
const LIKELY = { certain: 90, likely: 70, even: 50, unlikely: 30, "very unlikely": 15 };
const FOCUS = ["something happens far away that will matter here", "someone else makes a move", "a new person turns up",
  "a loose thread moves forward", "a loose thread slips further away", "a loose thread is suddenly resolved",
  "something goes wrong for the player's character", "something goes right for the player's character",
  "something odd and hard to read happens", "something goes wrong for someone else", "something goes right for someone else"];
const ACTIONS = ["betray", "protect", "reveal", "hide", "chase", "bargain", "abandon", "summon", "break", "heal", "steal", "warn",
  "trap", "celebrate", "mourn", "threaten", "rescue", "delay", "expose", "unite", "follow", "bribe", "burn", "return"];
const SUBJECTS = ["an old debt", "a rival", "the weather", "a stranger", "money", "a secret", "the law", "a rumour", "a lost thing",
  "family", "a beast", "a ruin", "faith", "a message", "power", "fire", "a door", "a map", "food", "a promise", "a crowd", "a weapon"];

export class StoryRules {
  constructor({ rand = Math.random, now = () => Date.now(), sessionGapMs = 3 * 3_600_000, maxCounters = 12 } = {}) {
    Object.assign(this, { rand, now, sessionGapMs, maxCounters });
  }
  #d(n) { return 1 + Math.floor(this.rand() * n); }
  // a story's rules (filled in for stories saved before there were rules); a new session refills luck
  of(c) {
    c.rules ??= { mode: "story", luckMax: 3, luck: 3, chaos: 5, sure: false };
    c.counters ??= {};
    // (once per gap in the story itself: just chatting, which reads the rules too, doesn't put it off)
    if (this.now() - (c.updated ?? 0) > this.sessionGapMs && c.rules.refilledFor !== (c.updated ?? 0)) { c.rules.luck = c.rules.luckMax; c.rules.refilledFor = c.updated ?? 0; }
    return c.rules;
  }
  mode(c) { return (c.rules?.mode) ?? "story"; }

  set(c, { mode, luck } = {}) {
    const r = this.of(c);
    const changed = [];
    if (mode) {
      const m = MODE_ALIAS[low(mode).replace(/\s+/g, "")] ?? low(mode).trim();
      if (!MODES[m]) return { ok: false, message: `The rules can be story (no dice), light or crunchy, not "${clean(mode, 20)}".` };
      r.mode = m;
      changed.push(`rules: ${MODES[m]}`);
    }
    if (luck != null && luck !== "") {
      const n = Math.max(0, Math.min(10, Math.round(Number(luck))));
      if (!Number.isFinite(n)) return { ok: false, message: "Luck is a number of points per session, 0 to 10." };
      r.luckMax = n;
      r.luck = Math.min(r.luck, n);
      changed.push(`luck: ${n} per session`);
    }
    return { ok: true, changed: changed.length > 0, message: changed.length ? `"${c.title}" now has ${changed.join(", ")}.` : this.describe(c) };
  }
  describe(c) {
    const r = this.of(c);
    const counters = this.countersText(c);
    return `"${c.title}": ${MODES[r.mode]}${r.mode === "story" ? " (no dice)" : `, ${r.luck} of ${r.luckMax} luck left this session`}` +
      `${counters ? `; tracked: ${counters}` : ""}.`;
  }

  // A 2d6 check: 10 or more is a clean success, 7 to 9 a success with a cost, 6 or less a miss (the
  // situation changes; nothing becomes a dead end). edge: -2 bad odds, 0 average, +1 trained, +2 expert, +3 master.
  check(c, { what, edge = 0 } = {}) {
    const r = this.of(c);
    if (r.mode === "story") return { ok: false, message: `"${c.title}" is pure story: no dice. Decide it as the narrator, leaning toward what makes the player's idea interesting.` };
    const e = Math.max(-3, Math.min(4, Math.round(Number(edge) || 0)));
    const thing = clean(what, 120) || "that";
    if (r.sure) {
      r.sure = false;
      c.lastCheck = { at: this.now(), what: thing, edge: e, dice: [], total: null, result: "success", lucky: true };
      return { ok: true, result: "success", message: `No roll needed: a luck point was spent, so ${thing} just works. A clean success; narrate it.` };
    }
    return this.#roll(c, thing, e, "");
  }
  #roll(c, thing, e, lead) {
    const dice = [this.#d(6), this.#d(6)];
    const total = dice[0] + dice[1] + e;
    const result = total >= 10 ? "success" : total >= 7 ? "success at a cost" : "miss";
    c.lastCheck = { at: this.now(), what: thing, edge: e, dice, total, result };
    const how = { success: "a clean success: it goes the way they hoped.",
      "success at a cost": "a success at a cost: it works, but with a complication, a price or a hard choice; offer the choice when you can.",
      miss: "a miss: it doesn't go their way, and the situation changes (new danger, a loss, a twist). Never a dead end, and never decide how their character feels about it." }[result];
    return { ok: true, result, total, message: `${lead}Check for ${thing}: ${dice[0]} + ${dice[1]}${e ? ` ${e > 0 ? "+" : "-"} ${Math.abs(e)}` : ""} = ${total}, ${how} ` +
      `Mention the roll briefly in your reply (like "(${total}, ${result})") so it's fair.${this.luckNote(c, result)}` };
  }
  luckNote(c, result) {
    const r = c.rules;
    return result !== "success" && r.luck > 0 ? ` They have ${r.luck} luck left (${r.luck === 1 ? "a reroll" : "rerolls"}, or "it just works").` : "";
  }

  // The player's luck: reroll the last check, or say it just works (the last check, or the next one).
  luck(c, { how = "reroll" } = {}) {
    const r = this.of(c);
    if (r.mode === "story") return { ok: false, message: `"${c.title}" is pure story: no dice, so no luck needed. It goes the way the story needs.` };
    if (r.luck <= 0) return { ok: false, message: `No luck left this session in "${c.title}". It comes back next session.` };
    const last = c.lastCheck && this.now() - c.lastCheck.at < 30 * 60_000 && !c.lastCheck.lucky ? c.lastCheck : null;
    r.luck--;
    if (how === "reroll") {
      if (!last) { r.luck++; return { ok: false, message: "There's no recent roll to reroll." }; }
      return this.#roll(c, last.what, last.edge, `A luck point spent (${r.luck} left) to reroll. `);
    }
    if (last && last.result !== "success") {
      c.lastCheck = { ...last, result: "success", lucky: true };
      return { ok: true, message: `A luck point spent (${r.luck} left): ${last.what} just works after all. Retell that moment as a clean success.` };
    }
    r.sure = true;
    return { ok: true, message: `A luck point spent (${r.luck} left): the next thing they try just works.` };
  }

  // ---- tracked numbers: only what the player wants counted ----
  countersText(c) {
    return Object.values(c.counters ?? {}).map((k) => `${k.name} ${k.value}${k.end ? ` (an ending at ${k.end.op === "<=" ? "" : "≥ "}${k.end.at}${k.end.op === "<=" ? " or less" : ""}: ${k.end.label})` : ""}`).join(", ");
  }
  // set: a value; change: +n / -n; end: "<= 0" or ">= 10000" with a label; remove: true
  track(c, { name, set, change, min, max, end, endLabel, remove } = {}) {
    this.of(c);
    const n = clean(name, 30);
    if (!n) return { ok: false, message: this.countersText(c) ? `Tracked in "${c.title}": ${this.countersText(c)}.` : `Nothing is tracked in "${c.title}".` };
    const id = low(n);
    if (remove) {
      if (!c.counters[id]) return { ok: false, message: `${n} isn't tracked.` };
      delete c.counters[id];
      return { ok: true, message: `${n} isn't tracked any more.` };
    }
    let k = c.counters[id];
    if (!k) {
      if (Object.keys(c.counters).length >= this.maxCounters) return { ok: false, message: `"${c.title}" already tracks ${this.maxCounters} things: stop tracking one first.` };
      k = c.counters[id] = { name: n, value: 0 };
    }
    const before = k.value;
    if (min != null && min !== "" && Number.isFinite(Number(min))) k.min = Number(min);
    if (max != null && max !== "" && Number.isFinite(Number(max))) k.max = Number(max);
    const em = /^\s*(<=|>=|<|>|=)?\s*(-?\d+(?:\.\d+)?)\s*$/.exec(String(end ?? ""));
    if (em) k.end = { op: em[1]?.startsWith(">") ? ">=" : "<=", at: Number(em[2]), label: clean(endLabel, 80) || (em[1]?.startsWith(">") ? "a win" : "the end") };
    else if (end === "" || end === "none" || end === false) delete k.end;
    if (set != null && set !== "" && Number.isFinite(Number(set))) k.value = Number(set);
    if (change != null && change !== "" && Number.isFinite(Number(change))) k.value += Number(change);
    if (k.min != null) k.value = Math.max(k.min, k.value);
    if (k.max != null) k.value = Math.min(k.max, k.value);
    let msg = `${k.name}: ${k.value}${before !== k.value && before !== 0 ? ` (was ${before})` : ""}.`;
    // reaching an ending the player set: offer it, never take it
    const hit = k.end && (k.end.op === "<=" ? k.value <= k.end.at : k.value >= k.end.at);
    const was = k.end && (k.end.op === "<=" ? before <= k.end.at : before >= k.end.at);
    if (hit && !was) msg += ` That reaches an ending they set: ${k.end.label}. Ask them whether the story ends here or keeps going (a narrow escape, a twist), and don't end it yourself.`;
    return { ok: true, ending: Boolean(hit && !was), message: msg };
  }

  // ---- the oracle: yes or no questions about the world, with chaos ----
  oracle(c, { question, likelihood = "even" } = {}) {
    const r = this.of(c);
    if (r.mode === "story") return { ok: false, message: `"${c.title}" is pure story: no oracle. Decide it as the narrator.` };
    const q = clean(question, 160);
    if (!q) return { ok: false, message: "Ask the oracle a yes or no question about the world." };
    const l = Object.keys(LIKELY).find((k) => low(likelihood).replace(/_/g, " ").trim() === k) ?? "even";
    const p = Math.max(5, Math.min(95, LIKELY[l] + (r.chaos - 5) * 5)); // more chaos, more things happen
    const roll = this.#d(100);
    const answer = roll <= Math.ceil(p / 5) ? "Yes, and more so than expected" : roll <= p ? "Yes" : roll > 100 - Math.ceil((100 - p) / 5) ? "No, and decidedly so" : "No";
    let msg = `Oracle (${l}, chaos ${r.chaos}): "${q}" ${answer}.`;
    // doubles at or under the chaos level: something else happens too
    const tens = Math.floor((roll % 100) / 10), ones = roll % 10;
    if (roll < 100 && tens === ones && tens > 0 && tens <= r.chaos) {
      const focus = FOCUS[this.#d(FOCUS.length) - 1], act = ACTIONS[this.#d(ACTIONS.length) - 1], subj = SUBJECTS[this.#d(SUBJECTS.length) - 1];
      msg += ` And a random event: ${focus} (${act} / ${subj}). Work it in your own way; it happens to the world, never makes their character's choices.`;
    }
    return { ok: true, message: msg + " This is about the world; their character's choices stay theirs." };
  }
  // after a scene: as expected, chaos settles; not as expected, it rises
  went(c, how) {
    const r = this.of(c);
    const h = low(how);
    if (!h) return "";
    const up = /not|unexpect|wrong|surpris|chaos|worse/.test(h);
    const was = r.chaos;
    r.chaos = Math.max(1, Math.min(9, r.chaos + (up ? 1 : -1)));
    return r.chaos === was ? "" : `chaos ${r.chaos}`;
  }

  // a line for the bot's context while the player is talking
  contextLine(c) {
    const r = this.of(c);
    const t = this.countersText(c);
    const rules = r.mode === "story" ? "Rules: pure story, no dice; decide outcomes as the narrator, leaning toward what makes the player's idea interesting."
      : r.mode === "light" ? `Rules: light. Roll story_check only when the outcome is truly uncertain and failing would be interesting; never for routine things their character is good at. Questions about the world you're unsure of can go to story_oracle (chaos ${r.chaos}). ${r.luck} luck left.`
        : `Rules: crunchy. Roll story_check for anything risky, keep the tracked numbers current with story_track, and use story_oracle for uncertain questions about the world (chaos ${r.chaos}). ${r.luck} luck left.`;
    return `${rules}${t ? ` Tracked: ${t}.` : ""}`;
  }
}
