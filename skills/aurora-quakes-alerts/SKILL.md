---
name: aurora-quakes-alerts
description: "Aurora (northern and southern lights) forecast for any latitude, recent earthquakes near any place, and active US weather alerts. Free NOAA, USGS and National Weather Service data."
---

# Aurora, earthquakes and weather alerts

Your owners' home (place, latitude, longitude, time zone) is in USER.md. For anyone else, use where they say they are.

## Aurora
Use when someone asks about the aurora, northern or southern lights, or the Kp index.
1. web_fetch https://services.swpc.noaa.gov/text/3-day-forecast.txt and read the "NOAA Kp index breakdown" table: rows are 3-hour blocks in UT, columns are days; "(G1)" and up is a geomagnetic storm.
2. Convert the UT blocks to the asker's local time and find their evening hours.
3. Rough Kp needed to see it, by geomagnetic latitude (about the same as geographic latitude in Alaska, Canada and Scandinavia; a few degrees lower in Europe):
   - 65 degrees and up: Kp 1 to 2 is often enough.
   - around 60: Kp 3 for a show to the north, 4 or more for overhead.
   - around 55: Kp 5 (G1).
   - around 50: Kp 6 (G2).
   - around 45 and lower: Kp 7 or more (G3+), and even then low on the horizon.
4. It also has to be dark and clear: check cloud cover with the weather skill (add &hourly=cloud_cover). Summer nights at high latitude are too bright.
5. Right-now value: https://services.swpc.noaa.gov/json/planetary_k_index_1m.json (last entry's kp_index).
6. One or two lines: the best window tonight in their time, its Kp, and your verdict (stay in, glance out, or go look).

## Earthquakes
1. Near a place (about 400 km, magnitude 2.5 and up), newest first:
   https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=LAT&longitude=LON&maxradiuskm=400&minmagnitude=2.5&orderby=time&limit=5
   Biggest worldwide today: https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson
2. Each feature: properties.mag, place, time (ms since 1970 UTC; convert to local time), felt (number of reports), tsunami (1 = a tsunami message was issued); geometry.coordinates[2] is depth in km.
3. One line per quake: magnitude, where, how long ago, depth, and felt reports. Deep quakes (over 70 km) feel gentler.
4. If tsunami is 1, say so plainly and point people to tsunami.gov or their national warning service. Never guess about tsunami danger.

## Weather alerts (US only)
1. A point: https://api.weather.gov/alerts/active?point=LAT,LON  A state: https://api.weather.gov/alerts/active?area=XX (two-letter state code).
2. Each feature's properties: event, headline, areaDesc, severity, ends. Empty features means no alerts.
3. One line per alert: the event, the area, and when it ends in local time. For a Warning, be clear and serious first.
4. Outside the US, say you can only check US alerts and point them to their national weather service (Met Office, DWD, Environment Canada, BoM and so on).

## How to say it
Plain text for chat and screen readers: no emoji, symbols, tables or markdown. Round numbers. If a source fails, say it's down instead of guessing.
