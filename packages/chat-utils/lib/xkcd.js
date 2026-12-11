// xkcd for screen reader users: the comic's details, explainxkcd's transcript (xkcd's own transcripts
// stopped around 2016, and many older ones belong to a different comic) and the image itself, so the
// bot can describe what's actually in it every time, without being asked.
//
// explainxkcd's wiki pages sit behind a bot check; its MediaWiki API doesn't.

const UA = { "User-Agent": "chat-utils (OpenClaw IRC bot; xkcd descriptions for screen reader users)" };
const MAX_IMAGE = 4 * 1024 * 1024;

// ==Transcript== section of an explainxkcd page, as plain lines
export function transcriptFrom(wikitext) {
  const s = String(wikitext ?? "");
  const i = s.search(/^==\s*Transcript\s*==\s*$/m);
  if (i < 0) return "";
  const rest = s.slice(i).replace(/^==\s*Transcript\s*==\s*\n/, "");
  const end = rest.search(/^==[^=]|\{\{comic discussion\}\}|^\[\[Category:/m);
  let t = end >= 0 ? rest.slice(0, end) : rest;
  t = t.replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\{\{(?:incomplete transcript|notice)[^}]*\}\}/gi, "")
    .replace(/\{\{w\|([^}|]*)\|([^}]*)\}\}/g, "$2").replace(/\{\{w\|([^}]*)\}\}/g, "$1")
    .replace(/\{\{[^}]*\}\}/g, "")
    .replace(/<\/?(?:noinclude|includeonly|small|big|br\s*\/?|sup|sub|u|s|span[^>]*|div[^>]*|center)>/gi, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, "$1")
    .replace(/'''?/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  const lines = t.split("\n").map((l) => l.replace(/^[:*#;]+\s*/, "").trim()).filter(Boolean);
  return lines.join("\n");
}

export class Xkcd {
  constructor({ fetch: f = globalThis.fetch, rand = Math.random, now = () => Date.now() } = {}) {
    Object.assign(this, { f, rand, now });
    this.latestAt = 0;
    this.latestNum = 0;
  }
  async #json(url) {
    const r = await this.f(url, { headers: { ...UA, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
    return r.json();
  }
  async latest() {
    if (this.latestNum && this.now() - this.latestAt < 3_600_000) return this.latestNum;
    const d = await this.#json("https://xkcd.com/info.0.json");
    this.latestNum = d.num; this.latestAt = this.now();
    return d.num;
  }
  // which: a number, "latest", "random" (default random)
  async comic(which) {
    const w = String(which ?? "").trim().toLowerCase().replace(/^#/, "");
    const top = await this.latest();
    let n;
    if (/^\d+$/.test(w)) n = Number(w);
    else if (/^(?:latest|newest|new|today|current|last)$/.test(w)) n = top;
    else n = 1 + Math.floor(this.rand() * top);
    if (n === 404) return { ok: false, message: "xkcd 404 doesn't exist, on purpose: that's the joke (the page is a 404 error). Pick another." };
    if (n < 1 || n > top) return { ok: false, message: `There's no xkcd ${n}: they run from 1 to ${top}.` };
    let info;
    try { info = await this.#json(`https://xkcd.com/${n}/info.0.json`); } catch (e) { return { ok: false, message: `Couldn't get xkcd ${n} (${e.message}).` }; }
    // explainxkcd's transcript, and whether it's interactive or animated
    let transcript = "", kind = "";
    try {
      const d = await this.#json(`https://www.explainxkcd.com/wiki/api.php?action=parse&page=${n}&prop=wikitext&format=json&redirects=1`);
      const wt = d?.parse?.wikitext?.["*"] ?? "";
      transcript = transcriptFrom(wt).slice(0, 3000);
      const top_ = wt.slice(0, 2500);
      if (/\binteractive\b/i.test(top_)) kind = "interactive";
      else if (/\banimat(?:ed|ion)\b/i.test(top_)) kind = "animated";
    } catch { /* no transcript: the image still is */ }
    // the image itself
    let image = null;
    if (info.img && !/\/comics\/$/.test(info.img)) {
      try {
        const r = await this.f(info.img, { headers: UA, signal: AbortSignal.timeout(20_000) });
        const type = (r.headers?.get?.("content-type") ?? "").split(";")[0].trim();
        if (r.ok && /^image\//.test(type)) {
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf.length && buf.length <= MAX_IMAGE) image = { data: buf.toString("base64"), mimeType: type };
        }
      } catch { /* described from the transcript alone */ }
    }
    const year = info.year ? ` (${info.year})` : "";
    return { ok: true, num: n, title: info.safe_title ?? info.title ?? "", year: info.year, alt: info.alt ?? "", link: `https://xkcd.com/${n}/`, transcript, kind, image,
      message: `xkcd ${n}: "${info.safe_title ?? info.title}"${year}.` };
  }
  // the tool's answer: text for the bot, and the picture
  static content(r) {
    if (!r.ok) return [{ type: "text", text: r.message }];
    const parts = [
      `xkcd ${r.num}: "${r.title}"${r.year ? `, ${r.year}` : ""}.${r.kind ? ` It's an ${r.kind} comic, so say so.` : ""}`,
      r.transcript ? `Transcript (from explainxkcd; if it disagrees with the picture, trust the picture):\n${r.transcript}` : "No transcript could be found, so go by the picture alone.",
      `Alt text, exactly: "${r.alt}"`,
      `Link: ${r.link}`,
      r.image
        ? "The comic's picture is below: you can see it. People here use screen readers, so describe the comic every time, without being asked: its number and title exactly as given, who's in it and what happens, the key lines, " +
          "and what the drawing shows that the transcript doesn't (the setting, poses, faces, a chart's shape, a visual gag). Then give the alt text word for word, then the link. " +
          "Say only what you can see or read here; don't explain the joke unless someone asks."
        : "The picture couldn't be loaded, so describe it from the transcript, say you couldn't see the image itself, then give the alt text word for word and the link.",
    ];
    const out = [{ type: "text", text: parts.join("\n\n") }];
    if (r.image) out.push({ type: "image", data: r.image.data, mimeType: r.image.mimeType });
    return out;
  }
}
