---
name: tech
description: "Linux and developer lookups: Arch and AUR package versions, GitHub repos and releases, npm and PyPI packages, quick command help (tldr), whether a website is down, and who owns a domain. Also: when software stops getting updates (endoflife.date), latest npm and PyPI versions, ArchWiki, and research papers."
---

# Tech lookups

## When to use
Someone asks what version a package is, about a GitHub project or its latest release, how to use a command, whether a site is down, or who a domain belongs to.

## Packages
- Arch official repos: https://archlinux.org/packages/search/json/?name=PKG (results: pkgver, pkgrel, repo, pkgdesc, last_update).
- AUR: https://aur.archlinux.org/rpc/v5/info?arg[]=PKG (results: Version, Description, Maintainer, NumVotes, OutOfDate (a timestamp means flagged out of date), LastModified as Unix time). Search: https://aur.archlinux.org/rpc/v5/search/WORD
- npm: https://registry.npmjs.org/PKG/latest (version, description). PyPI: https://pypi.org/pypi/PKG/json (info.version, info.summary).
- Debian/Ubuntu or Fedora: web_search "<package> <distro> package version".

## GitHub
- Repo: https://api.github.com/repos/OWNER/REPO (description, stargazers_count, open_issues_count, pushed_at, license.name, archived).
- Releases, newest first, including pre-releases: web_fetch https://github.com/OWNER/REPO/releases.atom (each entry: title, updated time, link, notes). Use this for "what's the latest version": it's fresh and not rate-limited, while api.github.com's release list is cached (it can lag hours) and allows only 60 requests an hour.
- Details of one release you already found: https://api.github.com/repos/OWNER/REPO/releases/tags/TAG (body = notes). Tags only: https://github.com/OWNER/REPO/tags.atom
- If you only know the project name, web_search for it first to find OWNER/REPO.

## Command help
- tldr page: https://raw.githubusercontent.com/tldr-pages/tldr/main/pages/common/CMD.md (Linux-only tools: pages/linux/CMD.md). Give the one or two examples that answer their question, not the whole page.

## Is it down? Who owns it?
- Down check: web_fetch the site's homepage. A normal page means it's up for you; a timeout or 5xx means it looks down from here. Say it's from your side only.
- Domain info: https://rdap.org/domain/DOMAIN (events: registration and expiration dates; entities: registrar). Don't read out personal contact details even if present.


## More tech sources
- End of life / support dates: https://endoflife.date/api/PRODUCT.json (cycle, releaseDate, eol, latest, lts; eol false means still supported).
  Product names are lowercase with dashes (ubuntu, windows, python, nodejs, android, firefox, debian); the full list is https://endoflife.date/api/all.json.
- Latest package versions: npm https://registry.npmjs.org/PACKAGE/latest (version, description); PyPI https://pypi.org/pypi/PACKAGE/json (info.version, info.summary).
- ArchWiki (Linux how-to): search https://wiki.archlinux.org/api.php?action=query&list=search&srsearch=WORDS&format=json&srlimit=3,
  then read https://wiki.archlinux.org/title/TITLE_WITH_UNDERSCORES and answer briefly in your own words with the link.
- Research papers (OpenAlex): https://api.openalex.org/works?search=WORDS&per_page=3&sort=cited_by_count:desc (title, publication_year, doi).
  It runs on a small shared free daily budget, so only for real paper questions, not casually.

## How to say it
Plain text, versions and dates first, one or two lines. Code or commands go inline as plain text. No emoji or lists.
