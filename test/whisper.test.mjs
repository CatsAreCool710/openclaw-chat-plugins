// transcribe_audio: link checks, yt-dlp arguments, Whisper upload, limits and cleanup (all faked).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Whisper, checkLink } from "../packages/chat-links/lib/whisper.js";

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
let calls = [], posted = null, tmpSeen = null;
const execImpl = (bin, args, _o, cb) => {
  calls.push({ bin, args });
  const out = args[args.indexOf("-o") + 1];
  tmpSeen = path.dirname(out);
  if (args.at(-1).includes("long")) return cb(null, "[download] x does not pass filter (!is_live & duration <=? 5400), skipping ..", "");
  if (args.at(-1).includes("adult")) return cb(Object.assign(new Error("Command failed: yt-dlp ... --match-filter !is_live & duration <=? 5400 ..."), { code: 1 }), "", "ERROR: [youtube] x: Sign in to confirm your age. This video may be inappropriate for some users.");
  if (args.at(-1).includes("gone")) return cb(Object.assign(new Error("Command failed: yt-dlp !is_live"), { code: 1 }), "", "ERROR: [youtube] x: Video unavailable");
  if (args.at(-1).includes("nothing")) return cb(new Error("x"), "", "ERROR: Unsupported URL: https://nothing.example/");
  fs.writeFileSync(out.replace("%(ext)s", "m4a"), "fake audio");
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

console.log(fails ? `${fails} FAILED` : "all whisper tests passed");
process.exit(fails ? 1 : 0);
