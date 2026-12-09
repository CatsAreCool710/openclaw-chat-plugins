// Offline docs through a local kiwix-serve: search and read whatever books it serves (the Arch
// Wiki, DevDocs, your own ZIMs...). Only talks to the configured local server, and only reads
// /content/ pages from it. Searches by meaning too, when kiwix-sync-style vector indexes
// (vectors/<file>.json + .i8) are there and a local Ollama embedding model answers.
//
// What the bot knows about your books (short names, which projects they cover, how to describe
// them) comes from a catalog: see makeCatalog() and the docs.catalogFile setting.
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const ARCH_FOREIGN = /\((?:[^)]*[^\x00-\x7f][^)]*|Deutsch|Italiano|Polski|Magyar|Nederlands|Svenska|Suomi|Dansk|Hrvatski|Bahasa Indonesia|Esperanto|Romana|Slovensky)\)\s*$/;

// The built-in catalog covers the common public ZIMs; your own books go in a catalog file.
export const DEFAULT_CATALOG = {
  // Qwen3-style embedding models want the task spelled out for queries (pages are embedded as they are)
  instruct: "Instruct: Given a question about software or computers, find the documentation pages that answer it\nQuery: ",
  // short names people use -> kiwix book name(s); DevDocs names (python, bash...) work without one
  aliases: {
    arch: "archlinux_en_all", archwiki: "archlinux_en_all", "arch wiki": "archlinux_en_all", archlinux: "archlinux_en_all",
    js: "devdocs_en_javascript", shell: "devdocs_en_bash", sh: "devdocs_en_bash", "c++": "devdocs_en_cpp", ts: "devdocs_en_typescript",
    nodejs: "devdocs_en_node", golang: "devdocs_en_go", make: "devdocs_en_gnu-make", postgres: "devdocs_en_postgresql",
    man: ["devdocs_en_man", "manpages_en_arch"], manpages: ["devdocs_en_man", "manpages_en_arch"], "man pages": ["devdocs_en_man", "manpages_en_arch"],
    "arch man": "manpages_en_arch", "arch manpages": "manpages_en_arch", "arch man pages": "manpages_en_arch",
    wikipedia: "wikipedia_en_all", encyclopedia: "wikipedia_en_all",
    stackexchange: ["unix.stackexchange.com_en_all", "superuser.com_en_all", "askubuntu.com_en_all"],
    "stack exchange": ["unix.stackexchange.com_en_all", "superuser.com_en_all", "askubuntu.com_en_all"],
    "unix stackexchange": "unix.stackexchange.com_en_all", "unix.stackexchange": "unix.stackexchange.com_en_all", "unix & linux": "unix.stackexchange.com_en_all",
    superuser: "superuser.com_en_all", "super user": "superuser.com_en_all", askubuntu: "askubuntu.com_en_all", "ask ubuntu": "askubuntu.com_en_all",
    serverfault: "serverfault.com_en_all", "server fault": "serverfault.com_en_all",
    electronics: "electronics.stackexchange.com_en_all", "electronics stackexchange": "electronics.stackexchange.com_en_all",
    "home improvement": "diy.stackexchange.com_en_all", diy: "diy.stackexchange.com_en_all",
    "apple stackexchange": "apple.stackexchange.com_en_all", "ask different": "apple.stackexchange.com_en_all",
    scifi: "scifi.stackexchange.com_en_all", "sci-fi": "scifi.stackexchange.com_en_all", "science fiction": "scifi.stackexchange.com_en_all",
    ifixit: "ifixit_en_all", repair: "ifixit_en_all",
    wiktionary: "wiktionary_en_all", dictionary: "wiktionary_en_all",
    wikiquote: "wikiquote_en_all", quotes: "wikiquote_en_all", quote: "wikiquote_en_all",
    wikivoyage: "wikivoyage_en_all", travel: "wikivoyage_en_all",
    "memory alpha": "memoryalpha_en_all", memoryalpha: "memoryalpha_en_all", "star trek": "memoryalpha_en_all", trek: "memoryalpha_en_all",
  },
  // books searched only when asked for by name (big ones, often on a slower disk): book name prefixes
  onlyByName: ["wikipedia_", "unix.stackexchange.com_", "superuser.com_", "askubuntu.com_", "memoryalpha_", "serverfault.com_",
    "electronics.stackexchange.com_", "diy.stackexchange.com_", "apple.stackexchange.com_", "scifi.stackexchange.com_", "ifixit_",
    "wiktionary_", "wikiquote_", "wikivoyage_"],
  // project names that, said in a question, mean "look in that project's docs" (each must be an alias or a book)
  named: [],
  // project name -> source to suggest in a prompt note when someone mentions it ("search the docs first")
  hints: {},
  // how to write a project's name in that note (default: capitalized)
  show: {},
  toolDescription: "Offline documentation from a local kiwix-serve: prefer it over web search for the topics its books cover " +
    "(call it with no query to list them). Ask in plain words; one search usually does, and shows the best page's opening. " +
    "Read a result by its path only if you need more (long pages: offset).",
  sourceDescription: "Which docs: arch, man, a DevDocs name (python, bash...) or a book's name. Empty = everything except the big books, " +
    "which are searched only by name: wikipedia, and stackexchange (or one site: unix stackexchange, superuser, askubuntu, serverfault, electronics, home improvement, apple stackexchange, scifi) " +
    "for real-world Q&A and fixes; ifixit for repair guides; wiktionary (dictionary), wikiquote (quotes), wikivoyage (travel); " +
    "memory alpha (or star trek) for Star Trek.",
};

// A catalog from a file or object, on top of the defaults (aliases, hints and show are merged;
// set "replace": true in the file to start from nothing instead).
export function makeCatalog(spec) {
  let c = spec;
  if (typeof spec === "string" && spec) {
    try { c = JSON.parse(fs.readFileSync(spec, "utf8")); } catch (e) { throw new Error(`docs catalog ${spec}: ${e.message}`); }
  }
  c = c && typeof c === "object" ? c : {};
  const base = c.replace ? { aliases: {}, named: [], hints: {}, show: {}, onlyByName: [] } : DEFAULT_CATALOG;
  return {
    instruct: c.instruct ?? DEFAULT_CATALOG.instruct,
    aliases: { ...base.aliases, ...(c.aliases ?? {}) },
    named: new Set([...(base.named ?? []), ...(c.named ?? [])].map((x) => String(x).toLowerCase())),
    hints: { ...base.hints, ...(c.hints ?? {}) },
    show: { ...base.show, ...(c.show ?? {}) },
    onlyByName: [...new Set([...(base.onlyByName ?? []), ...(c.onlyByName ?? [])])],
    toolDescription: c.toolDescription ?? DEFAULT_CATALOG.toolDescription,
    sourceDescription: c.sourceDescription ?? DEFAULT_CATALOG.sourceDescription,
  };
}
const BUILT_IN = makeCatalog(null);

// A prompt note when a message names a project the offline docs cover, so the docs get searched
// before the web (and "tell me about I38" isn't taken for a person).
export function docsHint(text, catalog = BUILT_IN) {
  const words = new Set(String(text ?? "").toLowerCase().match(/[a-z0-9][a-z0-9-]*/g) ?? []);
  const hits = Object.keys(catalog.hints).filter((k) => words.has(k));
  if (!hits.length) return "";
  const names = hits.map((k) => catalog.show[k] ?? k.charAt(0).toUpperCase() + k.slice(1));
  const srcs = [...new Set(hits.map((k) => catalog.hints[k]))];
  return `[docs] ${names.join(", ")} ${hits.length > 1 ? "are" : "is"} covered by the offline docs: search them first with docs_lookup (source "${srcs.join('" or "')}") before web_search, and don't treat ${hits.length > 1 ? "them" : "it"} as a person's nick.`;
}

// question words that make an all-words search miss
const STOP = new Set("how do does did i you we can could should would to the a an in on of for with and or is are was be my me it this that what which where when why set use using make get docs doc documentation wiki page about up out from into via any some just like there them they".split(" "));

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', larr: "←", rarr: "→" };
export const decode = (s) => String(s ?? "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);

// Readable plain text from a docs page: headings marked with #, list items with -, code kept.
export function htmlToText(html) {
  let s = String(html ?? "");
  s = s.replace(/<(script|style|head|nav|footer|noscript)\b[\s\S]*?<\/\1>/gi, "");
  s = s.replace(/<!--[\s\S]*?-->/g, "");
  // like a browser: line breaks in the source are just spaces, except inside <pre>
  s = s.split(/(<pre\b[\s\S]*?<\/pre>)/i).map((part, i) => (i % 2 ? part : part.replace(/\s+/g, " "))).join("");
  s = s.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n\n${"#".repeat(Number(n))} ${t.replace(/<[^>]+>/g, "").trim()}\n`);
  s = s.replace(/<li\b[^>]*>/gi, "\n- ");
  s = s.replace(/<(br)\b[^>]*>/gi, "\n");
  s = s.replace(/<\/(p|div|pre|tr|table|ul|ol|dl|dt|dd|blockquote|section)>/gi, "\n");
  s = s.replace(/<(td|th)\b[^>]*>/gi, " | ");
  s = s.replace(/<[^>]+>/g, "");
  s = decode(s);
  return s.split("\n").map((l) => l.replace(/[ \t]+/g, " ").replace(/^ (?=\S)/, "").trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const tag = (xml, name) => decode((xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)) ?? [])[1] ?? "").replace(/<[^>]+>/g, "").trim();

export class Kiwix {
  constructor({ baseUrl = "http://127.0.0.1:8890", fetchImpl = globalThis.fetch, now = () => Date.now(), timeoutMs = 15_000,
    vectorsDir = "/srv/kiwix/vectors", embedUrl = "http://127.0.0.1:11434", minScore = 0.46, readFile = fsp.readFile, stat = fsp.stat, catalog = BUILT_IN } = {}) {
    Object.assign(this, { baseUrl: String(baseUrl ?? "http://127.0.0.1:8890").replace(/\/+$/, ""), fetch: fetchImpl, now, timeoutMs, vectorsDir, embedUrl: String(embedUrl ?? "").replace(/\/+$/, ""), minScore, readFile, stat });
    this.cat = catalog?.named instanceof Set ? catalog : makeCatalog(catalog);
    this.cache = null;
    this.vcache = new Map();
  }

  // One book's vector index, reloaded when the file changes; null if there is none.
  async #vectors(id) {
    if (!this.vectorsDir) return null;
    const bin = path.join(this.vectorsDir, `${id}.i8`);
    let st;
    try { st = await this.stat(bin); } catch { return null; }
    const c = this.vcache.get(id);
    if (c && c.mtime === st.mtimeMs) return c.v;
    let v = null;
    try {
      const meta = JSON.parse(await this.readFile(path.join(this.vectorsDir, `${id}.json`), "utf8"));
      const buf = await this.readFile(bin);
      const vec = new Int8Array(buf.buffer, buf.byteOffset, buf.length);
      const dims = Number(meta.dims), n = meta.pages?.length ?? 0;
      if (dims > 0 && n && vec.length === n * dims) {
        const norms = new Float32Array(n);
        for (let i = 0; i < n; i++) { let s = 0; for (let k = i * dims, e = k + dims; k < e; k++) s += vec[k] * vec[k]; norms[i] = Math.sqrt(s) || 1; }
        v = { dims, model: meta.model, pages: meta.pages, vec, norms };
      }
    } catch { v = null; }
    this.vcache.set(id, { mtime: st.mtimeMs, v });
    return v;
  }

  async #embed(text, model) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10_000);
    try {
      const res = await this.fetch(`${this.embedUrl}/api/embed`, { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, input: [this.cat.instruct + text] }) });
      if (!res.ok) return null;
      const e = (await res.json())?.embeddings?.[0];
      return Array.isArray(e) && e.length ? e : null;
    } catch { return null; } finally { clearTimeout(timer); }
  }

  // Pages whose meaning is closest to the question: [{ title, path, book, snippet, score }], best first.
  // boost: ids of books the question names, whose pages rank a little higher.
  async semantic(q, books, k = 10, boost = new Set()) {
    if (!this.embedUrl) return [];
    const sets = (await Promise.all(books.map(async (b) => ({ b, v: await this.#vectors(b.id) })))).filter((x) => x.v);
    if (!sets.length) return [];
    const qv = {};
    const hits = [];
    const qwords = new Set(q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
    const named = (title) => String(title).toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => qwords.has(w));
    for (const { b, v } of sets) {
      const key = `${v.model}:${v.dims}`;
      if (!(key in qv)) {
        const e = await this.#embed(q, v.model);
        if (e) { const cut = e.slice(0, v.dims); const nn = Math.hypot(...cut) || 1; qv[key] = Float32Array.from(cut, (x) => x / nn); } else qv[key] = null;
      }
      const qq = qv[key];
      if (!qq) continue;
      const { dims, vec, norms, pages } = v;
      for (let i = 0; i < pages.length; i++) {
        let s = 0;
        for (let d = 0, o = i * dims; d < dims; d++) s += qq[d] * vec[o + d];
        // laptop/device pages mention every subsystem, so they rank lower unless the question names them
        const score = s / norms[i] - (pages[i][2] && !named(pages[i][1]) ? 0.08 : 0) + (boost.has(b.id) ? 0.12 : 0);
        if (hits.length < k || score > hits[hits.length - 1].score) {
          hits.push({ score, b, page: pages[i] });
          hits.sort((x, y) => y.score - x.score);
          if (hits.length > k) hits.pop();
        }
      }
    }
    return hits.map(({ score, b, page: [url, title] }) => ({ title, book: b.title, snippet: "", score,
      path: `/content/${b.id}/${String(url).replace(/[%?#]/g, encodeURIComponent)}` }));
  }

  async #get(path) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    try {
      const res = await this.fetch(this.baseUrl + path, { signal: ctl.signal });
      return { ok: res.ok, status: res.status, text: await res.text() };
    } catch {
      throw new Error("The offline docs server isn't reachable right now.");
    } finally {
      clearTimeout(timer);
    }
  }

  // [{ name, title, id }] where id is what URLs use (the file name, e.g. archlinux_en_all_maxi_2026-10)
  async books() {
    if (this.cache && this.now() - this.cache.t < 10 * 60_000) return this.cache.books;
    const r = await this.#get("/catalog/v2/entries?count=500");
    if (!r.ok) throw new Error("The offline docs server isn't answering properly.");
    const books = [...r.text.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
      name: tag(e, "name"), title: tag(e, "title"),
      id: (e.match(/href="\/content\/([^"/]+)"/) ?? [])[1] ?? "",
    })).filter((b) => b.id && b.name);
    this.cache = { t: this.now(), books };
    return books;
  }

  async list() {
    const b = await this.books();
    const dev = b.filter((x) => x.name.startsWith("devdocs_en_")).map((x) => x.name.slice(11)).sort();
    const other = b.filter((x) => !x.name.startsWith("devdocs_en_")).map((x) => x.title).sort();
    return `Offline docs: ${other.join(", ")}; DevDocs for ${dev.join(", ")}.`;
  }

  // a book "everything" covers (not one that's searched only by name)
  everyday(b) { return !(this.cat.onlyByName ?? []).some((p) => b.name.startsWith(p)); }

  // "arch", "python", "devdocs", a catalog alias, "" (everything) -> books
  async pick(source) {
    const books = await this.books();
    const s = String(source ?? "").trim().toLowerCase().replace(/\s+docs?$/, "");
    if (!s || s === "all") return books.filter((b) => this.everyday(b));
    if (s === "devdocs") return books.filter((b) => b.name.startsWith("devdocs_en_"));
    const want = [this.cat.aliases[s] ?? s].flat();
    return books.filter((b) => want.some((w) => b.name === w || b.name === `devdocs_en_${w}` || b.id === w));
  }

  // One search, then fall back so a single call usually finds something: drop words that only
  // name the source, then drop words from the end, then (if a source was given) try every book.
  // The best hit's opening comes along, so often no separate read is needed.
  async search(query, source, { limit = 6, preview = 2500 } = {}) {
    const q = String(query ?? "").replace(/[^\p{L}\p{N}\s._+#:/-]/gu, " ").replace(/\s+/g, " ").trim();
    if (!q) return { ok: false, message: "What should I look up?" };
    const all = (await this.books()).filter((b) => this.everyday(b));
    let books = await this.pick(source);
    let note = "";
    if (!books.length) { books = all; note = `(No source called "${source}", so I searched everything.)\n`; }
    const words = q.split(" ");
    const sourceWords = new Set(String(source ?? "").toLowerCase().split(/\s+/).concat(books.length < all.length ? books.flatMap((b) => b.title.toLowerCase().split(/\W+/)) : []));
    const content = words.filter((w) => !STOP.has(w.toLowerCase()) && !sourceWords.has(w.toLowerCase()));
    // the server only does all-words searches, so relax by leaving words out, shortest first
    const subsets = (ws) => {
      const out = [ws];
      const order = [...ws.keys()].sort((a, b) => ws[a].length - ws[b].length);
      for (const i of order) out.push(ws.filter((_, k) => k !== i));
      for (const i of order) for (const j of order) if (i < j) out.push(ws.filter((_, k) => k !== i && k !== j));
      for (const i of [...order].reverse()) out.push([ws[i]]);
      return out.filter((x) => x.length);
    };
    const tries = [];
    const add = (ws, bs, label) => { const t = ws.join(" "); if (t && !tries.some((x) => x.t === t && x.bs === bs)) tries.push({ t, bs, label }); };
    // a project named in the question ("fenrir pitch") beats the source picked: search its docs first
    const mentioned = [];
    for (const w of content) {
      const key = w.toLowerCase();
      if (!this.cat.named.has(key)) continue;
      const named = await this.pick(key);
      for (const b of named) if (!mentioned.includes(b)) mentioned.push(b);
      if (!named.length || named.every((b) => books.includes(b))) continue;
      for (const ws of subsets(content.filter((x) => x.toLowerCase() !== key))) add(ws, named, "named");
    }
    // by meaning first: the chosen books plus any project the question names, whose pages get a lift
    const namedBooks = [...new Set(tries.filter((t) => t.label === "named").flatMap((t) => t.bs))];
    const scope = namedBooks.length ? namedBooks : books;
    const semScope = [...new Set([...books, ...mentioned])];
    const [sem, kw] = await Promise.all([this.semantic(q, semScope, 10, new Set(mentioned.map((b) => b.id))).catch(() => []),
      this.#find(content.join(" ") || q, scope).catch(() => [])]);
    if (sem.length && sem[0].score >= this.minScore) {
      // blend both rankings (reciprocal rank fusion); keyword hits keep their snippets
      const merged = new Map();
      const addRank = (list, w) => list.forEach((x, i) => {
        const m = merged.get(x.path) ?? { ...x, r: 0 };
        m.r += w / (60 + i);
        if (!m.snippet && x.snippet) m.snippet = x.snippet;
        merged.set(x.path, m);
      });
      addRank(sem.filter((x) => x.score >= this.minScore - 0.1), 1.2);
      addRank(kw.slice(0, 10), 1);
      return this.#results([...merged.values()].sort((a, b) => b.r - a.r), q, limit, preview,
        `${note}${mentioned.length ? `(The question names ${mentioned.map((b) => b.title).join(", ")}, so those docs come first.)\n` : ""}`, "by meaning and keywords");
    }
    add(words, books);
    for (const ws of subsets(content)) add(ws, books);
    if (books.length < all.length) for (const ws of subsets(content)) add(ws, all, "everything");
    for (const tr of tries.slice(0, 24)) {
      const items = await this.#find(tr.t, tr.bs);
      if (!items.length) continue;
      const relaxed = tr.label === "named" ? `(The question names ${tr.bs.map((b) => b.title).join(", ")}, so I searched there; results for "${tr.t}".)\n`
        : tr.t !== words.join(" ") || tr.bs !== books
          ? `(Nothing for "${q}"${source && tr.bs === all ? ` in ${source}` : ""}; these are results for "${tr.t}"${tr.label === "everything" ? " across all the docs" : ""}.)\n` : "";
      return this.#results(items, tr.t, limit, preview, `${note}${relaxed}`);
    }
    return { ok: true, message: `${note}Nothing in the offline docs for "${q}"${source ? ` (${source}, or anywhere else)` : ""}. ${await this.list()}` };
  }

  async #results(items, q, limit, preview, prefix, how = "") {
    const lines = items.slice(0, limit).map((x, i) => `${i + 1}. ${x.title} [${x.book}] read: ${x.path}${x.snippet ? ` - ${x.snippet}` : ""}`);
    let top = "";
    if (preview > 0) {
      const r = await this.read(items[0].path, { maxChars: preview }).catch(() => null);
      if (r?.ok) top = `\n\nStart of result 1 (${items[0].title}):\n${r.message.replace(/read again with offset (\d+)\]$/, `read it with docs_lookup read "${items[0].path}" offset $1]`)}`;
    }
    return { ok: true, message: `${prefix}Offline docs results for "${q}"${how ? ` (${how})` : ""}:\n${lines.join("\n")}${top}\nRead another with docs_lookup read set to its path.` };
  }

  async #find(q, books) {
    const params = books.map((b) => `books.name=${encodeURIComponent(b.id)}`).join("&");
    const r = await this.#get(`/search?pattern=${encodeURIComponent(q)}&${params}&format=xml&pageLength=40`);
    let items = [];
    if (r.ok) {
      items = [...r.text.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => ({
        title: tag(it, "title"), path: tag(it, "link"), book: tag(it, "book").replace(/\s+/g, " "),
        snippet: tag(it, "description").replace(/\s+/g, " ").slice(0, 180),
      })).filter((x) => x.path.startsWith("/content/") && !/^\/content\/[^/]+\/index\.html$/.test(x.path)
        && !/\/toc--[^/]*$/.test(x.path) // a book's contents pages: lists of links, not answers
        && !(x.path.includes("/archlinux_") && ARCH_FOREIGN.test(x.title)));
    }
    // DevDocs have titles only, so full-text search can come back empty: try title suggestions
    if (!items.length && books.length <= 3) {
      for (const b of books) {
        const s = await this.#get(`/suggest?content=${encodeURIComponent(b.id)}&term=${encodeURIComponent(q)}&count=8`);
        if (!s.ok) continue;
        try {
          for (const x of JSON.parse(s.text)) if (x?.path && !/(^|\/)toc--[^/]*$/.test(x.path)) items.push({ title: decode(x.label ?? x.value ?? "").replace(/<[^>]+>/g, ""), path: `/content/${b.id}/${x.path}`, book: b.title, snippet: "" });
        } catch { /* not JSON */ }
      }
    }
    return items;
  }

  async read(path, { offset = 0, maxChars = 8000 } = {}) {
    const p = String(path ?? "").trim();
    if (!/^\/content\/[^/?#]+\/[^?#]*$/.test(p) || p.includes("..")) return { ok: false, message: "That isn't a docs page path from a search result." };
    const r = await this.#get(p);
    if (!r.ok) return { ok: false, message: r.status === 404 ? "That page isn't in the offline docs." : "The offline docs server had a problem with that page." };
    const text = htmlToText(r.text);
    const start = Math.max(0, Math.floor(Number(offset) || 0));
    const part = text.slice(start, start + maxChars);
    const left = text.length - (start + part.length);
    return { ok: true, message: part + (left > 0 ? `\n[${left} more characters; read again with offset ${start + part.length}]` : "") };
  }
}
