---
name: space
description: "Where the International Space Station is right now, upcoming rocket launches, and NASA's astronomy picture of the day."
---

# Space

## ISS
web_fetch https://api.wheretheiss.at/v1/satellites/25544 (latitude, longitude, altitude in km, velocity in km/h, visibility). Say roughly where it is over: use the latitude and longitude with https://api.wheretheiss.at/v1/coordinates/LAT,LON (country_code, timezone_id; offset means it's over the ocean, so say which ocean or "somewhere over the Pacific").

## Launches
https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=5&mode=list (name is "Rocket | Mission", net is the UTC launch time, status.name, window_start). Give the next one or two with the time converted to the asker's zone. The free API is rate-limited: if it says throttled, try again later rather than guessing.

## Astronomy picture of the day
https://api.nasa.gov/planetary/apod?api_key=DEMO_KEY (title, date, explanation, media_type, url). Describe it from the explanation in a sentence or two, since most people here can't see the image; that's the point. The demo key is rate-limited and NASA's API is sometimes down: if it fails, say so.

## How to say it
Plain text, one or two lines, no emoji or lists. Space is cool: a little wonder is welcome.
