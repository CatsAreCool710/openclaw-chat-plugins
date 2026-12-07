// Honcho side of chat-notes: what Honcho has learned about a person (for about_me), and removing what
// it learned when someone asks the bot to forget something.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const MAX_PAGES = 60; // 6000 memories; plenty, and a bound on how long a forget can take
const MAX_DELETE = 20; // each memory is usually stored twice (by the bot and by the person); more hits than this means the words were too vague: delete nothing, say so

export class Honcho {
  constructor(cfg = {}, { fetchImpl = globalThis.fetch } = {}) {
    this.cfg = cfg;
    this.fetch = fetchImpl;
  }

  get on() { return Boolean(this.cfg.honchoUrl); }

  url(p) {
    return `${this.cfg.honchoUrl.replace(/\/$/, "")}/v3/workspaces/${encodeURIComponent(this.cfg.honchoWorkspace || "openclaw")}${p}`;
  }

  async call(p, { method = "POST", body, timeout = 8000 } = {}) {
    return this.fetch(this.url(p), {
      method,
      headers: { "content-type": "application/json", ...(this.cfg.honchoApiKey ? { Authorization: `Bearer ${this.cfg.honchoApiKey}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeout),
    });
  }

  peerFor(senderId) {
    let peer = String(senderId).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 100);
    try {
      const file = this.cfg.honchoPeersFile || path.join(os.homedir(), ".honcho", "openclaw-peers.json");
      peer = JSON.parse(fs.readFileSync(file, "utf8")).peers?.[senderId] || peer;
    } catch { /* default id */ }
    return peer;
  }

  async facts(senderId) {
    if (!this.on) return [];
    const res = await this.call(`/peers/${encodeURIComponent(this.peerFor(senderId))}/representation`, { body: {} });
    if (!res.ok) return [];
    const rep = String((await res.json())?.representation ?? "");
    return rep.split("\n").filter((l) => /^\[/.test(l)).map((l) => l.replace(/^\[[^\]]*\]\s*/, "")).slice(-12);
  }

  // Remove Honcho's memories whose text contains `match`. Owners: any memory; anyone else: only
  // memories about themselves. Too many hits deletes nothing (the words were too vague).
  async forget({ match, senderId, isAdmin = false }) {
    const q = String(match ?? "").trim().toLowerCase();
    if (!this.on || q.length < 3) return { removed: 0, hits: 0 };
    const filters = isAdmin ? {} : { observed_id: this.peerFor(senderId) };
    const hits = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await this.call(`/conclusions/list?page=${page}&size=100`, { body: { filters } });
      if (!res.ok) throw new Error(`Honcho list failed (${res.status})`);
      const data = await res.json();
      for (const c of data?.items ?? []) if (String(c.content ?? "").toLowerCase().includes(q)) hits.push(c);
      if (!data?.pages || page >= data.pages) break;
    }
    if (hits.length > MAX_DELETE) return { removed: 0, hits: hits.length, tooMany: true };
    let removed = 0;
    for (const c of hits) {
      const res = await this.call(`/conclusions/${encodeURIComponent(c.id)}`, { method: "DELETE" });
      if (res.ok || res.status === 404) removed++;
    }
    return { removed, hits: hits.length, items: [...new Set(hits.map((c) => c.content))] };
  }
}
