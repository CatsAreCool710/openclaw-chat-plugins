import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Honcho } from "../packages/chat-notes/lib/honcho.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "notes-honcho-"));
const peersFile = path.join(dir, "peers.json");
fs.writeFileSync(peersFile, JSON.stringify({ peers: { "zed!z@host": "irc-zed", "amy!a@host": "irc-amy" } }));

// a fake Honcho: 150 memories over two pages, two of them about zed's cat
function fake() {
  const all = Array.from({ length: 150 }, (_, i) => ({ id: `c${i}`, content: `irc-amy likes thing ${i}`, observed_id: "irc-amy" }));
  all[3] = { id: "z1", content: "irc-zed has a cat named Bob", observed_id: "irc-zed" };
  all[120] = { id: "z2", content: "irc-zed has a cat named Bob", observed_id: "irc-zed" };
  all[7] = { id: "a1", content: "irc-amy says zed has a cat named Bob", observed_id: "irc-amy" };
  const calls = [];
  const fetchImpl = async (url, opt) => {
    calls.push({ url, opt });
    const u = new URL(url);
    if (opt.method === "DELETE") {
      const id = decodeURIComponent(u.pathname.split("/").pop());
      const i = all.findIndex((c) => c.id === id);
      if (i >= 0) all.splice(i, 1);
      return { ok: i >= 0, status: i >= 0 ? 204 : 404 };
    }
    const f = JSON.parse(opt.body).filters ?? {};
    const rows = all.filter((c) => !f.observed_id || c.observed_id === f.observed_id);
    const page = Number(u.searchParams.get("page")), size = Number(u.searchParams.get("size"));
    return { ok: true, status: 200, json: async () => ({ items: rows.slice((page - 1) * size, page * size), pages: Math.ceil(rows.length / size) }) };
  };
  return { all, calls, fetchImpl };
}
const cfg = { honchoUrl: "http://h:8000/", honchoWorkspace: "ws", honchoPeersFile: peersFile };

console.log("forget in Honcho");
let f = fake();
let h = new Honcho(cfg, { fetchImpl: f.fetchImpl });
let r = await h.forget({ match: "Cat named BOB", senderId: "zed!z@host" });
ok(r.removed === 2 && r.items.length === 1, "removes both copies of zed's memory, reports it once");
ok(f.all.some((c) => c.id === "a1"), "someone else's memory that mentions it stays (not theirs to remove)");
ok(f.calls.every((c) => c.url.startsWith("http://h:8000/v3/workspaces/ws/")), "right workspace URL");

f = fake(); h = new Honcho(cfg, { fetchImpl: f.fetchImpl });
r = await h.forget({ match: "cat named bob", senderId: "Sam!x@y", isAdmin: true });
ok(r.removed === 3 && !f.all.some((c) => /cat/.test(c.content)), "owner: removes it wherever it is, across pages");

f = fake(); h = new Honcho(cfg, { fetchImpl: f.fetchImpl });
r = await h.forget({ match: "likes thing", senderId: "o!o@o", isAdmin: true });
ok(r.tooMany && r.removed === 0 && f.all.length === 150 && !f.calls.some((c) => c.opt.method === "DELETE"), "too vague: nothing deleted");
r = await h.forget({ match: "ab", senderId: "o!o@o", isAdmin: true });
ok(r.removed === 0 && f.calls.length === 2, "under 3 characters: Honcho isn't even asked");
r = await new Honcho({}, { fetchImpl: f.fetchImpl }).forget({ match: "cat named bob", senderId: "zed!z@host" });
ok(r.removed === 0, "no Honcho configured: nothing");

fs.rmSync(dir, { recursive: true });
console.log(fails ? `\n${fails} FAILED` : "\nall notes-honcho tests passed");
process.exit(fails ? 1 : 0);
