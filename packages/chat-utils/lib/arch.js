// Arch Linux packages: the official repos (archlinux.org JSON API) and the AUR (RPC v5).
// Exact name first (plus its -git variant in the AUR); if nothing matches exactly, a short list of
// close matches. Public APIs, no keys; answers are cached for 10 minutes.

const OFFICIAL = "https://archlinux.org/packages/search/json/";
const AUR = "https://aur.archlinux.org/rpc/v5";
const UA = { "User-Agent": "chat-utils (OpenClaw IRC bot)", Accept: "application/json" };
const day = (x) => (x ? new Date(typeof x === "number" ? x * 1000 : x).toISOString().slice(0, 10) : "");
const list = (xs, n = 8) => (xs?.length ? xs.slice(0, n).join(", ") + (xs.length > n ? `, and ${xs.length - n} more` : "") : "");

export function describeOfficial(p) {
  const ver = `${p.epoch ? `${p.epoch}:` : ""}${p.pkgver}-${p.pkgrel}`;
  const parts = [`${p.pkgname} ${ver} is in Arch's ${p.repo} repo (${p.arch}), updated ${day(p.last_update)}: ${p.pkgdesc}`];
  if (p.flag_date) parts.push(`Flagged out of date since ${day(p.flag_date)}`);
  if (p.depends?.length) parts.push(`Depends on ${list(p.depends)}`);
  if (p.url) parts.push(`Upstream: ${p.url}`);
  parts.push(`Install: sudo pacman -S ${p.pkgname}`);
  return parts.join(". ") + ".";
}

export function describeAur(p) {
  const parts = [`${p.Name} ${p.Version} is in the AUR${p.Maintainer ? `, maintained by ${p.Maintainer}` : " (orphaned, no maintainer)"}, updated ${day(p.LastModified)}, ${p.NumVotes} vote${p.NumVotes === 1 ? "" : "s"}: ${p.Description ?? ""}`];
  if (p.OutOfDate) parts.push(`Flagged out of date since ${day(p.OutOfDate)}`);
  if (p.Depends?.length) parts.push(`Depends on ${list(p.Depends)}`);
  if (p.URL) parts.push(`Upstream: ${p.URL}`);
  parts.push("Not an official package: it's built from source with an AUR helper such as yay or paru");
  return parts.join(". ") + ".";
}

export class ArchPackages {
  constructor({ fetchImpl = globalThis.fetch, now = () => Date.now(), cacheMs = 10 * 60_000, timeoutMs = 15_000 } = {}) {
    Object.assign(this, { fetch: fetchImpl, now, cacheMs, timeoutMs });
    this.cache = new Map();
  }

  async #json(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    try {
      const res = await this.fetch(url, { headers: UA, signal: ctl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async lookup(name) {
    const q = String(name ?? "").trim().toLowerCase();
    if (!q) return { ok: false, message: "Which package?" };
    if (!/^[a-z0-9@._+-]{1,80}$/.test(q)) return { ok: false, message: "That doesn't look like a package name (letters, digits and @ . _ + - only)." };
    const hit = this.cache.get(q);
    if (hit && this.now() - hit.at < this.cacheMs) return hit.r;
    let official, aur;
    try {
      [official, aur] = await Promise.all([
        this.#json(`${OFFICIAL}?name=${encodeURIComponent(q)}`).then((d) => d.results ?? []),
        this.#json(`${AUR}/info?arg[]=${encodeURIComponent(q)}${q.endsWith("-git") ? "" : `&arg[]=${encodeURIComponent(`${q}-git`)}`}`).then((d) => d.results ?? []),
      ]);
    } catch (e) {
      return { ok: false, message: `Couldn't reach the Arch package servers right now (${e?.message ?? e}).` };
    }
    // the same package is listed once per architecture: keep one per repo
    const seen = new Set();
    official = official.filter((p) => !seen.has(`${p.repo}/${p.pkgname}`) && seen.add(`${p.repo}/${p.pkgname}`));
    let r;
    if (official.length || aur.length) {
      const lines = [...official.map(describeOfficial), ...aur.map(describeAur)];
      r = { ok: true, message: lines.join("\n") };
    } else {
      r = await this.#search(q);
    }
    this.cache.set(q, { at: this.now(), r });
    return r;
  }

  async #search(q) {
    let official = [], aur = [];
    try {
      [official, aur] = await Promise.all([
        this.#json(`${OFFICIAL}?q=${encodeURIComponent(q)}`).then((d) => d.results ?? []).catch(() => []),
        this.#json(`${AUR}/search/${encodeURIComponent(q)}?by=name-desc`).then((d) => d.results ?? []).catch(() => []),
      ]);
    } catch { /* both caught above */ }
    const seen = new Set();
    const off = official.filter((p) => !seen.has(p.pkgname) && seen.add(p.pkgname)).slice(0, 5)
      .map((p) => `${p.pkgname} ${p.pkgver}-${p.pkgrel} (${p.repo}): ${p.pkgdesc}`);
    const au = aur.sort((a, b) => (b.Popularity ?? 0) - (a.Popularity ?? 0) || (b.NumVotes ?? 0) - (a.NumVotes ?? 0)).slice(0, 5)
      .map((p) => `${p.Name} ${p.Version} (AUR): ${p.Description ?? ""}`);
    if (!off.length && !au.length) return { ok: true, message: `No Arch or AUR package called or matching "${q}".` };
    return { ok: true, message: `No package named exactly "${q}". Close matches:\n${[...off, ...au].join("\n")}` };
  }
}
