// Speech to text for links: download the audio with yt-dlp, transcribe it, clean up.
// With a cloud key (OpenRouter), an audio-capable model does the listening (much better with
// mumbled or sung words); otherwise, or if that fails, the local Whisper server (Speaches /
// faster-whisper, OpenAI-compatible API on this machine). A song (the page says it's music, or the
// caller says so) has its vocals pulled out first with Demucs, so the words aren't buried under the band.
// For podcasts, SoundCloud, audio and video files, and YouTube videos without captions.
// Only public http(s) addresses; nothing user-supplied reaches a shell (execFile, URL as argument
// after "--").
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkedAddress } from "./linkinfo.js";
import { guardProxy } from "./guardproxy.js";

export const DEFAULTS = {
  baseUrl: "http://127.0.0.1:8002",
  model: "deepdml/faster-whisper-large-v3-turbo-ct2",
  ytdlpBin: "yt-dlp",
  maxMinutes: 90,
  maxChars: 6000,
  perUserPerHour: 4,
  ffmpegBin: "ffmpeg",
  // the cloud: OpenRouter's chat API with audio in (only used when cloudKey is set)
  cloudUrl: "https://openrouter.ai/api/v1/chat/completions",
  cloudKey: "",
  cloudModel: "google/gemini-3.1-pro-preview", // speech
  songModel: "google/gemini-4-carbon", // sung words: the strongest listener, worth it for a 3-minute song
  cloudMaxMinutes: 30, // longer than this goes to local Whisper (a smaller upload, and free)
  // Demucs, for songs: a Python with demucs installed (empty: songs are transcribed as they are)
  demucsPython: "",
  demucsModel: "htdemucs",
  demucsDevice: "cpu",
  songMaxMinutes: 15,
  demucsThreads: 12,
  // full transcripts saved here and linked (transcriptUrl + "/" + id); empty: not saved
  transcriptDir: "",
  transcriptUrl: "",
  transcriptDays: 30,
};
// a saved transcript: <dir>/<id>.json, an unguessable id
export function saveTranscript(dir, rec, { days = 30, now = Date.now() } = {}) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".json")) continue;
    try { if (now - fs.statSync(path.join(dir, f)).mtimeMs > days * 86_400_000) fs.rmSync(path.join(dir, f)); } catch { /* gone */ }
  }
  const id = crypto.randomBytes(9).toString("base64url");
  fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, created: now, ...rec }), { mode: 0o600 });
  return id;
}
// "1:20", "01:02:03", "80" (seconds) -> seconds, or null
export function toSeconds(x) {
  const m = /^\s*(?:(\d+):)?(?:(\d+):)?(\d+(?:\.\d+)?)\s*$/.exec(String(x ?? ""));
  if (!m) return null;
  const parts = [m[1], m[2], m[3]].filter((v) => v != null).map(Number);
  return parts.reduce((a, v) => a * 60 + v, 0);
}
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
// Does the page say it's music? (a track and artist, or the Music category and song-length)
export function looksLikeSong(info) {
  if (!info) return false;
  if (info.track && (info.artist || info.creator || info.album)) return true;
  const cats = (info.categories ?? []).map((c) => String(c).toLowerCase());
  return cats.includes("music") && (info.duration ?? 0) > 0 && info.duration <= 12 * 60;
}

// A link we are willing to hand to yt-dlp, or an error message.
export async function checkLink(raw, { check = checkedAddress } = {}) {
  let u;
  try { u = new URL(String(raw ?? "").trim()); } catch { return { error: "That isn't a link I can open." }; }
  if (!/^https?:$/.test(u.protocol)) return { error: "Only http and https links." };
  if (u.username || u.password) return { error: "Links with a login in them aren't allowed." };
  if (u.port && !["80", "443"].includes(u.port)) return { error: "Only normal web ports (80 and 443)." };
  try { await check(u.hostname.replace(/^\[|\]$/g, "")); } catch { return { error: "That address isn't a public website." }; }
  return { url: u.href };
}

export class Whisper {
  constructor(opts = {}) {
    Object.assign(this, DEFAULTS, Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)));
    this.fetch = opts.fetchImpl ?? globalThis.fetch;
    this.exec = opts.execImpl ?? execFile;
    this.check = opts.check ?? checkedAddress;
    this.now = opts.now ?? (() => Date.now());
    this.recent = new Map();
    this.busy = false;
  }

  allow(nick) {
    const k = String(nick ?? "").toLowerCase();
    const times = (this.recent.get(k) ?? []).filter((t) => this.now() - t < 3_600_000);
    if (times.length >= this.perUserPerHour) return false;
    times.push(this.now());
    this.recent.set(k, times);
    return true;
  }

  // Download just the audio into dir; resolves with the file path.
  async #download(url, dir) {
    const guard = await (this.proxyImpl ?? guardProxy)({ maxBytes: 400 * 1024 * 1024, check: this.check });
    const args = [
      "--proxy", guard.url,
      "--no-playlist", "--no-progress", "--quiet", "--no-warnings", "--no-config",
      "-f", "bestaudio/best", "--max-filesize", "400M", "--write-info-json",
      "--match-filter", `!is_live & duration <=? ${this.maxMinutes * 60}`,
      "-o", path.join(dir, "audio.%(ext)s"), "--", url,
    ];
    return await new Promise((resolve, reject) => {
      this.exec(this.ytdlpBin, args, { timeout: 300_000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
        const file = fs.readdirSync(dir).filter((f) => f.startsWith("audio.") && !f.endsWith(".part") && !f.endsWith(".json"))[0];
        if (file) return resolve(path.join(dir, file));
        // only yt-dlp's own output: err.message repeats the command line, filter text included
        const why = `${stdout ?? ""}\n${stderr ?? ""}`;
        const fail = (m) => reject(new Error(m));
        if (guard.state?.tooBig) return fail("the file is too big");
        if (err?.killed) return fail("the download timed out");
        if (/confirm your age|age[- ]restricted|inappropriate for some users/i.test(why)) return fail("it's age-restricted, and YouTube only shows those to a signed-in account");
        if (/not a bot|Sign in to confirm/i.test(why)) return fail("the site wants a signed-in account or thinks I'm a bot");
        if (/Private video|members[- ]only|Join this channel/i.test(why)) return fail("it's private or members-only");
        if (/Video unavailable|has been removed|not available in your country|HTTP Error 404|HTTP Error 410/i.test(why)) return fail("it's unavailable (removed, blocked here, or the link is wrong)");
        if (/larger than max-filesize|File is larger/i.test(why)) return fail("the file is too big");
        if (/Unsupported URL|no video formats|No media|Requested format is not available/i.test(why)) return fail("there's no audio or video there I can get");
        // a filtered-out item exits cleanly with no file
        if (!err || /does not pass filter/i.test(why)) return fail(`it's live or longer than ${this.maxMinutes} minutes`);
        fail("the download failed");
      });
    }).finally(() => guard.close());
  }
  // how long the audio really is, in seconds (for a plain file, where the page doesn't say), or null
  async #duration(file) {
    try {
      const out = await this.#run(this.ffmpegBin, ["-hide_banner", "-nostats", "-i", file, "-c", "copy", "-f", "null", "-"], 60_000, { both: true });
      const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(out);
      return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
    } catch { return null; }
  }

  async #transcribeFile(file) {
    const form = new FormData();
    form.append("file", await fs.openAsBlob(file), path.basename(file));
    form.append("model", this.model);
    form.append("response_format", "json");
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 600_000);
    try {
      const res = await this.fetch(`${this.baseUrl}/v1/audio/transcriptions`, { method: "POST", body: form, signal: ctl.signal });
      if (!res.ok) throw new Error(`the speech server said ${res.status}`);
      return String((await res.json())?.text ?? "").trim();
    } catch (e) {
      throw new Error(e?.name === "AbortError" ? "transcribing timed out" : /speech server/.test(e?.message) ? e.message : "the speech server isn't reachable");
    } finally {
      clearTimeout(timer);
    }
  }

  #run(bin, args, timeout, { env = undefined, both = false } = {}) {
    return new Promise((resolve, reject) => this.exec(bin, args, { timeout, maxBuffer: 4 * 1024 * 1024, ...(env ? { env } : {}) }, (err, stdout, stderr) =>
      (err ? reject(Object.assign(new Error(String(stderr || err.message).slice(-300)), { killed: err.killed })) : resolve(both ? `${stdout}\n${stderr}` : stdout))));
  }
  // average loudness of a file in dB (ffmpeg volumedetect), or null
  async #loudness(file) {
    const out = await this.#run(this.ffmpegBin, ["-hide_banner", "-nostats", "-i", file, "-af", "volumedetect", "-f", "null", "-"], 120_000, { both: true });
    const m = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(out);
    return m ? (m[1] === "-inf" ? -120 : Number(m[1])) : null;
  }
  // Is there music under the voice? Demucs on 24 seconds from the middle: a talk, sketch or
  // audiobook (which pages often file under Music too) leaves almost nothing but the voice.
  async #hasMusic(file, dir, duration) {
    const sample = await this.#prepare(file, dir, { from: Math.max(0, Math.floor((duration || 48) / 2) - 12), to: Math.max(24, Math.floor((duration || 48) / 2) + 12), name: "sample.mp3" });
    const stems = await this.#vocals(sample, dir, "sample-stems", true);
    const [v, m] = [await this.#loudness(stems.vocals), await this.#loudness(stems.rest)];
    if (v == null || m == null) return true;
    return m > -38 && v - m < 16;
  }
  // a clip (from/to in seconds) and/or a smaller mono file for uploading; returns the new path
  async #prepare(file, dir, { from = null, to = null, name = "clip.mp3" } = {}) {
    const out = path.join(dir, name);
    const args = ["-hide_banner", "-loglevel", "error", "-y"];
    if (from != null) args.push("-ss", String(from));
    if (to != null) args.push("-to", String(to));
    args.push("-i", file, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", out);
    // with -ss before -i, -to counts from the clip's start: make it a length instead
    if (from != null && to != null) args.splice(args.indexOf("-to"), 2, "-t", String(to - from));
    await this.#run(this.ffmpegBin, args, 300_000);
    return out;
  }
  // the vocals of a song, pulled out with Demucs (two stems: vocals and everything else)
  async #vocals(file, dir, sub = "stems", both = false) {
    const out = path.join(dir, sub);
    // niced and on a few threads, so the rest of the bot keeps answering meanwhile
    const env = { ...process.env, OMP_NUM_THREADS: String(this.demucsThreads), MKL_NUM_THREADS: String(this.demucsThreads) };
    await this.#run("nice", ["-n", "15", this.demucsPython, "-m", "demucs", "--two-stems", "vocals", "-n", this.demucsModel, "-d", this.demucsDevice, "--mp3", "-o", out, file], 900_000, { env });
    const find = (d, name) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? find(path.join(d, e.name), name) : e.name === name ? [path.join(d, e.name)] : []));
    const v = find(out, "vocals.mp3")[0];
    if (!v) throw new Error("no vocals came out");
    return both ? { vocals: v, rest: find(out, "no_vocals.mp3")[0] ?? v } : v;
  }
  // an audio-capable model on OpenRouter listens to it
  async #cloud(file, { song = null, info = null } = {}) {
    const data = fs.readFileSync(file).toString("base64");
    const what = song
      ? `This is the isolated vocal track of a song${info?.track ? `, "${info.track}"` : info?.title ? ` (the video is titled "${info.title}")` : ""}${info?.artist ? ` by ${info.artist}` : ""}. ` +
        "Transcribe the sung words as accurately as you can, one sung line per line, with [m:ss] at the start of each verse or chorus. " +
        "Write [?] for a word you can't make out; don't guess from what the song is probably about, and don't fill in lyrics you think you know."
      : "Transcribe the speech in this audio verbatim. Put a speaker's name or \"Speaker 1:\", \"Speaker 2:\" at each change of speaker when it's clear, and [m:ss] every minute or so. Write [?] for words you can't make out.";
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 600_000);
    try {
      const model = song ? this.songModel || this.cloudModel : this.cloudModel;
      const res = await this.fetch(this.cloudUrl, { method: "POST", signal: ctl.signal,
        headers: { authorization: `Bearer ${this.cloudKey}`, "content-type": "application/json" },
        body: JSON.stringify({ model, temperature: 0,
          messages: [{ role: "user", content: [{ type: "text", text: `${what} Output only the transcript, nothing else.` }, { type: "input_audio", input_audio: { data, format: "mp3" } }] }] }) });
      if (!res.ok) throw new Error(`the cloud model said ${res.status}`);
      const j = await res.json();
      return String(j?.choices?.[0]?.message?.content ?? "").trim();
    } catch (e) {
      throw new Error(e?.name === "AbortError" ? "the cloud model timed out" : /cloud model/.test(e?.message) ? e.message : "the cloud model isn't reachable");
    } finally {
      clearTimeout(timer);
    }
  }

  // opts: song (true/false: overrides what the page says), from/to ("1:20"): just that part
  async transcribe(raw, { isAdmin = false, nick = "", unlisted = false, song: songHint = null, from = null, to = null } = {}) {
    const link = await checkLink(raw, { check: this.check });
    if (link.error) return { ok: false, message: link.error };
    if (this.busy) return { ok: false, message: "Already transcribing something; try again in a minute or two." };
    if (!isAdmin && !this.allow(nick)) return { ok: false, message: "Too many transcriptions this hour; try again later." };
    this.busy = true;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whisper-"));
    try {
      const audio = await this.#download(link.url, dir);
      let info = null;
      try { const j = fs.readdirSync(dir).find((f) => f.endsWith(".info.json")); if (j) info = JSON.parse(fs.readFileSync(path.join(dir, j), "utf8")); } catch { /* no page details */ }
      if (!info?.duration) { const d = await this.#duration(audio); if (d) info = { ...(info ?? {}), duration: d }; }
      if ((info?.duration ?? 0) > this.maxMinutes * 60) return { ok: false, message: `That's longer than ${this.maxMinutes} minutes.` };
      const a = toSeconds(from), b = toSeconds(to);
      const songSized = (info?.duration ?? Infinity) <= this.songMaxMinutes * 60;
      const clip = a != null || b != null;
      const length = clip ? (b ?? info?.duration ?? Infinity) - (a ?? 0) : (info?.duration ?? Infinity);
      let song = songHint ?? looksLikeSong(info);
      const notes = [];
      // the page says music: check there's really music under the voice (not a sketch or a talk)
      if (song && songHint == null && this.demucsPython && songSized) {
        try { if (!(await this.#hasMusic(audio, dir, info?.duration))) { song = false; notes.push("filed as music, but it's a voice with no music under it, so it's treated as speech"); } } catch { /* can't tell: go with the page */ }
      }
      // a song's vocals, pulled out of the mix first (the whole track: Demucs needs the music around a clip)
      let src = audio;
      if (song && this.demucsPython && songSized) {
        try { src = await this.#vocals(audio, dir); notes.push("vocals separated from the music"); } catch (e) { notes.push(`couldn't separate the vocals (${e.message.split("\n")[0].slice(0, 80)}), so it's the full mix`); }
      }
      const piece = await this.#prepare(src, dir, { from: a, to: b });
      let text = "", by = "";
      if (this.cloudKey && length <= this.cloudMaxMinutes * 60) {
        try { text = await this.#cloud(piece, { song, info }); by = song ? this.songModel || this.cloudModel : this.cloudModel; } catch (e) { notes.push(`${e.message}, so local Whisper listened instead`); }
      }
      if (!by) { text = await this.#transcribeFile(piece); by = "local Whisper"; }
      if (!text) return { ok: true, message: `Transcribed (${by}), but no ${song ? "singing" : "speech"} was found${song ? "" : " (music only, or silence)"}.` };
      let page = "";
      if (this.transcriptDir && this.transcriptUrl) {
        try {
          const id = saveTranscript(this.transcriptDir, { url: link.url, title: info?.title ?? "", track: info?.track ?? "", artist: info?.artist ?? "",
            song, by, from: a, to: b, notes, text, ...(unlisted ? { unlisted: true } : {}) }, { days: this.transcriptDays });
          page = `${this.transcriptUrl.replace(/\/+$/, "")}/${id}`;
        } catch { /* not saved: the transcript still comes back */ }
      }
      const clipped = text.length > this.maxChars ? text.slice(0, this.maxChars) + "\n[...cut]" : text;
      const head = `${song ? "Sung words" : "Transcript"}${clip ? ` from ${clock(a ?? 0)}${b != null ? ` to ${clock(b)}` : ""}` : ""} (${by}${notes.length ? `; ${notes.join("; ")}` : ""}; may have mistakes)`;
      const where = page ? `Full transcript (give people this link): ${page}\n` : "";
      const tail = song
        ? `(It's a song, and its lyrics are someone's copyrighted work: in the channel quote at most a line or two, the bit they asked about, and summarize or react to the rest. Never paste the lyrics.)${page ? " Always put the full-transcript link in your reply." : ""}`
        : `(Summarize or react to it; don't paste long stretches.)${page ? " Always put the full-transcript link in your reply." : ""}`;
      return { ok: true, song, link: page, message: `${where}${head}:\n${clipped}\n${tail}` };
    } catch (e) {
      return { ok: false, message: `Couldn't transcribe that: ${e.message}.` };
    } finally {
      this.busy = false;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}
