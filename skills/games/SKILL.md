---
name: games
description: "Video games: Steam prices, discounts and details, the cheapest price across stores (CheapShark), and everything Pokémon (PokéAPI)."
---

# Video games

## When to use
Someone asks what a game costs, whether it's on sale, what a game is, what platforms it's on, or anything about Pokémon.

## Steam
- Search: https://store.steampowered.com/api/storesearch/?term=NAME&cc=us&l=en (items[].id, name, price.final in cents).
- Details: https://store.steampowered.com/api/appdetails?appids=ID&cc=us (short_description, release_date, platforms, price_overview with discount_percent).
- Link: https://store.steampowered.com/app/ID/

## Cheapest price anywhere (CheapShark)
- https://www.cheapshark.com/api/1.0/games?title=NAME&limit=3 (cheapest, in USD), and current deals:
  https://www.cheapshark.com/api/1.0/deals?title=NAME&sortBy=Price&pageSize=3 (salePrice, normalPrice, storeID; store names: https://www.cheapshark.com/api/1.0/stores).

## Pokémon (PokéAPI)
- https://pokeapi.co/api/v2/pokemon/NAME (types, abilities, stats, height in decimetres, weight in hectograms)
- https://pokeapi.co/api/v2/pokemon-species/NAME (flavor_text_entries for the Pokédex blurb; pick an English one)

## How to say it
Plain text, a line or two: name, price (and the sale if there is one), and the link. Say prices in dollars, not cents.
