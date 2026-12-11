// xkcd for screen reader users: the comic's details, explainxkcd's transcript (xkcd's own transcripts
// stopped around 2016, and many older ones belong to a different comic) and the image itself, so the
// bot can describe what's actually in it every time, without being asked.
//
// explainxkcd's wiki pages sit behind a bot check; its MediaWiki API doesn't.
//
// With vision configured (an OpenAI-compatible chat endpoint and a model that sees images), the
// picture is described by that model in a one-off call and the bot gets only text. Otherwise the
// image goes to the bot itself, where it stays in the chat history for every later turn.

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
  constructor({ fetch: f = globalThis.fetch, rand = Math.random, now = () => Date.now(), vision = null } = {}) {
    Object.assign(this, { f, rand, now, vision: vision?.model && vision?.apiKey ? vision : null });
    this.described = new Map(); // num -> description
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
    // described by the vision model: the bot gets words, not the picture
    let picture = "";
    if (image && this.vision) {
      picture = this.described.get(n) ?? "";
      if (!picture) {
        try { picture = await this.#describe(image, info, transcript); this.described.set(n, picture); if (this.described.size > 500) this.described.delete(this.described.keys().next().value); }
        catch { picture = ""; }
      }
      if (picture) image = null;
    }
    const year = info.year ? ` (${info.year})` : "";
    return { ok: true, num: n, title: info.safe_title ?? info.title ?? "", year: info.year, alt: info.alt ?? "", link: `https://xkcd.com/${n}/`, transcript, kind, image, picture,
      message: `xkcd ${n}: "${info.safe_title ?? info.title}"${year}.` };
  }
  async #describe(image, info, transcript) {
    const v = this.vision;
    const prompt = `This is xkcd ${info.num}, "${info.safe_title}". Describe what the drawing shows, for someone who can't see it: ` +
      "how many panels and how they're laid out, who's in each (use the names from the transcript: Cueball, Megan, Ponytail, White Hat...), the setting, poses, faces and gestures, " +
      "any chart, map or diagram and its shape, labels, and visual gags. Say only what you can see; don't explain the joke. Plain text, one paragraph, at most 6 sentences." +
      (transcript ? `\n\nTranscript, for names and exact words:\n${transcript.slice(0, 2000)}` : "");
    const res = await this.f(`${String(v.url ?? "https://openrouter.ai/api/v1").replace(/\/+$/, "")}/chat/completions`, {
      method: "POST", signal: AbortSignal.timeout(90_000),
      headers: { authorization: `Bearer ${v.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: v.model, max_tokens: 1200, temperature: 0.2, ...(v.extra ?? {}),
        messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.data}` } }] }] }),
    });
    if (!res.ok) throw new Error(`vision ${res.status}`);
    const j = await res.json();
    const text = String(j?.choices?.[0]?.message?.content ?? "").replace(/\s+/g, " ").trim();
    if (!text) throw new Error("empty description");
    return text;
  }
  // the tool's answer: text for the bot, and the picture when nothing described it
  static content(r) {
    if (!r.ok) return [{ type: "text", text: r.message }];
    const parts = [
      `xkcd ${r.num}: "${r.title}"${r.year ? `, ${r.year}` : ""}.${r.kind ? ` It's an ${r.kind} comic, so say so.` : ""}`,
      r.transcript ? `Transcript (from explainxkcd; if it disagrees with the picture, trust the picture):\n${r.transcript}` : "No transcript could be found, so go by the picture alone.",
      `Alt text, exactly: "${r.alt}"`,
      `Link: ${r.link}`,
      r.picture ? `What the picture shows (described by a model that looked at it):\n${r.picture}` : "",
      r.picture || r.image
        ? `${r.image ? "The comic's picture is below: you can see it. " : ""}People here use screen readers, so describe the comic every time, without being asked: its number and title exactly as given, who's in it and what happens, the key lines, ` +
          "and what the drawing shows that the transcript doesn't (the setting, poses, faces, a chart's shape, a visual gag). Then give the alt text word for word, then the link. " +
          "Keep the whole reply to about three IRC lines (under 700 characters): for a long comic, keep the main beats. Say only what's here; don't explain the joke unless someone asks."
        : "The picture couldn't be loaded, so describe it from the transcript, say you couldn't see the image itself, then give the alt text word for word and the link.",
    ];
    const out = [{ type: "text", text: parts.filter(Boolean).join("\n\n") }];
    if (r.image) out.push({ type: "image", data: r.image.data, mimeType: r.image.mimeType });
    return out;
  }
}
