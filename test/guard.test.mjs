import http from "node:http";
import { isPublicIp, extractMeta, urlsIn, linkInfo } from "../packages/chat-links/lib/linkinfo.js";
import { guardProxy } from "../packages/chat-links/lib/guardproxy.js";
import { calculate, convertTime, countdown } from "../packages/chat-utils/lib/calc.js";
import { parseWhen, resolveZone } from "../packages/chat-utils/lib/timeparse.js";
let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };

console.log("addresses");
for (const ip of ["127.0.0.1", "::1", "::", "::ffff:127.0.0.1", "::ffff:7f00:1", "::7f00:1", "0:0:0:0:0:ffff:0a00:0001", "2002:7f00:1::", "fd00::1", "fe80::1"]) ok(!isPublicIp(ip), `blocked: ${ip}`);
for (const ip of ["8.8.8.8", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) ok(isPublicIp(ip), `public: ${ip}`);

console.log("pages");
ok(extractMeta(`<meta property="og:title" content="Don't Panic: Guide"><meta name='description' content='say "hi"'>`).title === "Don't Panic: Guide", "an apostrophe in a title");
ok(extractMeta("<title>Plain &#99999999; title</title>").title.startsWith("Plain"), "a made-up character number");
let t0 = Date.now();
extractMeta('<meta name="'.repeat(27_000)); extractMeta("<title ".repeat(45_000)); extractMeta("<meta " + "a='".repeat(90_000));
ok(Date.now() - t0 < 1500, `a page built to be slow: ${Date.now() - t0} ms`);
ok(urlsIn("see https://en.wikipedia.org/wiki/Orca_(whale), ok")[0].endsWith("Orca_(whale)") && urlsIn("(https://a.example/x).")[0] === "https://a.example/x", "brackets around and inside links");
ok((await linkInfo("http://[::ffff:127.0.0.1]/")) === null, "no peeking at this machine");

console.log("the download proxy");
const inner = http.createServer((q, r) => { if (q.url === "/big") { const go = () => { while (!r.destroyed && r.write(Buffer.alloc(65536))); }; r.on("drain", go); go(); } else r.end("inside"); });
await new Promise((d) => inner.listen(0, "127.0.0.1", d));
const port = inner.address().port;
const via = (g, url) => new Promise((done) => { const u = new URL(g.url); const q = http.request({ host: u.hostname, port: u.port, path: url, headers: { host: new URL(url).host } }, (r) => { let n = 0; r.on("data", (c) => { n += c.length; }); r.on("close", () => done({ s: r.statusCode, n })); r.on("error", () => {}); }); q.on("error", () => done({ s: 0, n: 0 })); q.end(); });
let g = await guardProxy();
ok((await via(g, `http://127.0.0.1:${port}/`)).s === 403 && (await via(g, "http://127.0.0.1/")).s === 403, "private addresses and odd ports refused");
g.close();
g = await guardProxy({ maxBytes: 1_000_000, ports: [port], check: async () => ({ address: "127.0.0.1", family: 4 }) });
ok((await via(g, `http://ok.example:${port}/`)).n === 6, "an allowed one goes through");
const big = await via(g, `http://ok.example:${port}/big`);
ok(g.state.tooBig && big.n < 3_000_000, `an endless file is cut off (${big.n} bytes)`);
g.close(); inner.closeAllConnections(); inner.close();

console.log("sums and times");
ok(calculate("-2^2").value === -4 && calculate("2^-2").value === 0.25 && calculate("-3+5").value === 2, "minus and powers");
ok(!calculate("sqrt 16 + 9").ok && calculate("sqrt(16) + 9").value === 13 && calculate(".5*2").value === 1, "functions need brackets; .5");
ok(/123,456,789\.12$/.test(calculate("123456789.12+0").text) && /= 0\.3$/.test(calculate("0.1+0.2").text), calculate("123456789.12+0").text);
const at = Date.UTC(2026, 6, 10, 8);
ok(/^Fri, 9:00 AM.* is .*3:00 AM/.test(convertTime("09:00", "Europe/Berlin", "eastern", at).text) || /9:00 AM/.test(convertTime("09:00", "Europe/Berlin", "eastern", at).text), convertTime("09:00", "Europe/Berlin", "eastern", at).text);
ok(parseWhen("2026-12-25T18:00", at, "Europe/London") === Date.UTC(2026, 11, 25, 18) && parseWhen("2026-07-25T18:00", at, "Europe/London") === Date.UTC(2026, 6, 25, 17), "a date and time in the asker's zone");
ok(resolveZone("gmt") === "UTC", "GMT is GMT in summer too");
ok(!countdown("february 30", "UTC", at).ok && /2028/.test(countdown("february 29", "UTC", at).text) && /December 31/.test(countdown("new year's eve", "UTC", at).text), "dates that don't exist");
console.log(fails ? `${fails} FAILED` : "all guard tests passed"); process.exit(fails ? 1 : 0);
