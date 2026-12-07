// YouTube awareness for a chat bot: spot YouTube links in admitted lines, look up title + channel
// via oEmbed (YouTube's own public endpoint only), and fetch transcripts on request through the
// summarize CLI. Video ids are validated and canonical URLs rebuilt, so nothing user-supplied
// reaches a shell or an arbitrary host.
import { execFile } from "node:child_process";

const ID = "[A-Za-z0-9_-]{11}";
const PATTERNS = [
  new RegExp(`(?:https?://)?(?:www\\.|m\\.|music\\.)?youtube\\.com/watch\\?[^\\s]*?\\bv=(${ID})`, "g"),
  new RegExp(`(?:https?://)?(?:www\\.|m\\.)?youtube\\.com/(?:shorts|live|embed)/(${ID})`, "g"),
  new RegExp(`(?:https?://)?youtu\\.be/(${ID})`, "g"),
];

export function youtubeIds(text) {
  const ids = [];
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(String(text ?? "")))) if (!ids.includes(m[1])) ids.push(m[1]);
  }
  return ids.slice(0, 3);
}

export const canonicalUrl = (id) => `https://www.youtube.com/watch?v=${id}`;

const oneLine = (s, max) =>
  String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export class YouTube {
  constructor({ fetchImpl = globalThis.fetch, summarizeBin = "summarize", perUserPerHour = 8, now = () => Date.now() } = {}) {
    this.fetch = fetchImpl;
    this.bin = summarizeBin;
    this.perUserPerHour = perUserPerHour;
    this.now = now;
    this.cache = new Map(); // id -> { t, info }
    this.recent = new Map(); // nick -> [timestamps]
  }

  async info(id, timeoutMs = 4000) {
    if (!new RegExp(`^${ID}$`).test(id)) return null;
    const hit = this.cache.get(id);
    if (hit && this.now() - hit.t < 6 * 3_600_000) return hit.info;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(canonicalUrl(id))}`;
      const res = await this.fetch(url, { signal: ctl.signal, redirect: "error" });
      if (!res.ok) return null;
      const j = await res.json();
      const info = { id, title: oneLine(j.title, 200), channel: oneLine(j.author_name, 100) };
      if (!info.title) return null;
      this.cache.set(id, { t: this.now(), info });
      if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value);
      return info;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // Note for the prompt, e.g. '[link] alice shared a YouTube video: "Title" by Channel'.
  async noteFor(nick, text, { onTitle } = {}) {
    const ids = youtubeIds(text);
    if (!ids.length) return "";
    const infos = await Promise.all(ids.map((id) => this.info(id)));
    ids.forEach((id, i) => { if (infos[i]?.title) onTitle?.(canonicalUrl(id), `${infos[i].title}, by ${infos[i].channel || "unknown channel"} (YouTube)`); });
    const parts = ids.map((id, i) =>
      infos[i]
        ? `"${infos[i].title}" by ${infos[i].channel || "unknown channel"} (${canonicalUrl(id)})`
        : `${canonicalUrl(id)} (title lookup failed)`,
    );
    return (
      `[link] ${nick} shared YouTube: ${parts.join("; ")}. ` +
      "Use youtube_transcript if you need to know what's said in it."
    );
  }

  allow(nick) {
    const k = String(nick ?? "").toLowerCase();
    const times = (this.recent.get(k) ?? []).filter((t) => this.now() - t < 3_600_000);
    if (times.length >= this.perUserPerHour) return false;
    times.push(this.now());
    this.recent.set(k, times);
    return true;
  }

  // Description + transcript text via the summarize CLI (no LLM call; --extract only).
  transcript(urlOrId, { isAdmin = false, nick = "", maxChars = 6000, timeoutMs = 75_000 } = {}) {
    const id = youtubeIds(urlOrId)[0] ?? (new RegExp(`^${ID}$`).test(String(urlOrId ?? "")) ? urlOrId : null);
    if (!id) return Promise.resolve({ ok: false, message: "That isn't a YouTube link I recognize." });
    if (!isAdmin && !this.allow(nick))
      return Promise.resolve({ ok: false, message: "Too many transcript requests this hour; try again later." });
    return new Promise((resolve) => {
      execFile(
        this.bin,
        [canonicalUrl(id), "--extract", "--youtube", "auto"],
        { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, env: process.env },
        (err, stdout) => {
          const text = String(stdout ?? "").trim();
          if (err && !text) return resolve({ ok: false, message: `Couldn't get that video's text (${err.killed ? "timed out" : "fetch failed"}).` });
          const clipped = text.length > maxChars ? text.slice(0, maxChars) + "\n[...cut]" : text;
          const hasTranscript = /Transcript:/i.test(text);
          resolve({
            ok: true,
            noCaptions: !hasTranscript,
            url: canonicalUrl(id),
            message:
              (hasTranscript ? "" : "No captions on this video; this is only the description.\n") +
              clipped +
              "\n(Summarize or react to it; don't paste long stretches, especially song lyrics.)",
          });
        },
      );
    });
  }
}
