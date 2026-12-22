// Page titles for links people share. Safe by construction: http(s) on ports 80/443 only, every
// hostname resolved and checked against private, loopback, link-local and other internal ranges
// (including after each redirect), the socket pinned to the checked address, small size and time limits.
import dns from "node:dns/promises";
import net from "node:net";
import http from "node:http";
import https from "node:https";

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;
const SKIP_HOSTS = /(^|\.)(youtube\.com|youtu\.be)$/i; // handled by the YouTube helper

export function urlsIn(text) {
  return [...new Set(String(text ?? "").match(URL_RE) ?? [])].map((u) => {
    // punctuation after a link isn't part of it; a closing bracket is, when it has its opening one
    let x = u;
    for (;;) {
      const c = x.at(-1);
      if (/[.,!?;:'"]/.test(c) || (c === ")" && x.split(")").length > x.split("(").length) || (c === "]" && x.split("]").length > x.split("[").length)) x = x.slice(0, -1);
      else return x;
    }
  }).slice(0, 2);
}

function v4ToInt(ip) { return ip.split(".").reduce((a, b) => (a << 8) + Number(b), 0) >>> 0; }
const V4_BLOCK = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
].map(([a, bits]) => [v4ToInt(a), bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0]);

// the eight numbers of an IPv6 address, or null
function groups(ip) {
  let s = ip.replace(/%.*$/, "");
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (v4) s = s.slice(0, v4.index) + `${((+v4[1] << 8) | +v4[2]).toString(16)}:${((+v4[3] << 8) | +v4[4]).toString(16)}`;
  const [a, b] = s.split("::");
  const left = a ? a.split(":") : [], right = b ? b.split(":") : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  const n = all.map((x) => parseInt(x, 16));
  return n.length === 8 && n.every((x) => x >= 0 && x <= 0xffff) ? n : null;
}

export function isPublicIp(ip) {
  if (net.isIPv4(ip)) {
    const n = v4ToInt(ip);
    return !V4_BLOCK.some(([base, mask]) => ((n & mask) >>> 0) === ((base & mask) >>> 0));
  }
  if (net.isIPv6(ip)) {
    const s = ip.toLowerCase();
    // an IPv4 address dressed as IPv6, however it's written (::ffff:127.0.0.1, ::ffff:7f00:1, 0:0:0:0:0:ffff:...)
    const w = groups(s);
    if (!w) return false;
    if (w.slice(0, 5).every((x) => x === 0) && (w[5] === 0xffff || w[5] === 0)) return w[5] === 0xffff && isPublicIp([w[6] >> 8, w[6] & 255, w[7] >> 8, w[7] & 255].join("."));
    if (w[0] === 0x2002) return isPublicIp([w[1] >> 8, w[1] & 255, w[2] >> 8, w[2] & 255].join(".")); // 6to4
    if (s === "::" || s === "::1") return false;
    if (/^(fc|fd|fe8|fe9|fea|feb|ff)/.test(s)) return false; // unique local, link-local, multicast
    if (s.startsWith("64:ff9b:") || s.startsWith("2001:db8") || s.startsWith("100::")) return false;
    return true;
  }
  return false;
}

export async function checkedAddress(host) {
  if (net.isIP(host)) { if (!isPublicIp(host)) throw new Error("blocked address"); return { address: host, family: net.isIP(host) }; }
  if (/^(localhost|.*\.local|.*\.internal|.*\.localhost|.*\.lan|.*\.home)$/i.test(host)) throw new Error("blocked host");
  const addrs = await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => !isPublicIp(a.address))) throw new Error("blocked address");
  return addrs[0];
}

const codePoint = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " "); // (a made-up number would throw)
function decodeEntities(s) {
  const map = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "-", ndash: "-", hellip: "...", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"' };
  return String(s).replace(/&#(\d+);/g, (_, n) => codePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => codePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => map[n.toLowerCase()] ?? m);
}
const clean = (s, max) => decodeEntities(s).replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export function extractMeta(html) {
  // one tag at a time, each of a limited length, then its attributes (a page built to be slow to match can't be)
  const metas = new Map();
  for (const [, tag] of html.matchAll(/<meta\b((?:[^<>"']{0,300}(?:"[^"]{0,2000}"|'[^']{0,2000}')){0,20}[^<>"']{0,300})>/gi)) {
    const at = {};
    for (const m of tag.matchAll(/([a-z:-]{1,30})\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) at[m[1].toLowerCase()] ??= m[2] ?? m[3];
    const n = (at.property ?? at.name ?? "").toLowerCase();
    if (n && at.content != null && !metas.has(n)) metas.set(n, at.content);
  }
  const meta = (name) => metas.get(name);
  const t0 = html.search(/<title[\s>]/i), t1 = t0 < 0 ? -1 : html.indexOf(">", t0), t2 = t1 < 0 ? -1 : html.slice(t1, t1 + 5000).search(/<\/title/i);
  const title = meta("og:title") ?? (t2 > 0 ? html.slice(t1 + 1, t1 + t2) : undefined);
  const desc = meta("og:description") ?? meta("description");
  const site = meta("og:site_name");
  return { title: title ? clean(title, 160) : "", description: desc ? clean(desc, 220) : "", site: site ? clean(site, 60) : "" };
}

function fetchOnce(u, { timeoutMs, maxBytes, lookup }) {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(u, {
      method: "GET", timeout: timeoutMs, lookup, signal: AbortSignal.timeout(timeoutMs * 2), // (idle, and altogether)
      headers: { "User-Agent": "Mozilla/5.0 (compatible; link-title-bot)", Accept: "text/html,application/xhtml+xml", "Accept-Language": "en" },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.destroy();
        try { return resolve({ redirect: new URL(res.headers.location, u).toString() }); } catch { return reject(new Error("bad redirect")); }
      }
      const type = String(res.headers["content-type"] ?? "");
      if (res.statusCode >= 400) { res.destroy(); return reject(new Error(`HTTP ${res.statusCode}`)); }
      if (!/html|xml/i.test(type)) { res.destroy(); return resolve({ type, html: "" }); }
      let size = 0;
      const chunks = [];
      res.on("data", (c) => {
        size += c.length;
        chunks.push(c);
        if (size > maxBytes || /<\/head>/i.test(c.toString("latin1"))) res.destroy();
      });
      const done = () => resolve({ type, html: Buffer.concat(chunks).toString("utf8") });
      res.on("end", done);
      res.on("close", done);
      res.on("error", done);
    });
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.on("error", reject);
    req.end();
  });
}

export async function linkInfo(url, { timeoutMs = 5000, maxBytes = 300_000, maxRedirects = 3 } = {}) {
  let u;
  try { u = new URL(url); } catch { return null; }
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    const port = u.port || (u.protocol === "https:" ? "443" : "80");
    if (port !== "80" && port !== "443") return null;
    if (SKIP_HOSTS.test(u.hostname)) return null;
    const host = u.hostname.replace(/^\[|\]$/g, "");
    let addr;
    try { addr = await checkedAddress(host); } catch { return null; }
    // Pin the connection to the address we just checked (no second DNS lookup to rebind).
    const lookup = (_h, opts, cb) => (opts?.all ? cb(null, [{ address: addr.address, family: addr.family }]) : cb(null, addr.address, addr.family));
    let r;
    try { r = await fetchOnce(u, { timeoutMs, maxBytes, lookup }); } catch { return null; }
    if (r.redirect) { u = new URL(r.redirect); continue; }
    if (!r.html) return r.type ? { url: u.toString(), host: u.hostname, title: "", description: "", type: r.type.split(";")[0] } : null;
    const m = extractMeta(r.html);
    return { url: u.toString(), host: u.hostname, ...m };
  }
  return null;
}

export async function linkNote(nick, text, opts) {
  const urls = urlsIn(text).filter((x) => { try { return !SKIP_HOSTS.test(new URL(x).hostname); } catch { return false; } });
  if (!urls.length) return "";
  const infos = await Promise.all(urls.map((x) => linkInfo(x, opts).catch(() => null)));
  const parts = infos.map((i, k) => {
    if (!i) return null;
    if (!i.title) return i.type ? `${i.host}: a ${i.type} file` : null;
    opts?.onTitle?.(urls[k], i.site && !i.title.includes(i.site) ? `${i.title} (${i.site})` : i.title);
    const echo = i.description && i.title.toLowerCase().includes(i.description.slice(0, 40).toLowerCase());
    return `"${i.title}"${i.site && !i.title.includes(i.site) ? ` (${i.site})` : ` (${i.host})`}${i.description && !echo ? `: ${i.description}` : ""}`;
  }).filter(Boolean);
  return parts.length ? `[link] ${nick} shared: ${parts.join("; ")}` : "";
}
