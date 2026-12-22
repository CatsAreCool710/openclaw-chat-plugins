import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { YouTube, youtubeIds, canonicalUrl } from "../packages/chat-links/lib/links.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };

console.log("link detection");
ok(youtubeIds("look https://www.youtube.com/watch?v=cqW_srKrCwE lol")[0] === "cqW_srKrCwE", "watch URL");
ok(youtubeIds("https://youtu.be/jNQXAC9IVRw?t=3")[0] === "jNQXAC9IVRw", "youtu.be short link");
ok(youtubeIds("youtube.com/shorts/abcdefghijk")[0] === "abcdefghijk", "shorts without scheme");
ok(youtubeIds("https://m.youtube.com/watch?feature=share&v=cqW_srKrCwE")[0] === "cqW_srKrCwE", "v= not first param");
ok(youtubeIds("https://music.youtube.com/watch?v=cqW_srKrCwE").length === 1, "music.youtube");
ok(youtubeIds("https://evil.example/youtube.com/watch?v=cqW_srKrCwE").length === 1 &&
   canonicalUrl(youtubeIds("https://evil.example/youtube.com/watch?v=cqW_srKrCwE")[0]).startsWith("https://www.youtube.com/"),
   "odd hosts only ever yield a canonical youtube.com URL");
ok(youtubeIds("no links here, just youtube talk").length === 0, "plain text ignored");
ok(youtubeIds("https://youtu.be/short").length === 0, "bad id ignored");

console.log("oembed note");
let calls = [];
const fakeFetch = async (url) => {
  calls.push(url);
  if (url.includes("jNQXAC9IVRw")) return { ok: false, json: async () => ({}) };
  return { ok: true, json: async () => ({ title: "Introducing the \"F\" Word [HD]\n", author_name: "DomHK" }) };
};
const yt = new YouTube({ fetchImpl: fakeFetch, perUserPerHour: 2 });
let note = await yt.noteFor("alice", "Echo: watch https://www.youtube.com/watch?v=cqW_srKrCwE");
ok(note.includes('"Introducing the "F" Word [HD]" by DomHK') && note.startsWith("[link] alice shared YouTube"), "note has title and channel");
ok(calls[0].startsWith("https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DcqW_srKrCwE"), "only YouTube's oEmbed endpoint is called");
await yt.noteFor("bob", "again https://youtu.be/cqW_srKrCwE");
ok(calls.length === 1, "cached lookup");
note = await yt.noteFor("bob", "https://youtu.be/jNQXAC9IVRw");
ok(note.includes("title lookup failed"), "failed lookup still mentions the link");
ok((await yt.noteFor("bob", "nothing")) === "", "no link, no note");

console.log("transcript via CLI");
// (the stand-in program is a shell script, which only runs on Linux and the like)
if (process.platform === "win32") { console.log("  skipped on Windows"); console.log(fails ? `${fails} FAILED` : "all link tests passed"); process.exit(fails ? 1 : 0); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yt-"));
const bin = path.join(dir, "summarize");
fs.writeFileSync(bin, '#!/bin/sh\necho "ARGS:$1|$2|$3|$4"\necho "Transcript:"\necho "hello elephants"\n');
fs.chmodSync(bin, 0o755);
const yt2 = new YouTube({ fetchImpl: fakeFetch, summarizeBin: bin, perUserPerHour: 2 });
let r = await yt2.transcript("https://youtu.be/jNQXAC9IVRw; rm -rf /", { nick: "carol" });
ok(r.ok && r.message.includes("ARGS:https://www.youtube.com/watch?v=jNQXAC9IVRw|--extract|--youtube|auto"), "canonical URL passed as argument, junk dropped");
ok(r.message.includes("hello elephants") && !r.message.startsWith("No captions"), "transcript returned");
await yt2.transcript("jNQXAC9IVRw", { nick: "carol" });
ok(!(await yt2.transcript("jNQXAC9IVRw", { nick: "carol" })).ok, "per-user hourly limit");
ok((await yt2.transcript("jNQXAC9IVRw", { nick: "carol", isAdmin: true })).ok, "owners not limited");
ok(!(await yt2.transcript("https://example.com/video", { nick: "dave" })).ok, "non-YouTube rejected");
fs.writeFileSync(bin, '#!/bin/sh\necho "just a description"\n');
r = await yt2.transcript("jNQXAC9IVRw", { nick: "erin" });
ok(r.message.startsWith("No captions"), "flags when only the description came back");
fs.rmSync(dir, { recursive: true });

console.log(fails ? `${fails} FAILED` : "all links tests passed");
process.exit(fails ? 1 : 0);
