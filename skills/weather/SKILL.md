---
name: weather
description: "Current weather and short forecasts for any place via Open-Meteo (free, no key), with wttr.in as a backup."
---

# Weather

## When to use
Someone asks about the weather, temperature, rain, snow, wind, or a forecast for a place.

## Procedure
1. Work out the place. For your owners, use their home from USER.md (if it gives latitude and longitude, skip step 2). If anyone else doesn't name a place, ask where, or use what you've saved about them.
2. Find coordinates: web_fetch
   https://geocoding-api.open-meteo.com/v1/search?name=CITY&count=5
   (just the city name, spaces as +; add &countryCode=US for US places). Pick the result whose admin1 (state/region) and country match what they meant, and read latitude and longitude.
3. Units: always say both, the place's own first: "25°F (-4°C)", wind "5 mph (8 km/h)" in the US; "31°C (88°F)", "12 km/h (7 mph)" elsewhere; Celsius but mph first in the UK. Fetch in the place's own units (drop the three unit parameters below for metric) and work out the other: F = C x 9/5 + 32, km = miles x 1.61.
4. Fetch weather:
   https://api.open-meteo.com/v1/forecast?latitude=LAT&longitude=LON&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,precipitation&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&forecast_days=3
   Use "current" for right now and "daily" for a forecast (today, tomorrow, the day after).
5. weather_code meanings: 0 clear, 1 mostly clear, 2 partly cloudy, 3 overcast, 45 or 48 fog, 51-57 drizzle, 61-67 rain (66-67 freezing rain), 71-77 snow, 80-82 rain showers, 85-86 snow showers, 95-99 thunderstorms.
   wind_direction_10m is where the wind comes FROM in degrees: 0 north, 90 east, 180 south, 270 west.
6. If Open-Meteo fails, try wttr.in instead: https://wttr.in/City,State?format=%l:+%C,+%t+(feels+like+%f),+wind+%w&u  (never a bare state code; "AK" means Berlin there).

## How to say it
- One short plain line for current weather: conditions, temperature, feels-like, wind. A forecast can be up to three short lines.
- Both units every time, rounded. No emoji, symbols or tables. Add your attitude after the facts, not instead of them.
- If every source fails, say the weather services are down instead of guessing.
