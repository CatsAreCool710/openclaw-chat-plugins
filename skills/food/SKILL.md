---
name: food
description: "Recipes (TheMealDB) and cocktails or mocktails (TheCocktailDB): search by name or ingredient, random ideas, ingredients and steps. Also: Open Food Facts for packaged food (ingredients, nutrition, barcodes)."
---

# Recipes and drinks

## Recipes
- By name: web_fetch https://www.themealdb.com/api/json/v1/1/search.php?s=NAME
- By main ingredient: https://www.themealdb.com/api/json/v1/1/filter.php?i=INGREDIENT (then look one up by id: lookup.php?i=ID)
- Random: https://www.themealdb.com/api/json/v1/1/random.php
Each meal has strMeal, strArea, strCategory, strInstructions, and strIngredient1..20 with strMeasure1..20 (skip empty ones).

## Drinks
- By name: https://www.thecocktaildb.com/api/json/v1/1/search.php?s=NAME
- By ingredient: https://www.thecocktaildb.com/api/json/v1/1/filter.php?i=INGREDIENT
- Non-alcoholic: https://www.thecocktaildb.com/api/json/v1/1/filter.php?a=Non_Alcoholic
- Random: https://www.thecocktaildb.com/api/json/v1/1/random.php
Fields are like the meals: strDrink, strGlass, strInstructions, strIngredientN, strMeasureN.


## Packaged food (Open Food Facts)
- By name: https://world.openfoodfacts.org/cgi/search.pl?search_terms=WORDS&json=1&page_size=3&fields=product_name,brands,nutriscore_grade,ingredients_text,allergens
- By barcode: https://world.openfoodfacts.org/api/v2/product/BARCODE.json

## How to say it
IRC lines are short and people use screen readers, so don't paste a whole recipe in one go. Give the dish and the ingredient list in one line, then the steps briefly in one or two lines, and offer more detail if they want it. US measures for Americans when you can convert; the convert_units tool helps. No emoji, markdown or lists.
