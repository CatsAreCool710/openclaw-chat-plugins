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
  return [...new Set(String(text ?? "").match(URL_RE) ?? [])].map((u) => u.replace(/[).,!?;:'"\]]+$/, "")).slice(0, 2);
}

function v4ToInt(ip) { return ip.split(".").reduce((a, b) => (a << 8) + Number(b), 0) >>> 0; }
const V4_BLOCK = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
].map(([a, bits]) => [v4ToInt(a), bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0]);

export function isPublicIp(ip) {
  if (net.isIPv4(ip)) {
    const n = v4ToInt(ip);
    return !V4_BLOCK.some(([base, mask]) => ((n & mask) >>> 0) === ((base & mask) >>> 0));
  }
  if (net.isIPv6(ip)) {
    const s = ip.toLowerCase();
    const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicIp(mapped[1]);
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

function decodeEntities(s) {
  const map = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "-", ndash: "-", hellip: "...", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"' };
  return String(s).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => map[n.toLowerCase()] ?? m);
}
const clean = (s, max) => decodeEntities(s).replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export function extractMeta(html) {
  const meta = (name) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`, "i"))?.[1]
    ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, "i"))?.[1];
  const title = meta("og:title") ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const desc = meta("og:description") ?? meta("description");
  const site = meta("og:site_name");
  return { title: title ? clean(title, 160) : "", description: desc ? clean(desc, 220) : "", site: site ? clean(site, 60) : "" };
}

function fetchOnce(u, { timeoutMs, maxBytes, lookup }) {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(u, {
      method: "GET", timeout: timeoutMs, lookup,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; link-title-bot)", Accept: "text/html,application/xhtml+xml", "Accept-Language": "en" },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve({ redirect: new URL(res.headers.location, u).toString() });
      }
      const type = String(res.headers["content-type"] ?? "");
      if (res.statusCode >= 400) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)); }
      if (!/html|xml/i.test(type)) { res.resume(); return resolve({ type, html: "" }); }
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
