// "What's new in NVDA?" from GitHub, a GitLab or a Gitea/Forgejo server. Public APIs, no
// keys; cached for 10 minutes. Two channels:
//   stable (default): the newest stable release or tag, and what changed since the stable one before it
//   dev: the newest pre-release (beta, RC...) if it's ahead of stable, and the commits on the default
//        branch since the last stable release, i.e. what isn't released yet

const UA = { "User-Agent": "chat-utils (OpenClaw IRC bot)", Accept: "application/json" };

// name -> where it lives (built in; add your own with the projects option). "owner/repo" means a
// GitHub project, and with a Gitea server configured, any repo of its owner is found by name.
export const PROJECTS = {
  nvda: { host: "github", repo: "nvaccess/nvda", title: "NVDA" },
  orca: { host: "gitlab", base: "https://gitlab.gnome.org", repo: "GNOME/orca", title: "Orca" },
  "espeak-ng": { host: "github", repo: "espeak-ng/espeak-ng", title: "eSpeak NG" },
  brltty: { host: "github", repo: "brltty/brltty", title: "BRLTTY" },
  "speech-dispatcher": { host: "github", repo: "brailcom/speechd", title: "Speech Dispatcher" },
  liblouis: { host: "github", repo: "liblouis/liblouis", title: "liblouis" },
  rhvoice: { host: "github", repo: "RHVoice/RHVoice", title: "RHVoice" },
  piper: { host: "github", repo: "OHF-Voice/piper1-gpl", title: "Piper" },
  irssi: { host: "github", repo: "irssi/irssi", title: "irssi" },
  i3: { host: "github", repo: "i3/i3", title: "i3" },
  emacspeak: { host: "github", repo: "tvraman/emacspeak", title: "Emacspeak" },
  tdsr: { host: "github", repo: "tspivey/tdsr", title: "TDSR" },
};
const ALIASES = { espeak: "espeak-ng", speechd: "speech-dispatcher", "speech dispatcher": "speech-dispatcher", louis: "liblouis",
  i3wm: "i3", "nv access": "nvda" };

const enc = encodeURIComponent;
const day = (x) => (x ? String(x).slice(0, 10) : "");
const firstLine = (m) => {
  const s = String(m ?? "").split("\n")[0].trim().replace(/\s+/g, " ");
  return s.length <= 110 ? s : `${s.slice(0, 110).replace(/\s+\S*$/, "")}…`;
};
const isMerge = (m) => /^Merge\b/i.test(m);
// automated commits say nothing about what changed for users
const isBot = (c) => /\[bot\]$|^GitHub Actions$|^Weblate\b/i.test(c.who ?? "") || /^Translated using Weblate|^Update .*\.(xliff|po|pot)$|^Update(d)? (the )?[\w() -]+ translations?\b/i.test(firstLine(c.msg));
const ago = (iso, now) => {
  const d = Math.floor((now - Date.parse(iso)) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// pre-release tags: 51.beta, 2026.4rc1, v2.0-alpha.3, 1.0-dev... ("rc" right after a digit counts)
const PRE = /(?<![a-z])(?:alpha|beta|rc|dev|pre|preview|snapshot|nightly)/i;
export const isPre = (tag) => PRE.test(String(tag ?? ""));
// version numbers without the pre-release part: release-2026.3.2rc1 -> [2026, 3, 2]
const verKey = (tag) => (String(tag ?? "").split(PRE)[0].match(/\d+/g) ?? []).map(Number);
const cmpVer = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? -1) - (b[i] ?? -1);
    if (d) return d;
  }
  return 0;
};
const byDate = (a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0);
// a release body that's only links (NVDA) or a name (Orca) isn't worth sending people to; a link to
// the release notes or blog post is
const notesLink = (body, page) => {
  const m = String(body ?? "").match(/\[[^\]]*(?:blog|notes|changes|changelog|highlights|what's new|announcement)[^\]]*\]\((https?:\/\/[^)\s]+)\)/i);
  return m ? m[1] : String(body ?? "").trim().length > 200 ? page : null;
};

export class ProjectNews {
  // gitea: { url, owner } a Gitea/Forgejo server whose owner's repos are found by name; projects and
  // aliases: more names on top of the built-in ones ({ name: { host: "github"|"gitlab"|"gitea", repo, title, base? } }).
  constructor({ fetchImpl = globalThis.fetch, now = () => Date.now(), cacheMs = 10 * 60_000, timeoutMs = 15_000, gitea = null, projects = {}, aliases = {} } = {}) {
    Object.assign(this, { fetch: fetchImpl, now, cacheMs, timeoutMs });
    this.gitea = gitea?.url ? { url: String(gitea.url).replace(/\/+$/, ""), owner: String(gitea.owner ?? "") } : null;
    this.projects = { ...PROJECTS, ...Object.fromEntries(Object.entries(projects ?? {}).map(([k, v]) => [k.toLowerCase(), { title: k, ...v }])) };
    this.aliases = { ...ALIASES, ...Object.fromEntries(Object.entries(aliases ?? {}).map(([k, v]) => [k.toLowerCase(), String(v).toLowerCase()])) };
    this.cache = new Map();
  }

  async #json(url, headers = {}) {
    return (await this.#get(url, headers))?.data ?? null;
  }

  // { data, total? } where total comes from a paged list's X-Total-Count header
  async #get(url, headers = {}) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    try {
      const res = await this.fetch(url, { headers: { ...UA, ...headers }, signal: ctl.signal });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers?.get?.("x-total-count"));
      return { data: await res.json(), total: Number.isFinite(total) && res.headers?.get?.("x-total-count") != null ? total : undefined };
    } finally {
      clearTimeout(timer);
    }
  }

  // project name -> { host, repo, title, base? } or null
  async resolve(name) {
    const raw = String(name ?? "").trim();
    const key = raw.toLowerCase().replace(/\s+/g, " ");
    const known = this.projects[this.aliases[key] ?? key];
    if (known) return known;
    if (/^[\w.-]+\/[\w.-]+$/.test(raw)) {
      const own = this.gitea?.owner && raw.toLowerCase().startsWith(`${this.gitea.owner.toLowerCase()}/`);
      return own ? { host: "gitea", repo: raw, title: raw.slice(this.gitea.owner.length + 1) } : { host: "github", repo: raw, title: raw };
    }
    if (!this.gitea || !/^[\w .-]{1,60}$/.test(raw)) return null;
    // any of the Gitea owner's repos, by name
    const found = await this.#json(`${this.gitea.url}/api/v1/repos/search?q=${enc(raw)}&limit=20`).catch(() => null);
    const repo = (found?.data ?? []).find((r) => r.name.toLowerCase() === key.replace(/ /g, "-") && (!this.gitea.owner || r.owner?.login === this.gitea.owner));
    return repo ? { host: "gitea", repo: repo.full_name, title: repo.name } : null;
  }

  // Each host gives: { url, branch, versions: [{ tag, name, date?, pre, release, notes? }],
  //   compare(fromTag, toRef) -> { total, commits } | null, recent(n) -> commits }

  async #gitea(p) {
    const base = `${p.base || this.gitea?.url}/api/v1/repos/${p.repo}`;
    const [info, rels, tags] = await Promise.all([this.#json(base), this.#json(`${base}/releases?limit=20`), this.#json(`${base}/tags?limit=30`)]);
    if (!info) return null;
    const relBy = new Map((rels ?? []).filter((r) => !r.draft).map((r) => [r.tag_name, r]));
    const versions = (tags ?? []).map((t) => {
      const r = relBy.get(t.name);
      return { tag: t.name, name: r?.name || t.name, date: r?.published_at || t.commit?.created, pre: !!r?.prerelease || isPre(t.name), release: !!r, notes: r ? notesLink(r.body, r.html_url) : null };
    });
    for (const [tag, r] of relBy) {
      if (!versions.some((v) => v.tag === tag)) versions.push({ tag, name: r.name || tag, date: r.published_at, pre: !!r.prerelease || isPre(tag), release: true, notes: notesLink(r.body, r.html_url) });
    }
    const map = (c) => ({ date: c.commit?.author?.date, who: c.commit?.author?.name, msg: c.commit?.message });
    const branch = info.default_branch || "main";
    return {
      url: `${p.base || this.gitea?.url}/${p.repo}`, branch, versions,
      // Gitea's compare endpoint builds the whole diff (13 s for 60 commits); the commits list with
      // "not" gives the same commits, newest first, without it
      compare: async (a, b, n = 10) => {
        const d = await this.#get(`${base}/commits?sha=${enc(b)}&not=${enc(a)}&limit=${n + 15}&stat=false&verification=false&files=false`);
        return d && { total: d.total ?? d.data?.length ?? 0, commits: (d.data ?? []).map(map) };
      },
      recent: async (n) => ((await this.#json(`${base}/commits?sha=${enc(branch)}&limit=${n + 5}&stat=false&verification=false&files=false`)) ?? []).map(map),
    };
  }

  async #github(p) {
    const h = { Accept: "application/vnd.github+json" };
    const base = `https://api.github.com/repos/${p.repo}`;
    const [info, rels] = await Promise.all([this.#json(base, h), this.#json(`${base}/releases?per_page=20`, h)]);
    if (!info) return null;
    let versions = (rels ?? []).filter((r) => !r.draft).map((r) => ({ tag: r.tag_name, name: r.name || r.tag_name, date: r.published_at,
      pre: !!r.prerelease || isPre(r.tag_name), release: true, notes: notesLink(r.body, r.html_url) }));
    if (!versions.length) {
      // tags only; GitHub doesn't say when they were made
      versions = ((await this.#json(`${base}/tags?per_page=30`, h).catch(() => null)) ?? []).map((t) => ({ tag: t.name, name: t.name, pre: isPre(t.name), release: false }));
    }
    const map = (c) => ({ date: c.commit?.author?.date, who: c.commit?.author?.name, msg: c.commit?.message });
    const branch = info.default_branch || "main";
    return {
      url: `https://github.com/${p.repo}`, branch, versions,
      compare: async (a, b) => {
        // oldest first, 100 a page: the newest are on the last page or two
        const u = `${base}/compare/${enc(a)}...${enc(b)}`;
        const d = await this.#json(`${u}?per_page=100`, h);
        if (!d) return null;
        const total = d.total_commits ?? d.commits?.length ?? 0;
        let list = d.commits ?? [];
        if (total > list.length) {
          const last = Math.ceil(total / 100);
          const pages = await Promise.all([last - 1, last].filter((pg) => pg >= 1).map((pg) => (pg === 1 ? d : this.#json(`${u}?per_page=100&page=${pg}`, h))));
          list = pages.flatMap((x) => x?.commits ?? []);
        }
        return { total, commits: list.map(map) };
      },
      recent: async (n) => ((await this.#json(`${base}/commits?sha=${enc(branch)}&per_page=${n + 5}`, h)) ?? []).map(map),
    };
  }

  async #gitlab(p) {
    const base = `${p.base}/api/v4/projects/${enc(p.repo)}`;
    const [info, rels, tags] = await Promise.all([this.#json(base), this.#json(`${base}/releases?per_page=20`), this.#json(`${base}/repository/tags?per_page=30`)]);
    if (!info) return null;
    const relBy = new Map((rels ?? []).map((r) => [r.tag_name, r]));
    const versions = (tags ?? []).map((t) => {
      const r = relBy.get(t.name);
      return { tag: t.name, name: t.name, date: r?.released_at || t.commit?.created_at, pre: isPre(t.name), release: !!r, notes: r ? notesLink(r.description, r._links?.self) : null };
    });
    const map = (c) => ({ date: c.authored_date, who: c.author_name, msg: c.title });
    const branch = info.default_branch || "main";
    return {
      url: `${p.base}/${p.repo}`, branch, versions,
      compare: async (a, b) => {
        const d = await this.#json(`${base}/repository/compare?from=${enc(a)}&to=${enc(b)}`);
        return d && { total: d.commits?.length ?? 0, commits: (d.commits ?? []).map(map) };
      },
      recent: async (n) => ((await this.#json(`${base}/repository/commits?ref_name=${enc(branch)}&per_page=${n + 5}`)) ?? []).map(map),
    };
  }

  // newest stable, the stable before it, and the newest pre-release if it's ahead of stable
  static pick(versions) {
    const stables = versions.filter((v) => !v.pre);
    const numbered = stables.length && stables.every((v) => verKey(v.tag).length);
    // by version number when every tag has one (so a 50.3 bug-fix after 51.1 doesn't count as newest),
    // else by date, else in the order the host listed them
    stables.sort((a, b) => (numbered ? cmpVer(verKey(b.tag), verKey(a.tag)) : 0) || byDate(a, b));
    const [stable, prev] = stables;
    const pres = versions.filter((v) => v.pre).sort((a, b) => byDate(a, b) || cmpVer(verKey(b.tag), verKey(a.tag)));
    const pre = pres[0] && (!stable || (pres[0].date && stable.date ? Date.parse(pres[0].date) > Date.parse(stable.date) : cmpVer(verKey(pres[0].tag), verKey(stable.tag)) > 0)) ? pres[0] : null;
    return { stable, prev, pre };
  }

  // "Fenrir, NVDA, ..., any repo on git.example.org/owner" for messages and the tool description
  known() {
    const g = this.gitea ? `, any repo on ${this.gitea.url.replace(/^https?:\/\//, "")}${this.gitea.owner ? `/${this.gitea.owner}` : ""}` : "";
    return `${Object.values(this.projects).map((p) => p.title).join(", ")}${g}`;
  }

  async news(name, count = 5, channel = "stable") {
    const n = Math.max(1, Math.min(10, Math.round(Number(count) || 5)));
    const dev = /^(dev|development|beta|pre|prerelease|pre-release|rc|alpha|git|unstable|testing|master|main)$/i.test(String(channel ?? "").trim());
    if (!String(name ?? "").trim()) return { ok: false, message: `Which project? I know ${this.known()}, or owner/repo for GitHub.` };
    const ck = `${String(name).trim().toLowerCase()}|${n}|${dev ? "dev" : "stable"}`;
    const hit = this.cache.get(ck);
    if (hit && this.now() - hit.at < this.cacheMs) return hit.r;
    let r;
    try {
      const p = await this.resolve(name);
      if (!p) {
        r = { ok: false, message: `I don't know where "${name}" lives. I know ${this.known()}, or pass owner/repo for a GitHub project.` };
      } else {
        const d = p.host === "gitea" ? await this.#gitea(p) : p.host === "gitlab" ? await this.#gitlab(p) : await this.#github(p);
        r = d ? { ok: true, message: dev ? await this.#dev(p, d, n) : await this.#stable(p, d, n) } : { ok: false, message: `Couldn't find ${p.title}'s repository (${p.repo}).` };
      }
    } catch (e) {
      r = { ok: false, message: `Couldn't reach the project's code host right now (${e?.message ?? e}).` };
    }
    if (r.ok) this.cache.set(ck, { at: this.now(), r });
    return r;
  }

  #on(date) {
    return date ? ` from ${day(date)} (${ago(date, this.now())})` : "";
  }

  #list(commits, n) {
    return commits.filter((c) => c.msg && !isMerge(c.msg) && !isBot(c))
      .sort(byDate).slice(0, n)
      .map((c) => `- ${day(c.date)} ${firstLine(c.msg)}${c.who ? ` (${c.who})` : ""}`);
  }

  async #recentLines(d, n, intro) {
    const list = this.#list(await d.recent(n), n);
    return list.length ? [intro, ...list] : [];
  }

  async #stable(p, d, n) {
    const { stable, prev, pre } = ProjectNews.pick(d.versions);
    const head = `${p.title} (${d.url})`;
    if (!stable) {
      if (pre) return `${head} has no stable release yet; the newest pre-release is ${pre.name}${this.#on(pre.date)}. Ask for its development news to hear what's changed since.`;
      return [`${head} has no releases or tags, so there's no stable version; everything is on ${d.branch}.`,
        ...(await this.#recentLines(d, n, `Recent changes on ${d.branch}:`))].join("\n");
    }
    const ch = prev ? await d.compare(prev.tag, stable.tag, n).catch(() => null) : null;
    const date = stable.date || ch?.commits.map((c) => c.date).filter(Boolean).sort().at(-1);
    const lines = [`${head}: latest stable ${stable.release ? "release" : "version"} ${stable.name}${this.#on(date)}.`];
    if (stable.notes) lines.push(`Release notes: ${stable.notes}`);
    if (ch?.total) {
      const list = this.#list(ch.commits, n);
      lines.push(`${plural(ch.total, "commit")} since ${prev.name}${list.length ? "; the newest:" : ", all merges or automated updates."}`, ...list);
    } else if (!prev) {
      lines.push("It's the first stable release I can see.");
    }
    if (pre) lines.push(`There's also a newer pre-release, ${pre.name}${this.#on(pre.date)}; ask for development news to hear about it.`);
    return lines.join("\n");
  }

  async #dev(p, d, n) {
    const { stable, pre } = ProjectNews.pick(d.versions);
    const lines = [`${p.title} development (${d.url}): ${pre ? `newest pre-release ${pre.name}${this.#on(pre.date)}.` : stable ? `no pre-release newer than ${stable.name}.` : "no releases yet."}`];
    const ch = stable ? await d.compare(stable.tag, d.branch, n).catch(() => null) : null;
    if (ch) {
      if (!ch.total) lines.push(`Nothing on ${d.branch} since the ${stable.name} release.`);
      else {
        const list = this.#list(ch.commits, n);
        lines.push(`${plural(ch.total, "commit")} on ${d.branch} since ${stable.name}, not in a stable release yet${list.length ? ". The newest:" : "; all merges or automated updates."}`, ...list);
      }
    } else {
      lines.push(...(await this.#recentLines(d, n, `Recent changes on ${d.branch}:`)));
    }
    return lines.join("\n");
  }
}
