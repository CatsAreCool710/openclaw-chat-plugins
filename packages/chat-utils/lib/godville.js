// Godville (godvillegame.com): a god's hero from the game's public API, plus each person's saved
// god name, so "how's my hero doing?" works. Public data only (no API keys): name, level, motto,
// pet, temple bricks, ark, arena record, clan. No current health, quest or diary.
import fs from "node:fs";
import path from "node:path";

const low = (s) => String(s ?? "").toLowerCase();
const API = "https://godvillegame.com/gods/api/";

export function describeHero(d) {
  const he = d.gender === "female" ? "she" : "he";
  const parts = [`${d.godname}'s hero is ${d.name}, level ${d.level}${d.alignment ? `, ${d.alignment}` : ""}, with ${d.max_health} max health`];
  if (d.motto) parts.push(`Motto: "${d.motto}"`);
  const pet = d.pet && String(d.pet.pet_name ?? "").trim();
  if (pet) parts.push(`Pet: ${pet}, a ${String(d.pet.pet_class ?? "").toLowerCase() || "creature"}${d.pet.pet_level ? ` (level ${d.pet.pet_level})` : ""}`);
  const bricks = Number(d.bricks_cnt ?? 0);
  parts.push(bricks >= 1000 ? `Temple: built${d.temple_completed_at ? ` ${String(d.temple_completed_at).slice(0, 10)}` : ""}` : `Temple: ${bricks} of 1000 bricks`);
  if (d.ark_completed_at) parts.push(`Ark: finished ${String(d.ark_completed_at).slice(0, 10)}`);
  else if (d.wood_cnt) parts.push(`Ark: ${d.wood_cnt} of 1000 wood`);
  if (d.savings) parts.push(`Savings: ${d.savings} gold`);
  if (d.arena_won || d.arena_lost) parts.push(`Arena: ${d.arena_won || 0} won, ${d.arena_lost || 0} lost`);
  if (d.clan) parts.push(`Clan: ${d.clan}${d.clan_position ? ` (${d.clan_position})` : ""}`);
  return `${parts.join(". ")}. (Public profile only: Godville doesn't share ${he === "she" ? "her" : "his"} current health, quest or diary.)`;
}

export class Godville {
  // Godville allows 30 API requests per 10 minutes and updates a profile once a minute: cache for a
  // minute, and stay under the limit (25 by default) with room to spare.
  constructor({ file, fetchImpl = globalThis.fetch, now = () => Date.now(), cacheMs = 60_000, maxRequests = 25, windowMs = 10 * 60_000 } = {}) {
    Object.assign(this, { file, fetch: fetchImpl, now, cacheMs, maxRequests, windowMs });
    this.requests = [];
    try { this.gods = JSON.parse(fs.readFileSync(file, "utf8")); } catch { this.gods = {}; }
    this.cache = new Map();
  }
  #save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.gods, null, 1), { mode: 0o600 });
    fs.renameSync(`${this.file}.tmp`, this.file);
  }
  godOf(nick) { return this.gods[low(nick)]?.god ?? ""; }
  setGod(nick, god) {
    const g = String(god ?? "").trim().slice(0, 60);
    if (!g) return { ok: false, message: "Which god name?" };
    this.gods[low(nick)] = { nick, god: g };
    this.#save();
    return { ok: true, message: `Saved: ${nick}'s god is ${g}.` };
  }
  forgetNick(nick) {
    if (!this.gods[low(nick)]) return "";
    delete this.gods[low(nick)];
    this.#save();
    return "Godville god name";
  }
  async lookup(god) {
    const g = String(god ?? "").trim();
    if (!g) return { ok: false, message: "Which god? Give a Godville god name (or save yours first)." };
    const hit = this.cache.get(low(g));
    if (hit && this.now() - hit.at < this.cacheMs) return hit.r;
    this.requests = this.requests.filter((t) => this.now() - t < this.windowMs);
    if (this.requests.length >= this.maxRequests) {
      const mins = Math.max(1, Math.ceil((this.requests[0] + this.windowMs - this.now()) / 60_000));
      if (hit) return { ...hit.r, message: `${hit.r.message} (From ${Math.round((this.now() - hit.at) / 60_000)} minutes ago: Godville's lookup limit is used up for now.)` };
      return { ok: false, message: `Godville only allows a few lookups every 10 minutes and they're used up; try again in about ${mins} minute${mins === 1 ? "" : "s"}.` };
    }
    this.requests.push(this.now());
    let r;
    try {
      const res = await this.fetch(API + encodeURIComponent(g), { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
      if (res.status === 404) r = { ok: false, message: `Godville has no god called ${g}. Check the exact god name on the hero's page.` };
      else if (!res.ok) r = { ok: false, message: `Godville didn't answer properly (HTTP ${res.status}). Try again in a bit.` };
      else {
        const d = await res.json();
        r = d?.name ? { ok: true, message: describeHero(d), data: d } : { ok: false, message: `Godville has no god called ${g}.` };
      }
    } catch (e) {
      return { ok: false, message: `Couldn't reach Godville (${e?.name === "TimeoutError" ? "it took too long" : e?.message ?? e}).` };
    }
    this.cache.set(low(g), { at: this.now(), r });
    return r;
  }
}
