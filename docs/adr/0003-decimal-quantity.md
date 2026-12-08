# Decimal Quantity, with Entry totals rounded to two decimals

Supersedes `0001-whole-number-quantity.md`.

The storage of the Entry total is superseded by `0004-store-per-serving-values.md`: a Food entry now stores the Per-serving value, and `Edit food` gives back what was typed.

Labels describe a serving that people often eat only part of, such as half a cup. So a **Quantity** is a number from 0.01 to 20 with at most two decimals (`MIN_QUANTITY`, `MAX_QUANTITY` and `quantity` in `foodEntrySchema`, `packages/shared/src/food.ts`). The same rule applies to adding and editing a Food entry, both through the REST API and through the MCP tools. In the Add food and Edit food dialogs, `More servings` and `Fewer servings` step by 0.5 (`QUANTITY_STEP` in `apps/web/src/components/food/quantity.ts`) and stop at 0.01 and 20. A step keeps the decimals it started from, so 2.62 becomes 3.12. Other values, such as 2.62, come from the API.

The **Entry total** is the **Per-serving value** times the Quantity, rounded to two decimals by `totalOf` (`toTwoDecimals` in `packages/shared`). With a whole Quantity, nothing is rounded away, as `0001` explains. With a decimal Quantity, the product can have up to four decimals, and the rounding changes it: 12.01 × 0.5 = 6.005, which is stored as 6.01.

## Considered Options

- **Whole-number Quantity.** `0001` chose this, so that every Entry total was exact and dividing it by the Quantity gave back what the user typed. But it could not log half a serving, which users eat. We dropped it.
- **Half servings only (steps of 0.5).** This covers the dialog's stepper, but an MCP client or the API can send amounts such as 2.62 servings. Two decimals match the precision of the Per-serving values.
- **Storing the Per-serving value as well as the Entry total.** This would make `Edit food` exact again, but every entry would need a migration and two sources of truth. We have not done this.

## Consequences

- `Edit food` shows the Per-serving value as `perServingOf(total, quantity)`. With a decimal Quantity, that can be off from what the user typed by 0.01 or more: 12.01 and 12.02 at 0.5 are both stored as 6.01 and read back as 12.02. `packages/shared/src/food-amounts.spec.ts` marks recovering distinct values as `todo`.
- Daily totals add stored Entry totals, which each have at most two decimals, so they stay exact to the cent.
- No migration was needed. `quantity` was already a `REAL` column.
