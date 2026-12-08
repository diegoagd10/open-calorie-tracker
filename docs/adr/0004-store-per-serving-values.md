# Store the Per-serving value, and work out the Entry total when it is read

Supersedes the storage part of `0003-decimal-quantity.md`. A Quantity still has up to two decimals.

A **Food entry** stores its **Per-serving values** exactly as the user, the REST API or the MCP tools sent them, with their **Quantity**. The `calories`, `protein`, `carbohydrate`, `fat`, `fiber`, `sugar` and `sodium` columns of `food_entries` hold Per-serving values. The **Entry total** is never stored: `entryTotalsOf` in `packages/shared/src/food-amounts.ts` works it out with `totalOf` (Per-serving value times Quantity, rounded to two decimals) each time the API answers an entry, a daily log or a daily summary.

Before, the API stored the rounded Entry total and divided it by the Quantity to show `Edit food`. With a decimal Quantity, that division could not give back what was typed: 12.01 and 12.02 at 0.5 were both stored as 6.01 and read back as 12.02. Now `Edit food` opens with the stored Per-serving value, so what the user logged is what they see when they edit it.

A `FoodLogEntry` answers the Entry totals, as before, and the Per-serving values under `perServing`. `GET /v1/food-entries/:id` and the MCP tool `get_food_entry` answer the Per-serving values.

## Migration

`0008_store_per_serving_values.sql` divides the stored Entry totals by the Quantity, without rounding. `totalOf` of that quotient gives back the Entry total the entry had, so no older entry and no daily total changes. An older entry's Per-serving value can have more than two decimals, such as 100 / 3, and the API rounds it to two decimals with `perServingValuesOf` when it answers one, as `Edit food` showed it before. `seedFoodEntry` takes Entry totals and stores them the same way, to set up such older entries.

## Considered Options

- **Storing the Per-serving value as well as the Entry total.** It would keep two sources of truth that a later change could let drift apart. We chose one.
- **Rounding the migrated Per-serving values to two decimals.** That would change the Entry totals of older entries logged with a fractional Quantity, such as 100 kcal at 3 servings into 99.99 kcal, without the user editing them.

## Consequences

- Daily totals add Entry totals that each have at most two decimals, so they stay exact to the cent.
- An older entry with an unrounded Per-serving value keeps its Entry total until the user saves a change to it in `Edit food`, which sends the two-decimal value it showed.
