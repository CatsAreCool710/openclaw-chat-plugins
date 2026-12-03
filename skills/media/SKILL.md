---
name: media
description: "Look up songs, albums and artists (MusicBrainz), TV shows and episodes (TVMaze) and books (Open Library): what album a song is on, when it came out, what episode something is from, who wrote a book. Also: iTunes and Deezer for songs, albums, release dates and podcasts; internet radio stations; free public-domain books (Project Gutenberg)."
---

# Music, TV and books

## When to use
- Someone asks what album a song is on, when it came out, who sang it, what song a lyric is from, or about an artist or band.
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
4. What song is this lyric from: web_search the words plus "lyrics" (in quotes when they gave the exact words, without quotes when paraphrased; try both if the first finds nothing). Lyrics-site titles (Genius, AZLyrics) in the results usually name the song.
5. Check before you answer: web_fetch https://lrclib.net/api/search?q=ARTIST%20SONG (free lyrics database; plainLyrics has the words) and make sure the line is really in that song. If it isn't, it's the wrong song: search again rather than defending a guess.
6. Naming the song, artist, album and year is the point. Quoting a few lines (up to about four at a time) is fine when someone asks, and the next few when they ask for more; never paste a whole song or its full lyrics.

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


## More music: iTunes, Deezer, radio
- iTunes (songs, albums, podcasts; release dates and lengths): https://itunes.apple.com/search?term=WORDS&entity=song&limit=5
  (entity=album or podcast for those). Fields: trackName, artistName, collectionName, releaseDate, trackTimeMillis.
- Deezer (a second opinion; related artists): https://api.deezer.com/search?q=artist:%22ARTIST%22%20track:%22SONG%22
  Artists: https://api.deezer.com/search/artist?q=NAME&limit=1, then https://api.deezer.com/artist/ID/related?limit=5 or /artist/ID/top?limit=5.
- Internet radio (Radio Browser), "find me a metal station": https://de1.api.radio-browser.info/json/stations/search?tag=GENRE&limit=5&order=votes&reverse=true&hidebroken=true
  (name=, countrycode=US, language=english also work). Give the station name, country and its url_resolved stream link.

## Free books (Project Gutenberg)
- https://gutendex.com/books/?search=TITLE%20OR%20AUTHOR : public-domain books with titles, authors and download_count.
  Link the book as https://www.gutenberg.org/ebooks/ID (it has plain text and EPUB, which work well with screen readers).

## How to say it
Plain text for IRC and screen readers: no emoji, symbols, tables or markdown. One or two lines. If a lookup finds nothing, say so instead of guessing.
