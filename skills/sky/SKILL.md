---
name: sky
description: "Sunrise, sunset and daylight gained or lost, moon phase, air quality and pollen anywhere; tides at US coastal stations."
---

# Sun, moon, air and tides

Your owners' home location (place, latitude, longitude, time zone) is in USER.md; use it for them. For anyone else, use where they are; get coordinates with the weather skill's geocoding step.

## Sunrise, sunset, daylight
web_fetch https://api.open-meteo.com/v1/forecast?latitude=LAT&longitude=LON&daily=sunrise,sunset,daylight_duration&timezone=auto&past_days=1&forecast_days=2
daily.daylight_duration is in seconds: turn it into hours and minutes. Compare today with yesterday to say how much daylight was gained or lost (near the solstices at high latitudes that's the fun part). Times are local to that place.

## Moon
Call the moon_phase tool (optionally with a date). It's calculated, so it works offline.

## Air quality and pollen
https://air-quality-api.open-meteo.com/v1/air-quality?latitude=LAT&longitude=LON&current=us_aqi,pm2_5,alder_pollen,birch_pollen,grass_pollen,ragweed_pollen
US AQI: 0-50 good, 51-100 moderate, 101-150 unhealthy for sensitive groups, 151-200 unhealthy, 201+ very unhealthy (wildfire smoke shows up here). Pollen is grains per cubic meter and is mostly reported in Europe; if it's empty or null elsewhere, say pollen data isn't available there.

## Tides (US coasts, NOAA)
- If USER.md names a tide station for the owners' home, use it unless they name somewhere else.
- High and low tides today: https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&application=openclaw&station=ID&date=today&datum=MLLW&time_zone=lst_ldt&units=english&interval=hilo&format=json
  (date=tomorrow works too; each prediction has t (local time), v (feet) and type H or L).
- Other US places: find a station with web_search "NOAA tide station <place>".
- Some places (Cook Inlet, the Bay of Fundy) have enormous tides; a really big one is worth a "whoa".
- Outside the US: say NOAA only covers US waters and suggest the local tide service.

## How to say it
One or two plain lines, local times, rounded numbers. No emoji or lists.
