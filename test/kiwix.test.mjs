// docs_lookup: catalog mapping, source names, English-only Arch results, title fallback, reading in parts.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Kiwix, htmlToText, docsHint, makeCatalog } from "../packages/chat-utils/lib/kiwix.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };

const entry = (name, title, id) => `<entry><title>${title}</title><name>${name}</name><link type="text/html" href="/content/${id}" /><author><name>X</name></author></entry>`;
const catalog = `<feed>${entry("archlinux_en_all", "ArchWiki", "archlinux_en_all_maxi_2026-10")}${entry("homelab_en_docs", "Homelab docs", "homelab_en_docs")}${entry("devdocs_en_bash", "Bash Docs", "devdocs_en_bash_2026-10")}${entry("devdocs_en_python", "Python Docs", "devdocs_en_python_2026-10")}${entry("devdocs_en_man", "Linux man pages", "devdocs_en_man_2026-10")}${entry("manpages_en_arch", "Arch man pages", "manpages_en_arch")}</feed>`;
const item = (t, l, b, d = "") => `<item><title>${t}</title><link>${l}</link><description>${d}</description><book><title>${b}</title></book></item>`;
let calls = [];
const page = "<html><head><title>x</title><script>bad()</script></head><body><h1>PipeWire</h1><p>PipeWire is a &amp; media server.</p><ul><li>one</li><li>two</li></ul><pre>pactl info</pre>" + "<p>word </p>".repeat(3000) + "</body></html>";
const fetchImpl = async (url) => {
  calls.push(url);
  const u = new URL(url);
  const res = (status, text) => ({ ok: status === 200, status, text: async () => text });
  if (u.pathname === "/catalog/v2/entries") return res(200, catalog);
  if (u.pathname === "/search") {
    const books = u.searchParams.getAll("books.name");
    if (u.searchParams.get("pattern") === "pipewire" && books.includes("archlinux_en_all_maxi_2026-10")) return res(200, `<rss>${item("PipeWire (Русский)", "/content/archlinux_en_all_maxi_2026-10/PipeWire_(Русский)", "ArchWiki")}${item("PipeWire (Deutsch)", "/content/archlinux_en_all_maxi_2026-10/PipeWire_(Deutsch)", "ArchWiki")}${item("PipeWire", "/content/archlinux_en_all_maxi_2026-10/PipeWire", "ArchWiki", "PipeWire is a <b>new</b> server")}</rss>`);
    if (books.length === 1 && books[0] === "devdocs_en_bash_2026-10") return res(200, "<rss></rss>");
    return res(200, "<rss></rss>");
  }
  if (u.pathname === "/suggest") return res(200, JSON.stringify(u.searchParams.get("term") === "expansion" && u.searchParams.get("content") === "devdocs_en_bash_2026-10"
    ? [{ label: "Shell Parameter <b>Expansion</b>", path: "shell-parameter-expansion" }] : []));
  if (u.pathname === "/content/archlinux_en_all_maxi_2026-10/PipeWire") return res(200, page);
  return res(404, "not found");
};
// a catalog for your own books: short names, projects that mean "search these docs", and hints
const CAT = makeCatalog({ aliases: { homelab: "homelab_en_docs", "home lab": "homelab_en_docs", nvda: "nvda_en_docs", i38: "stormux_en_docs",
  "screen readers": ["nvda_en_docs", "orca_en_help"] }, named: ["homelab"], hints: { i38: "stormux", fenrir: "fenrir", irssi: "irssi" }, show: { i38: "I38" } });
const K = new Kiwix({ baseUrl: "http://127.0.0.1:8890/", fetchImpl, catalog: CAT });

console.log("sources");
ok((await K.pick("arch")).map((b) => b.id).join() === "archlinux_en_all_maxi_2026-10", "arch maps to the dated Arch Wiki file");
ok((await K.pick("Home lab docs"))[0]?.name === "homelab_en_docs", "a catalog alias, with 'docs'");
ok((await K.pick("python"))[0]?.id === "devdocs_en_python_2026-10" && (await K.pick("sh"))[0]?.name === "devdocs_en_bash", "DevDocs by plain name and alias");
ok((await K.pick("devdocs")).length === 3 && (await K.pick("")).length === 6, "devdocs and everything");
ok((await K.pick("NVDA")).length === 0 && (await K.pick("screen readers")).length === 0, "project sources map to their books (none in this fake catalog)");
ok((await K.pick("man")).map((b) => b.name).sort().join() === "devdocs_en_man,manpages_en_arch" && (await K.pick("arch man pages"))[0]?.name === "manpages_en_arch", "man means both man page sets; arch man only Arch's");
ok(calls.filter((c) => c.includes("/catalog/")).length === 1, "catalog cached");
let r = await K.search("pipewire", "knitting");
ok(r.ok && r.message.startsWith('(No source called "knitting", so I searched everything.)') && r.message.includes("1. PipeWire"), "unknown source: searches everything instead of failing");
r = await K.search("zzz", "knitting");
ok(r.message.includes("Nothing in the offline docs") && r.message.includes("DevDocs for bash, man, python"), "nothing anywhere: lists what exists");

console.log("search");
r = await K.search("pipewire", "arch");
ok(r.ok && r.message.includes("1. PipeWire [ArchWiki] read: /content/archlinux_en_all_maxi_2026-10/PipeWire - PipeWire is a new server"), "English Arch result with snippet and path");
ok(!r.message.includes("Русский") && !r.message.includes("Deutsch"), "translations filtered out");
ok(calls.some((c) => c.includes("books.name=archlinux_en_all_maxi_2026-10") && c.includes("format=xml")), "searches the dated book");
r = await K.search("expansion", "bash");
ok(r.message.includes("Shell Parameter Expansion [Bash Docs] read: /content/devdocs_en_bash_2026-10/shell-parameter-expansion"), "falls back to title suggestions when full text has nothing");
ok(!(await K.search("  ", "arch")).ok, "empty query");

console.log("fewer round trips");
r = await K.search("pipewire", "arch");
ok(r.message.includes("Start of result 1 (PipeWire):\n# PipeWire") &&r.message.includes('read it with docs_lookup read "/content/archlinux_en_all_maxi_2026-10/PipeWire" offset'), "the best hit's opening comes with the results");
calls = [];
r = await K.search("how do I set up pipewire bluetooth headset in arch", "arch");
const tried = calls.filter((c) => c.includes("/search?")).map((c) => new URL(c).searchParams.get("pattern"));
ok(r.ok && r.message.includes('these are results for "pipewire"') && r.message.includes("1. PipeWire"), `long question narrowed down until something matches: ${tried.join(" / ")}`);
const asked = "how do I set up pipewire bluetooth headset in arch";
ok(!tried.some((t) => t !== asked && /\b(how|do|arch)\b/i.test(t)), "question words and the source's own name dropped (the question as typed is tried once too)");
calls = [];
r = await K.search("pipewire", "bash");
ok(r.message.includes("across all the docs") && r.message.includes("1. PipeWire"), "nothing in the chosen source: tries all the docs");

console.log("by meaning");
// homelab has a 4-dim index of three pages; the fake embedder points the question at "Bans"
const vfiles = {
  "/v/homelab_en_docs.json": JSON.stringify({ dims: 4, model: "m", pages: [["hello.html", "Hello"], ["bans.html", "Bans"], ["Q?.html", "Odd name"], ["t14.html", "ThinkPad T14", 1]] }),
  "/v/homelab_en_docs.i8": Buffer.from(Int8Array.from([127, 0, 0, 0, 0, 127, 0, 0, 0, 0, 127, 0, 0, 120, 0, 40]).buffer),
};
let embedAsk = null, qvec = [0, 1, 0.1, 0];
const vfetch = async (url, opts) => {
  if (url.endsWith("/api/embed")) { embedAsk = JSON.parse(opts.body); return { ok: true, json: async () => ({ embeddings: [qvec] }) }; }
  return fetchImpl(url, opts);
};
const V = new Kiwix({ catalog: CAT, fetchImpl: vfetch, vectorsDir: "/v", readFile: async (f) => { const k = f.replaceAll("\\", "/"); if (!(k in vfiles)) throw new Error("ENOENT"); return vfiles[k]; },
  stat: async (f) => { if (!(f.replaceAll("\\", "/") in vfiles)) throw new Error("ENOENT"); return { mtimeMs: 1 }; } });
const sem = await V.semantic("how do I ban someone", await V.pick("homelab"));
ok(sem[0]?.title === "Bans" && sem[0].path === "/content/homelab_en_docs/bans.html" && sem[0].score > 0.9, "closest page by meaning comes first");
ok(embedAsk?.model === "m" && embedAsk.input[0].includes("Query: how do I ban someone"), "query embedded with the index's model and the query instruction");
r = await V.search("how do I ban someone", "homelab");
ok(r.ok && r.message.includes("(by meaning and keywords)") && r.message.includes("1. Bans [Homelab docs]"), "search uses meaning when it's a good match");
qvec = [0, 0, 0, 1];
r = await V.search("pipewire", "arch");
ok(r.message.includes("1. PipeWire") && !r.message.includes("by meaning"), "no index for that book: plain keyword search as before");
r = await V.search("zzz", "homelab");
ok(!r.message.includes("by meaning"), "weak meaning match: falls back to keywords");
qvec = [0, 0, 1, 0];
ok((await V.semantic("x", await V.pick("homelab")))[0]?.path === "/content/homelab_en_docs/Q%3F.html", "odd characters in page names are escaped");
qvec = [0, 0.95, 0, 0.3];
ok((await V.semantic("ban someone", await V.pick("homelab")))[0]?.title === "Bans", "device pages rank lower when the question doesn't name them");
ok((await V.semantic("ban someone on my thinkpad", await V.pick("homelab")))[0]?.title === "ThinkPad T14", "but not when it does");
const down = new Kiwix({ catalog: CAT, fetchImpl: async (u, o) => (u.endsWith("/api/embed") ? (() => { throw new TypeError("fetch failed"); })() : fetchImpl(u, o)), vectorsDir: "/v", readFile: V.readFile, stat: V.stat });
ok((await down.semantic("x", await down.pick("homelab"))).length === 0, "embedding model down: no meaning results, no error");

console.log("reading");
r = await K.read("/content/archlinux_en_all_maxi_2026-10/PipeWire");
ok(r.ok && r.message.startsWith("# PipeWire\nPipeWire is a & media server.") && r.message.includes("- one\n- two") && r.message.includes("pactl info"), "readable text, headings and lists kept");
ok(!r.message.includes("bad()"), "scripts dropped");
const m = r.message.match(/read again with offset (\d+)/);
ok(m && r.message.length < 8200, "long pages come in parts");
const r2 = await K.read("/content/archlinux_en_all_maxi_2026-10/PipeWire", { offset: Number(m[1]) });
ok(r2.ok && r2.message.startsWith("word") || r2.message.includes("word"), "next part continues");
ok(!(await K.read("/catalog/v2/entries")).ok && !(await K.read("/content/x/../../etc")).ok && !(await K.read("http://evil/content/x/y")).ok, "only /content/ pages from this server");
ok((await K.read("/content/archlinux_en_all_maxi_2026-10/Nope")).message.includes("isn't in the offline docs"), "missing page");
ok(htmlToText("<table><tr><td>a</td><td>b</td></tr></table>").includes("| a | b"), "tables readable");

console.log("hints");
ok(docsHint("Tell me about I38", CAT).includes('docs_lookup (source "stormux")') && docsHint("tell me about i38", CAT).includes("person"), "I38 named: docs hint, not a person");
ok(docsHint("fenrir and irssi?", CAT).includes('"fenrir" or "irssi"'), "two projects: both sources");
ok(docsHint("hi there, nvdaremote and orcas", CAT) === "", "no hint for unrelated words or near misses");
ok(docsHint("Tell me about I38") === "", "the built-in catalog has no project hints");

console.log("catalog");
const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kiwix-")), "cat.json");
fs.writeFileSync(f, JSON.stringify({ aliases: { notes: "mynotes_en_docs" }, toolDescription: "My docs." }));
const C = makeCatalog(f);
ok(C.aliases.notes === "mynotes_en_docs" && C.aliases.arch === "archlinux_en_all" && C.toolDescription === "My docs.", "a catalog file adds to the built-in one");
ok(makeCatalog({ replace: true, aliases: { a: "b" } }).aliases.arch === undefined, "replace: true starts from nothing");
let bad = ""; try { makeCatalog(f + ".missing"); } catch (e) { bad = e.message; }
ok(bad.startsWith("docs catalog"), "a missing catalog file is a clear error");

console.log("server down");
const D = new Kiwix({ fetchImpl: async () => { throw new TypeError("fetch failed"); } });
let err = ""; try { await D.search("x"); } catch (e) { err = e.message; }
ok(err.includes("isn't reachable"), "says the docs server is down");

// big books (Wikipedia, Stack Exchange) are searched only when asked for by name
{
  const cat2 = `<feed>${entry("archlinux_en_all", "ArchWiki", "archlinux_en_all_maxi_2026-10")}${entry("wikipedia_en_all", "Wikipedia", "wikipedia_en_all_nopic_2026-06")}` +
    `${entry("unix.stackexchange.com_en_all", "Unix & Linux", "unix.stackexchange.com_en_all_2026-10")}${entry("superuser.com_en_all", "Super User", "superuser.com_en_all_2026-10")}` +
    `${entry("askubuntu.com_en_all", "Ask Ubuntu", "askubuntu.com_en_all_2026-10")}</feed>`;
  const B = new Kiwix({ fetchImpl: async (url) => ({ ok: true, status: 200, text: async () => (new URL(url).pathname === "/catalog/v2/entries" ? cat2 : "<rss></rss>") }) });
  ok((await B.pick("")).map((b) => b.name).join() === "archlinux_en_all", "everything leaves out Wikipedia and Stack Exchange");
  ok((await B.pick("stack exchange")).length === 3 && (await B.pick("superuser"))[0]?.name === "superuser.com_en_all" && (await B.pick("ask ubuntu"))[0]?.name === "askubuntu.com_en_all", "Stack Exchange by name");
  ok((await B.pick("wikipedia"))[0]?.name === "wikipedia_en_all", "Wikipedia by name");
}

console.log(fails ? `${fails} FAILED` : "all kiwix tests passed");
process.exit(fails ? 1 : 0);
