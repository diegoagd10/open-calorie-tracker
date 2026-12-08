# Store the Per-serving values, and work out Entry totals when they are read

Supersedes the `Edit food` consequence of `0003-decimal-quantity.md`.

`Edit food` must show the calories and nutrients exactly as the user typed them. A `food_entries` row therefore stores what the user sent: the `quantity` and the **Per-serving value** of `calories`, `protein`, `carbohydrate`, `fat`, `fiber`, `sugar` and `sodium`. These are the same fields as `FoodEntryInput` and `Product`. The API works out each **Entry total** with `totalOf(perServing, quantity)` from `packages/shared/src/food-amounts.ts` whenever it reads an entry (`toFoodLogEntry` in `apps/api/src/food-entries/food-entries.service.ts`). A `FoodLogEntry` has the Entry totals in its top-level fields, as before, and the stored values in `perServing`. `GET /v1/food-entries/:id` answers the stored values. Daily totals and daily summaries add up the Entry totals, so a day total is always the sum of the entries the log shows.

Before this change, the row stored the Entry total, and `Edit food` divided it by the Quantity. With a decimal Quantity, the rounding in `totalOf` loses information. 12.01 × 0.5 = 6.005 and 12.02 × 0.5 = 6.01 were both stored as 6.01, so an entry logged as 12.01 reopened as 12.02.

## Considered Options

- **Store the Entry total and divide it back** (`perServingOf`). This is what we did before. It loses the value the user typed for about 2.5% of the pairs of a Per-serving value and a decimal Quantity. We dropped it, together with `perServingOf`.
- **Store the Per-serving value as well as the Entry total.** `0003` rejected this because the two columns could disagree. Storing only the Per-serving value keeps one source of truth.
- **Store the Entry total with more decimals.** Four decimals hold every product of two two-decimal numbers exactly, but every total the app shows would then need rounding in many places, and the Per-serving value would still come from a division.

## Consequences

- Migration `0008_store_per_serving_values` converts each existing row to `ROUND(total / quantity, 2)`. For every total the app could have stored, `totalOf` of the converted value gives back the same total, so no total that a user sees changes. SQLite's `ROUND` and `toTwoDecimals` differ only on exact halves. Both results give back the same total.
- An entry logged with a decimal Quantity before this change keeps the value that the division gives, such as 12.02 for an entry typed as 12.01. Only the entries logged or saved after the migration are exact.
- `seedFoodEntry` and the `seed-food-entry` script insert the row as given, so their `calories` and nutrients are Per-serving values.
