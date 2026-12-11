// xkcd: transcript from explainxkcd's wikitext, the picture, and what the bot is told.
import { Xkcd, transcriptFrom } from "../packages/chat-utils/lib/xkcd.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };

const WIKI = `{{comic
| number    = 1663
| title     = Garden
}}
==Explanation==
This is an [[interactive comic]] where lamps grow a garden.
==Transcript==
{{incomplete transcript|Don't remove this notice too soon.}}
:[A piece of bare landscape. A [[Luxo Jr.|desk lamp]] hovers above it.]
:Ponytail: ''Relax.''
<!-- hidden note -->
{{comic discussion}}
[[Category:Interactive comics]]`;

console.log("transcript");
{
  const t = transcriptFrom(WIKI);
  ok(t === "[A piece of bare landscape. A desk lamp hovers above it.]\nPonytail: Relax.", JSON.stringify(t));
  ok(transcriptFrom("no transcript here") === "", "none");
}

console.log("a comic");
{
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const calls = [];
  const res = (body, type = "application/json", status = 200) => ({ ok: status < 400, status, headers: { get: () => type },
    json: async () => body, arrayBuffer: async () => png.buffer.slice(png.byteOffset, png.byteOffset + png.length) });
  const fetch = async (url) => {
    calls.push(url);
    if (url === "https://xkcd.com/info.0.json") return res({ num: 3000 });
    if (/xkcd\.com\/1663\/info/.test(url)) return res({ num: 1663, safe_title: "Garden", year: "2016", alt: "Relax.", img: "https://imgs.xkcd.com/comics/garden.png",
      transcript: "[[A figure stands at a podium.]] (another comic's)" });
    if (/explainxkcd/.test(url)) return res({ parse: { wikitext: { "*": WIKI } } });
    if (/imgs\.xkcd\.com/.test(url)) return res(null, "image/png");
    return res(null, "text/plain", 404);
  };
  const X = new Xkcd({ fetch, rand: () => 0.5 });
  const r = await X.comic("1663");
  ok(r.ok && r.title === "Garden" && r.alt === "Relax." && r.kind === "interactive" && r.image?.mimeType === "image/png", "details, kind and picture");
  ok(/desk lamp/.test(r.transcript) && !/podium/.test(r.transcript), "explainxkcd's transcript, never xkcd's own");
  const c = Xkcd.content(r);
  ok(c.length === 2 && c[1].type === "image" && /without being asked/.test(c[0].text) && /Alt text, exactly: "Relax\."/.test(c[0].text) && /interactive comic/.test(c[0].text), "the bot sees the picture and is told to describe it");
  ok(!(await X.comic("404")).ok && !(await X.comic("99999")).ok, "404 and out of range");
  const rr = await X.comic();
  ok(rr.ok === false || rr.num === 1501, "random picks within range");
  ok(calls.filter((u) => u === "https://xkcd.com/info.0.json").length === 1, "the latest number is cached");
}

console.log("described by a vision model");
{
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  let asked = 0, sent = null;
  const res = (body, type = "application/json") => ({ ok: true, status: 200, headers: { get: () => type }, json: async () => body,
    arrayBuffer: async () => png.buffer.slice(png.byteOffset, png.byteOffset + png.length) });
  const fetch = async (url, o) => {
    if (url === "https://xkcd.com/info.0.json") return res({ num: 3000 });
    if (/xkcd\.com\/1663\/info/.test(url)) return res({ num: 1663, safe_title: "Garden", year: "2016", alt: "Relax.", img: "https://imgs.xkcd.com/comics/garden.png" });
    if (/explainxkcd/.test(url)) return res({ parse: { wikitext: { "*": WIKI } } });
    if (/imgs\.xkcd\.com/.test(url)) return res(null, "image/png");
    if (/chat\/completions/.test(url)) { asked++; sent = JSON.parse(o.body); return res({ choices: [{ message: { content: "A lamp floats over\n bare ground." } }] }); }
  };
  const X = new Xkcd({ fetch, vision: { model: "m", apiKey: "k" } });
  const r = await X.comic("1663");
  const c = Xkcd.content(r);
  ok(asked === 1 && sent.model === "m" && /image\/png;base64/.test(JSON.stringify(sent)), "the picture goes to the vision model");
  ok(c.length === 1 && /A lamp floats over bare ground\./.test(c[0].text) && /three IRC lines/.test(c[0].text), "the bot gets words, not the image");
  await X.comic("1663");
  ok(asked === 1, "described once per comic");
  const N = new Xkcd({ fetch, vision: { model: "m" } }); // no key: the image goes to the bot
  ok(Xkcd.content(await N.comic("1663")).some((x) => x.type === "image"), "without a key the bot sees it itself");
}

if (process.env.XKCD_LIVE) {
  console.log("live");
  const r = await new Xkcd().comic(process.env.XKCD_LIVE);
  ok(r.ok && r.image && r.transcript.length > 20, `live ${r.num} "${r.title}": transcript ${r.transcript.length} chars, image ${r.image?.mimeType} ${r.image?.data.length}; ${r.transcript.slice(0, 120)}`);
}
console.log(fails ? `${fails} FAILED` : "all xkcd tests passed");
process.exit(fails ? 1 : 0);
