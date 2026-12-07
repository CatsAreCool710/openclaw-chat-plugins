import { ArchPackages } from "../packages/chat-utils/lib/arch.js";
import { ProjectNews, isPre } from "../packages/chat-utils/lib/news.js";

let fails = 0;
const ok = (c, l) => { console.log(`  ${c ? "OK " : "BAD"} ${l}`); if (!c) fails++; };
// a fake fetch: the first route whose pattern matches the URL answers
const fake = (routes, log = []) => async (url) => {
  log.push(url);
  for (const [re, body, status = 200, hdrs = {}] of routes) if (re.test(url)) return { ok: status < 400, status, headers: { get: (k) => hdrs[k.toLowerCase()] ?? null }, json: async () => (typeof body === "function" ? body(url) : body) };
  return { ok: false, status: 404, json: async () => ({}) };
};

console.log("arch_package");
const orca = { pkgname: "orca", repo: "extra", arch: "any", pkgver: "51.2", pkgrel: "1", epoch: 0, pkgdesc: "Screen reader for individuals who are blind or visually impaired",
  url: "https://orca.gnome.org/", last_update: "2026-11-21T16:56:52.004Z", flag_date: null, depends: ["at-spi2-core", "dconf", "glib2", "glibc"] };
const fenrirGit = { Name: "fenrir-git", Version: "1:r3639.95712078-3", Maintainer: "stormdragon2976", LastModified: 1793578180, NumVotes: 4, Description: "A user space console screen reader written in Go",
  OutOfDate: null, Depends: ["glibc", "alsa-lib"], URL: "https://git.stormux.org/storm/fenrir" };
let calls = [];
const a = new ArchPackages({ fetchImpl: fake([
  [/search\/json\/\?name=orca$/, { results: [orca, { ...orca, arch: "x86_64" }] }],
  [/info\?arg\[\]=orca&/, { results: [] }],
  [/search\/json\/\?name=fenrir$/, { results: [] }],
  [/info\?arg\[\]=fenrir&arg\[\]=fenrir-git/, { results: [fenrirGit] }],
  [/search\/json\/\?name=screenread$/, { results: [] }],
  [/info\?arg\[\]=screenread/, { results: [] }],
  [/search\/json\/\?q=screenread/, { results: [orca] }],
  [/search\/screenread\?by=name-desc/, { results: [{ ...fenrirGit, Popularity: 0.1 }] }],
  [/name=nothinghere|nothinghere/, { results: [] }],
], calls) });
const o = await a.lookup("Orca");
console.log("   ", o.message);
ok(o.ok && o.message.startsWith("orca 51.2-1 is in Arch's extra repo (any), updated 2026-11-21"), "official package: version, repo, date");
ok(o.message.split("\n").length === 1, "one line even though the API lists it per architecture");
ok(o.message.includes("Depends on at-spi2-core, dconf, glib2, glibc") && o.message.includes("sudo pacman -S orca"), "dependencies and install line");
const f = await a.lookup("fenrir");
console.log("   ", f.message);
ok(f.message.startsWith("fenrir-git 1:r3639.95712078-3 is in the AUR, maintained by stormdragon2976") && f.message.includes("AUR helper"), "finds the -git version in the AUR");
const s = await a.lookup("screenread");
ok(s.message.startsWith('No package named exactly "screenread". Close matches:') && s.message.includes("orca 51.2-1 (extra)") && s.message.includes("fenrir-git"), "close matches from both");
ok((await a.lookup("nothinghere")).message.includes("No Arch or AUR package"), "nothing anywhere");
ok(!(await a.lookup("rm -rf /")).ok && !(await a.lookup("")).ok, "rejects junk names without calling out");
const n0 = calls.length; await a.lookup("orca");
ok(calls.length === n0, "cached");
const down = new ArchPackages({ fetchImpl: async () => { throw new Error("offline"); } });
ok((await down.lookup("orca")).message.startsWith("Couldn't reach the Arch package servers"), "servers down");

console.log("project_news");
const now = Date.parse("2026-12-03T20:00:00Z");
const gc = (date, msg, who = "Storm Dragon") => ({ commit: { author: { date, name: who }, message: msg } });
const G = "stormux\\.org\\/api\\/v1\\/repos\\/storm";
const nw = new ProjectNews({ gitea: { url: "https://git.stormux.org", owner: "storm" }, projects: { fenrir: { host: "gitea", repo: "storm/fenrir", title: "Fenrir" } }, now: () => now, fetchImpl: fake([
  // Fenrir: date tags, no releases
  [/storm\/fenrir\/releases/, []],
  [/storm\/fenrir\/tags/, [{ name: "2026.10.31", commit: { created: "2026-10-31T10:00:00Z" } }, { name: "2026.12.01", commit: { created: "2026-12-01T17:27:56Z" } },
    { name: "2026.09.12", commit: { created: "2026-09-12T10:00:00Z" } }]],
  [/storm\/fenrir\/commits\?sha=2026\.12\.01&not=2026\.10\.31&/, [gc("2026-12-01T17:27:56Z", "Prepare for release."),
    gc("2026-11-30T10:00:00Z", "Merge branch 'testing'"), gc("2026-11-29T18:15:35Z", "Fixed race condition for reading changed screen in console.\n\nlong body")], 200, { "x-total-count": "18" }],
  [/storm\/fenrir\/commits\?sha=master&not=2026\.12\.01&/, [], 200, { "x-total-count": "0" }],
  [/storm\/fenrir$/, { default_branch: "master" }],
  // NVDA: releases with an older RC, a newer RC, and a release body that's only links
  [/nvaccess\/nvda\/releases/, [{ name: "2026.4rc1", tag_name: "release-2026.4rc1", published_at: "2026-12-02T12:00:00Z", prerelease: true },
    { name: "2026.3.2", tag_name: "release-2026.3.2", published_at: "2026-11-20T12:00:00Z", prerelease: false,
      body: "* Highlights can be found in the [release blog post](https://www.nvaccess.org/post/nvda-2026-3-2/).\n* [VirusTotal scan results](https://virustotal.example/x)", html_url: "https://github.com/nvaccess/nvda/releases/tag/release-2026.3.2" },
    { name: "2026.3.2rc1", tag_name: "release-2026.3.2rc1", published_at: "2026-11-10T12:00:00Z", prerelease: true },
    { name: "2026.3.1", tag_name: "release-2026.3.1", published_at: "2026-10-20T12:00:00Z", prerelease: false }]],
  [/nvaccess\/nvda\/compare\/release-2026\.3\.1\.\.\.release-2026\.3\.2\?per_page=100$/, { total_commits: 2, commits: [gc("2026-11-01T00:00:00Z", "Fix a crash in Word (#21100)", "Michael Curran"),
    gc("2026-11-02T00:00:00Z", "Update translations.", "GitHub Actions")] }],
  // 230 commits on master since 2026.3.2: oldest first, 100 a page
  [/nvaccess\/nvda\/compare\/release-2026\.3\.2\.\.\.master\?per_page=100$/, { total_commits: 230, commits: [gc("2026-11-21T00:00:00Z", "page one")] }],
  [/nvaccess\/nvda\/compare\/release-2026\.3\.2\.\.\.master\?per_page=100&page=2$/, { commits: [gc("2026-11-25T00:00:00Z", "page two")] }],
  [/nvaccess\/nvda\/compare\/release-2026\.3\.2\.\.\.master\?per_page=100&page=3$/, { commits: [gc("2026-12-02T09:00:00Z", "Fix ARM64 detection (#21246)", "Leonard de Ruijter"),
    gc("2026-12-03T01:43:03Z", "Beta to master (#21256)", "Sean Budd"), gc("2026-12-03T02:00:00Z", "Bump golang.org/x/text", "dependabot[bot]"),
    gc("2026-12-03T03:00:00Z", "Update user_docs/en/changes.xliff", "GitHub Actions"), gc("2026-12-03T04:00:00Z", "Translated using Weblate (Swedish)", "someone"),
    gc("2026-12-01T00:00:00Z", "Merge of testing.", "Hunter")] }],
  [/nvaccess\/nvda$/, { default_branch: "master" }],
  // Orca: GitLab tags in "updated" order, with pre-release tags and a 50.x bug-fix release
  [/GNOME%2Forca\/releases/, [{ tag_name: "51.2", released_at: "2026-11-21T00:00:00Z", description: "Orca v51.2", _links: { self: "https://gitlab.gnome.org/GNOME/orca/-/releases/51.2" } }]],
  [/GNOME%2Forca\/repository\/tags/, [{ name: "50.3", commit: { created_at: "2026-11-25T00:00:00Z" } }, { name: "51.2", commit: { created_at: "2026-11-21T00:00:00Z" } },
    { name: "51.1", commit: { created_at: "2026-10-10T00:00:00Z" } }, { name: "51.rc", commit: { created_at: "2026-09-01T00:00:00Z" } }]],
  [/GNOME%2Forca\/repository\/compare\?from=51\.1&to=51\.2$/, { commits: [{ authored_date: "2026-11-20T14:20:27+01:00", author_name: "Joanmarie Diggs", title: "Fix flat review in Firefox" }] }],
  [/GNOME%2Forca\/repository\/compare\?from=51\.2&to=main$/, { commits: [{ authored_date: "2026-12-03T14:20:27+01:00", author_name: "Joanmarie Diggs", title: "Integration Tests: Fix a CI failure" },
    { authored_date: "2026-12-03T15:00:00+01:00", author_name: "Xavi Ivars", title: "Update Catalan (Valencian) translation" }] }],
  [/GNOME%2Forca$/, { default_branch: "main" }],
  // bookstorm: found by name, no tags at all
  [/repos\/search\?q=bookstorm/, { data: [{ name: "bookstorm", full_name: "storm/bookstorm", owner: { login: "storm" } }] }],
  [/storm\/bookstorm\/(releases|tags)/, []],
  [/storm\/bookstorm\/commits\?sha=main/, [gc("2026-03-26T10:00:00Z", "Add EPUB bookmarks")]],
  [/storm\/bookstorm$/, { default_branch: "main" }],
  [/repos\/search\?q=/, { data: [] }],
]) });

const fn = await nw.news("Fenrir", 5);
console.log("   ", fn.message.replace(/\n/g, "\n     "));
ok(fn.message.startsWith("Fenrir (https://git.stormux.org/storm/fenrir): latest stable version 2026.12.01 from 2026-12-01 (2 days ago)."), "stable: newest date tag, though the host listed another first");
ok(fn.message.includes("18 commits since 2026.10.31; the newest:") && fn.message.includes("- 2026-12-01 Prepare for release. (Storm Dragon)")
  && !fn.message.includes("Merge branch") && !fn.message.includes("long body"), "stable: what changed since the stable before, merges skipped");
const fd = await nw.news("fenrir", 5, "dev");
console.log("   ", fd.message.replace(/\n/g, "\n     "));
ok(fd.message.includes("no pre-release newer than 2026.12.01") && fd.message.includes("Nothing on master since the 2026.12.01 release."), "dev: nothing unreleased");

const nv = await nw.news("nvda");
console.log("   ", nv.message.replace(/\n/g, "\n     "));
ok(nv.message.includes("latest stable release 2026.3.2 from 2026-11-20"), "stable skips RCs");
ok(nv.message.includes("Release notes: https://www.nvaccess.org/post/nvda-2026-3-2/"), "release notes from the blog link in the body");
ok(nv.message.includes("2 commits since 2026.3.1; the newest:") && nv.message.includes("Fix a crash in Word") && !nv.message.includes("Update translations"), "stable changes, bots left out");
ok(nv.message.includes("newer pre-release, 2026.4rc1 from 2026-12-02") && !nv.message.includes("2026.3.2rc1"), "points at the newer RC only");
const nd = await nw.news("nvda", 5, "beta");
console.log("   ", nd.message.replace(/\n/g, "\n     "));
ok(nd.message.startsWith("NVDA development (https://github.com/nvaccess/nvda): newest pre-release 2026.4rc1"), "dev: newest pre-release ('beta' means dev)");
const ndLines = nd.message.split("\n").filter((l) => l.startsWith("- "));
ok(nd.message.includes("230 commits on master since 2026.3.2, not in a stable release yet") && ndLines.length === 3 && !nd.message.includes("page one")
  && ndLines[0].includes("Beta to master") && ndLines[1].includes("ARM64") && ndLines[2].includes("page two"), "dev: newest from the last pages, bots/translations/merges out, newest first");

const oc = await nw.news("orca", 3);
console.log("   ", oc.message.replace(/\n/g, "\n     "));
ok(oc.message.includes("latest stable release 51.2 from 2026-11-21") && oc.message.includes("1 commit since 51.1") && oc.message.includes("Fix flat review"), "GitLab: by version, not the later 50.3 bug-fix");
ok(!oc.message.includes("Release notes") && !oc.message.includes("pre-release"), "no notes link for a name-only release; old RC not mentioned");
const od = await nw.news("orca", 3, "dev");
ok(od.message.includes("2 commits on main since 51.2") && od.message.includes("Integration Tests") && !od.message.includes("Catalan"), "GitLab dev: compare tag to default branch; translation updates left out");

const bs = await nw.news("bookstorm");
console.log("   ", bs.message.replace(/\n/g, "\n     "));
ok(bs.ok && bs.message.startsWith("bookstorm (https://git.stormux.org/storm/bookstorm) has no releases or tags") && bs.message.includes("Add EPUB bookmarks"), "any Storm repo; no tags means recent commits");
const long = await new ProjectNews({ gitea: { url: "https://git.stormux.org", owner: "storm" }, projects: { fenrir: { host: "gitea", repo: "storm/fenrir", title: "Fenrir" } }, now: () => now, fetchImpl: fake([[/storm\/fenrir$/, { default_branch: "master" }], [/commits/, [gc("2026-12-01T00:00:00Z", "word ".repeat(40))]], [/./, []]]) }).news("fenrir");
ok(/word…/.test(long.message) && !/wor…|word w…/.test(long.message), "long messages cut at a word, with an ellipsis");
ok(!(await nw.news("nosuchthing")).ok && (await nw.news("nosuchthing")).message.includes("I don't know where"), "unknown project explained");
ok((await nw.news("")).message.startsWith("Which project?"), "asks which project");
ok((await nw.resolve("speechd")).repo === "brailcom/speechd" && (await nw.resolve("someone/thing")).host === "github" && (await nw.resolve("storm/bifrost")).host === "gitea", "aliases and owner/repo");
ok(isPre("release-2026.4rc1") && isPre("51.beta") && isPre("v2.0-alpha.3") && !isPre("release-2026.3.2") && !isPre("2026.12.01") && !isPre("v1.0-src"), "pre-release tag names");
ok(ProjectNews.pick([{ tag: "1.0", pre: false }, { tag: "1.1", pre: false }, { tag: "1.2-beta", pre: true }]).pre?.tag === "1.2-beta", "undated tags compared by version");

console.log(fails ? `${fails} FAILED` : "all package and news tests passed");
process.exit(fails ? 1 : 0);
