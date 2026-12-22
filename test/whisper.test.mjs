// transcribe_audio: link checks, yt-dlp arguments, Whisper upload, limits and cleanup (all faked).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Whisper, checkLink, looksLikeSong, toSeconds } from "../packages/chat-links/lib/whisper.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
const publicOnly = async (host) => { if (/^(127\.|10\.|localhost|192\.168\.)/.test(host) || host === "::1") throw new Error("blocked"); };

console.log("link checks");
ok((await checkLink("https://pod.example/ep1.mp3", { check: publicOnly })).url === "https://pod.example/ep1.mp3", "public https link accepted");
ok((await checkLink("file:///etc/passwd", { check: publicOnly })).error, "file: refused");
ok((await checkLink("http://127.0.0.1:8000/v3", { check: publicOnly })).error, "local port refused");
ok((await checkLink("http://localhost/x", { check: publicOnly })).error, "localhost refused");
ok((await checkLink("http://[::1]/x", { check: publicOnly })).error, "IPv6 loopback refused");
ok((await checkLink("https://u:p@pod.example/", { check: publicOnly })).error, "logins in links refused");
ok((await checkLink("--exec=rm", { check: publicOnly })).error, "options aren't links");

console.log("transcribing");
let calls = [], posted = null, tmpSeen = null, demucsRan = false, info = null, spoken = false, sampled = false, niced = false;
const execImpl = (bin, args, _o, cb) => {
  // ffmpeg (the clip or the smaller upload) and Demucs: fake outputs
  if (bin === "ffmpeg" && args.includes("volumedetect")) { const f = args[args.indexOf("-i") + 1]; const db = f.endsWith("no_vocals.mp3") ? (spoken ? -60 : -18) : -20; return cb(null, "", `[Parsed_volumedetect_0] mean_volume: ${db} dB`); }
  if (bin === "ffmpeg") { if (args.at(-1) !== "-") fs.writeFileSync(args.at(-1), "fake small"); return cb(null, "", ""); }
  if (args.includes("demucs")) { const o = path.join(args[args.indexOf("-o") + 1], "htdemucs", "audio"); fs.mkdirSync(o, { recursive: true }); fs.writeFileSync(path.join(o, "vocals.mp3"), "voc"); fs.writeFileSync(path.join(o, "no_vocals.mp3"), "band");
    if (!args.at(-1).includes("sample")) demucsRan = true; else sampled = true; niced = bin === "nice"; return cb(null, "", ""); }
  calls.push({ bin, args });
  const out = args[args.indexOf("-o") + 1];
  tmpSeen = path.dirname(out);
  if (args.at(-1).includes("long")) return cb(null, "[download] x does not pass filter (!is_live & duration <=? 5400), skipping ..", "");
  if (args.at(-1).includes("adult")) return cb(Object.assign(new Error("Command failed: yt-dlp ... --match-filter !is_live & duration <=? 5400 ..."), { code: 1 }), "", "ERROR: [youtube] x: Sign in to confirm your age. This video may be inappropriate for some users.");
  if (args.at(-1).includes("gone")) return cb(Object.assign(new Error("Command failed: yt-dlp !is_live"), { code: 1 }), "", "ERROR: [youtube] x: Video unavailable");
  if (args.at(-1).includes("nothing")) return cb(new Error("x"), "", "ERROR: Unsupported URL: https://nothing.example/");
  fs.writeFileSync(out.replace("%(ext)s", "m4a"), "fake audio");
  if (info) fs.writeFileSync(out.replace("%(ext)s", "info.json"), JSON.stringify(info));
  cb(null, "", "");
};
let reply = { ok: true, json: async () => ({ text: " Hello and welcome to the show. " }) };
const fetchImpl = async (url, opts) => { posted = { url, form: opts.body }; return typeof reply === "function" ? reply() : reply; };
let t = 0;
const W = new Whisper({ execImpl, fetchImpl, check: publicOnly, now: () => t, perUserPerHour: 2, baseUrl: "http://127.0.0.1:8002" });
let r = await W.transcribe("https://pod.example/ep1", { nick: "amy" });
ok(r.ok && r.message.includes("Hello and welcome to the show.") && r.message.startsWith("Transcript (local Whisper"), "transcript returned, trimmed");
ok(calls[0].bin === "yt-dlp" && calls[0].args.at(-2) === "--" && calls[0].args.at(-1) === "https://pod.example/ep1", "URL passed after --, never as an option");
ok(calls[0].args.includes("--no-playlist") && calls[0].args.join(" ").includes("!is_live & duration <=? 5400"), "single item, 90-minute limit");
ok(posted.url === "http://127.0.0.1:8002/v1/audio/transcriptions" && posted.form.get("model").includes("whisper") && posted.form.get("file").size === 10, "audio file uploaded to local Whisper");
ok(!fs.existsSync(tmpSeen), "temporary audio deleted");
ok((await W.transcribe("https://pod.example/long", { nick: "amy" })).message.includes("longer than 90 minutes"), "too long explained");
ok(!fs.existsSync(tmpSeen), "deleted after a failure too");
r = await W.transcribe("https://pod.example/adult", { isAdmin: true });
ok(r.message.includes("age-restricted") && !r.message.includes("live"), `age-restricted explained, not blamed on the length filter: ${r.message}`);
ok((await W.transcribe("https://pod.example/gone", { isAdmin: true })).message.includes("unavailable"), "removed videos explained");
ok((await W.transcribe("https://pod.example/ep2", { nick: "amy" })).message.includes("Too many"), "per-person hourly limit");
ok((await W.transcribe("https://pod.example/ep2", { nick: "boss", isAdmin: true })).ok, "owners aren't limited");
t += 3_600_001;
ok((await W.transcribe("https://nothing.example/", { nick: "amy" })).message.includes("no audio or video"), "unsupported page explained");
reply = { ok: false, status: 500, json: async () => ({}) };
ok((await W.transcribe("https://pod.example/ep3", { nick: "carl" })).message.includes("speech server said 500"), "server error explained");
reply = () => { throw new TypeError("fetch failed"); };
ok((await W.transcribe("https://pod.example/ep3", { nick: "carl" })).message.includes("isn't reachable"), "server down explained");
reply = { ok: true, json: async () => ({ text: "   " }) };
ok((await W.transcribe("https://pod.example/music", { nick: "dana" })).message.includes("no speech"), "music only: says so");
reply = { ok: true, json: async () => ({ text: "word ".repeat(3000) }) };
ok((await W.transcribe("https://pod.example/talk", { nick: "erin" })).message.includes("[...cut]"), "long transcripts clipped");
const n = calls.length;
ok((await W.transcribe("http://10.0.0.5/a.mp3", { nick: "erin" })).message.includes("isn't a public") && calls.length === n, "private address never downloaded");
W.busy = true;
ok((await W.transcribe("https://pod.example/x", { nick: "zed" })).message.includes("Already transcribing"), "one at a time");

console.log("songs and the cloud listener");
ok(looksLikeSong({ track: "13 Jack O' Lanterns", artist: "Murderland", duration: 123 }), "a track and artist is a song");
ok(looksLikeSong({ categories: ["Music"], duration: 200 }) && !looksLikeSong({ categories: ["Music"], duration: 3600 }), "the Music category, song-length");
ok(!looksLikeSong({ categories: ["Education"], duration: 200 }) && !looksLikeSong(null), "a talk isn't");
ok(toSeconds("1:20") === 80 && toSeconds("1:02:03") === 3723 && toSeconds("45") === 45 && toSeconds("soon") === null, "times read");
let cloud = [];
const cfetch = async (url, opts) => {
  if (url.includes("openrouter")) { const b = JSON.parse(opts.body); cloud.push({ url, b, auth: opts.headers.authorization });
    return typeof creply === "function" ? creply() : creply; }
  posted = { url, form: opts.body }; return { ok: true, json: async () => ({ text: "whisper heard this" }) };
};
let creply = { ok: true, json: async () => ({ choices: [{ message: { content: "[0:05] Thirteen jack o' lanterns" } }] }) };
const tdir = fs.mkdtempSync(path.join(os.tmpdir(), "tr-"));
const C = new Whisper({ execImpl, fetchImpl: cfetch, check: publicOnly, cloudKey: "sk-test", demucsPython: "/venv/bin/python", transcriptDir: tdir, transcriptUrl: "https://site.example/transcripts/" });
info = { title: "13 Jack O' Lanterns", track: "13 Jack O' Lanterns", artist: "Murderland", categories: ["Music"], duration: 123 };
demucsRan = false;
r = await C.transcribe("https://www.youtube.com/watch?v=song1", { isAdmin: true });
ok(r.ok && r.song && demucsRan && /^Full transcript \(give people this link\): https:\/\/site\.example\/transcripts\/[A-Za-z0-9_-]{12}\nSung words \(google\/gemini-4-carbon; vocals separated from the music/.test(r.message), "a song: vocals first, then the cloud: " + r.message.split("\n")[0]);
ok(sampled && niced, "a sample checked for music first, Demucs niced");
ok(/Never paste the lyrics\.\) Always put the full-transcript link in your reply/.test(r.message), "and told not to paste the lyrics, but give the link");
const saved = JSON.parse(fs.readFileSync(path.join(tdir, r.link.split("/").pop() + ".json"), "utf8"));
ok(saved.text.includes("Thirteen jack") && saved.song && saved.artist === "Murderland" && saved.url.includes("song1"), "the full transcript saved for the page");
fs.utimesSync(path.join(tdir, saved.id + ".json"), new Date(Date.now() - 40 * 86_400_000), new Date(Date.now() - 40 * 86_400_000));
const c0 = cloud[0];
ok(c0.auth === "Bearer sk-test" && c0.b.model === "google/gemini-4-carbon" && c0.b.messages[0].content[1].input_audio.format === "mp3", "audio sent to the cloud model");
ok(/isolated vocal track of a song, "13 Jack O' Lanterns" by Murderland/.test(c0.b.messages[0].content[0].text), "with the title and artist as a hint");
info = { title: "Do It for Your Mama", track: "Do It for Your Mama", artist: "A Comedian", categories: ["Music"], duration: 324 };
spoken = true; demucsRan = false;
r = await C.transcribe("https://www.youtube.com/watch?v=sketch", { isAdmin: true });
ok(r.ok && !r.song && !demucsRan && /treated as speech/.test(r.message) && /verbatim/.test(cloud.at(-1).b.messages[0].content[0].text) && cloud.at(-1).b.model === "google/gemini-3.1-pro-preview",
  "filed as music but only a voice: transcribed as speech, no full separation: " + r.message.split("\n")[1]);
spoken = false;
info = { title: "A talk", categories: ["Education"], duration: 600 };
demucsRan = false;
r = await C.transcribe("https://pod.example/talk2", { isAdmin: true });
ok(r.ok && !r.song && !demucsRan && /\nTranscript \(google\/gemini-3\.1-pro-preview; may have mistakes/.test(r.message) && cloud.at(-1).b.model === "google/gemini-3.1-pro-preview" && /verbatim/.test(cloud.at(-1).b.messages[0].content[0].text), "speech: straight to the cloud, no separating: " + r.message.split("\n")[0]);
r = await C.transcribe("https://pod.example/talk2", { isAdmin: true, song: true, from: "1:20", to: "1:45" });
ok(demucsRan && /\nSung words from 1:20 to 1:45/.test(r.message), "song: true and a clip: " + r.message.split("\n")[0]);
creply = { ok: false, status: 502, json: async () => ({}) };
r = await C.transcribe("https://pod.example/talk3", { isAdmin: true });
ok(r.ok && /local Whisper; the cloud model said 502, so local Whisper listened instead/.test(r.message) && r.message.includes("whisper heard this"), "the cloud fails: local Whisper takes over: " + r.message.split("\n")[0]);
info = { title: "Long", categories: ["Education"], duration: 3 * 3600 };
cloud = [];
creply = { ok: true, json: async () => ({ choices: [{ message: { content: "cloud" } }] }) };
r = await C.transcribe("https://pod.example/long2", { isAdmin: true });
ok(!cloud.length, "too long for the cloud: local Whisper (no upload)");
info = null;
ok(!fs.existsSync(path.join(tdir, saved.id + ".json")), "transcripts older than 30 days cleared");
fs.rmSync(tdir, { recursive: true, force: true });

console.log(fails ? `${fails} FAILED` : "all whisper tests passed");
process.exit(fails ? 1 : 0);
