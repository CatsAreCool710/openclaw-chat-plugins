---
name: places
description: "Places and distances: find a town or address (OpenStreetMap), driving distance and time between two places (OSRM), straight-line distance."
---

# Places and distances

## When to use
"How far is X from Y", "how long a drive", "where is this place", "what's near".

## Find a place (OpenStreetMap Nominatim)
- https://nominatim.openstreetmap.org/search?q=PLACE&format=json&limit=1 (lat, lon, display_name). One request at a time; don't hammer it.

## Driving distance and time (OSRM)
- https://router.project-osrm.org/route/v1/driving/LON1,LAT1;LON2,LAT2?overview=false (note: longitude first).
  routes[0].distance is metres and duration is seconds; say it in both miles and km, and hours and minutes.

## Straight-line distance
- With calculate: km = 111.32 * sqrt((LAT2-LAT1)^2 + ((LON2-LON1) * cos((LAT1+LAT2)/2))^2) (cos in degrees; close enough for chat).

## How to say it
One line: the distance both ways (miles and km), the drive time, and which place you matched if the name was ambiguous.
