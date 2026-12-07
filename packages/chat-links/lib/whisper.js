// Speech to text for links: download the audio with yt-dlp, transcribe it with a local Whisper
// server (Speaches / faster-whisper, OpenAI-compatible API on this machine), clean up.
// For podcasts, SoundCloud, audio and video files, and YouTube videos without captions.
// Only public http(s) addresses; nothing user-supplied reaches a shell (execFile, URL as argument
// after "--").
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkedAddress } from "./linkinfo.js";

export const DEFAULTS = {
  baseUrl: "http://127.0.0.1:8002",
  model: "deepdml/faster-whisper-large-v3-turbo-ct2",
  ytdlpBin: "yt-dlp",
  maxMinutes: 90,
  maxChars: 6000,
  perUserPerHour: 4,
};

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
  #download(url, dir) {
    const args = [
      "--no-playlist", "--no-progress", "--quiet", "--no-warnings", "--no-config",
      "-f", "bestaudio/best", "--max-filesize", "400M",
      "--match-filter", `!is_live & duration <=? ${this.maxMinutes * 60}`,
      "-o", path.join(dir, "audio.%(ext)s"), "--", url,
    ];
    return new Promise((resolve, reject) => {
      this.exec(this.ytdlpBin, args, { timeout: 300_000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
        const file = fs.readdirSync(dir).filter((f) => f.startsWith("audio.") && !f.endsWith(".part"))[0];
        if (file) return resolve(path.join(dir, file));
        // only yt-dlp's own output: err.message repeats the command line, filter text included
        const why = `${stdout ?? ""}\n${stderr ?? ""}`;
        const fail = (m) => reject(new Error(m));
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
    });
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

  async transcribe(raw, { isAdmin = false, nick = "" } = {}) {
    const link = await checkLink(raw, { check: this.check });
    if (link.error) return { ok: false, message: link.error };
    if (this.busy) return { ok: false, message: "Already transcribing something; try again in a minute or two." };
    if (!isAdmin && !this.allow(nick)) return { ok: false, message: "Too many transcriptions this hour; try again later." };
    this.busy = true;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whisper-"));
    try {
      const text = await this.#transcribeFile(await this.#download(link.url, dir));
      if (!text) return { ok: true, message: "Transcribed, but no speech was found (music only, or silence)." };
      const clipped = text.length > this.maxChars ? text.slice(0, this.maxChars) + "\n[...cut]" : text;
      return { ok: true, message: `Transcript (local Whisper, may have mistakes):\n${clipped}\n(Summarize or react to it; don't paste long stretches, especially song lyrics.)` };
    } catch (e) {
      return { ok: false, message: `Couldn't transcribe that: ${e.message}.` };
    } finally {
      this.busy = false;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
}
