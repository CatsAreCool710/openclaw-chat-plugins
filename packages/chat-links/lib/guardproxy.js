// A small proxy on this machine for yt-dlp: every connection it makes, redirects included, is checked
// here (public addresses and normal web ports only, pinned to the checked address), and everything
// together stops at a size limit, whether or not the server says how big the file is.
import http from "node:http";
import net from "node:net";
import { checkedAddress } from "./linkinfo.js";

export async function guardProxy({ maxBytes = 400 * 1024 * 1024, check = checkedAddress, ports = [80, 443] } = {}) {
  let bytes = 0;
  const state = { tooBig: false };
  const sockets = new Set();
  const track = (s) => { sockets.add(s); s.on("close", () => sockets.delete(s)); s.on("error", () => s.destroy()); return s; };
  const count = (s) => s.on("data", (c) => { bytes += c.length; if (bytes > maxBytes) { state.tooBig = true; for (const x of sockets) x.destroy(); } });
  const target = async (host, port) => {
    if (!ports.includes(Number(port))) throw new Error("blocked port");
    return (await check(String(host).replace(/^\[|\]$/g, ""))).address;
  };
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url);
      if (u.protocol !== "http:") throw new Error("blocked");
      const host = await target(u.hostname, u.port || 80);
      const headers = { ...req.headers };
      delete headers["proxy-connection"]; delete headers["proxy-authorization"];
      // (a socket of its own each time: a reused one would have its bytes counted again)
      const up = http.request({ agent: false, host, port: Number(u.port || 80), method: req.method, path: `${u.pathname}${u.search}`, headers: { ...headers, host: u.host } }, (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.on("error", () => res.destroy());
        r.pipe(res);
      });
      up.on("socket", (s) => { track(s); count(s); });
      up.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      res.on("close", () => up.destroy());
      req.pipe(up);
    } catch { if (!res.headersSent) res.writeHead(403); res.end(); }
  });
  server.on("connection", track);
  server.on("connect", async (req, client, head) => {
    client.on("error", () => client.destroy());
    try {
      const m = /^(.+):(\d+)$/.exec(req.url);
      if (!m) throw new Error("blocked");
      const host = await target(m[1], m[2]);
      const up = track(net.connect(Number(m[2]), host, () => { client.write("HTTP/1.1 200 OK\r\n\r\n"); if (head?.length) up.write(head); up.pipe(client); client.pipe(up); }));
      count(up);
      up.on("close", () => client.destroy());
      client.on("close", () => up.destroy());
    } catch { client.end("HTTP/1.1 403 Forbidden\r\n\r\n"); }
  });
  await new Promise((ok, no) => { server.once("error", no); server.listen(0, "127.0.0.1", ok); });
  return { url: `http://127.0.0.1:${server.address().port}`, state, close: () => { for (const s of sockets) s.destroy(); server.close(); } };
}
