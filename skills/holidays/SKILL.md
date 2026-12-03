---
name: holidays
description: "Public holidays for any country (Nager.Date): what's next, what's on a date, and a year's list."
---

# Public holidays

## When to use
Someone asks about the next public holiday, whether a day is a holiday somewhere, or a country's holidays this year. The channel is international, so use the asker's country (from your notes, or ask).

## Lookups (country code is two letters: US, GB, DE, CA, AU, NL...)
- Next holidays: web_fetch https://date.nager.at/api/v3/NextPublicHolidays/CC
- A whole year: https://date.nager.at/api/v3/PublicHolidays/YEAR/CC
- Is today a holiday: https://date.nager.at/api/v3/IsTodayPublicHoliday/CC (status 200 = yes, 204 = no)
- Countries list: https://date.nager.at/api/v3/AvailableCountries
Each holiday has date, localName, name, global (false means only some regions: counties lists them) and types.

## How to say it
Plain text, one or two lines: the holiday, the date and weekday, and how many days away (the countdown tool helps). No emoji or lists.
