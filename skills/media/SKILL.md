---
name: media
description: "Look up songs, albums and artists (MusicBrainz), TV shows and episodes (TVMaze) and books (Open Library): what album a song is on, when it came out, what episode something is from, who wrote a book."
---

# Music, TV and books

## When to use
- Someone asks what album a song is on, when it came out, who sang it, or about an artist or band.
- Someone asks about a TV show, a season or episode, when it airs or aired, or what episode a scene is from.
- Someone asks who wrote a book, when it came out, or for books by an author.
- You've identified a reference (often with web_search on the exact phrase) and want to name its source properly.

## Music (MusicBrainz)
1. A song: web_fetch
   https://musicbrainz.org/ws/2/recording?query=recording:%22SONG%22%20AND%20artist:%22ARTIST%22&limit=10&fmt=json
   (leave out the artist part if you don't know it; spaces as %20). Many results are live versions or compilations:
   pick the one with the EARLIEST first-release-date as the original, and read its releases for the album title.
2. An album: https://musicbrainz.org/ws/2/release-group?query=releasegroup:%22ALBUM%22%20AND%20artist:%22ARTIST%22&limit=5&fmt=json
   (first-release-date, primary-type).
3. An artist: https://musicbrainz.org/ws/2/artist?query=artist:%22NAME%22&limit=3&fmt=json (country, life-span, disambiguation).
4. Never quote or paste lyrics. Naming the song, artist, album and year is the point.

## TV (TVMaze)
1. A show: https://api.tvmaze.com/singlesearch/shows?q=SHOW&embed[]=previousepisode&embed[]=nextepisode
   (premiered, ended, status, network.name or webChannel.name, and the previous and next episodes).
2. A specific episode: https://api.tvmaze.com/shows/ID/episodebynumber?season=S&number=E (ID from step 1).
3. All episodes of a show: https://api.tvmaze.com/shows/ID/episodes (name, season, number, airdate). Use it to find which episode a plot point is from, together with web_search for a quote or scene.
4. Summaries contain HTML tags like <p> and <b>; strip them, and keep it to a sentence.

## Books (Open Library)
1. https://openlibrary.org/search.json?q=TITLE+OR+AUTHOR&limit=5&fields=title,author_name,first_publish_year,number_of_pages_median
   Or by author only: https://openlibrary.org/search.json?author=NAME&sort=new&limit=5&fields=title,first_publish_year
2. Pick the best match by title and author, and answer with title, author and first published year.

## How to say it
Plain text for IRC and screen readers: no emoji, symbols, tables or markdown. One or two lines. If a lookup finds nothing, say so instead of guessing.
