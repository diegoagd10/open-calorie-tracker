# Open Calorie Tracker

Tracks what a user eats and drinks each day against their daily goals.

## Language

### Food

**Food entry**:
One food the user ate, logged on a day with its **Serving size** and **Quantity**.
_Avoid_: Meal, log item

**Serving size**:
The portion a food's label describes its calories and nutrients for, such as "1 slice" or "100 g".
_Avoid_: Unit, portion

**Quantity**:
How many servings of the **Serving size** the user ate in one **Food entry**.
_Avoid_: Servings, portions, amount

**Nutrient**:
A value a food label gives besides calories, such as protein or sodium. Each one is defined once, with its unit and default goal, in `packages/shared/src/nutrients.ts`.
_Avoid_: Macro

**Per-serving value**:
Calories or a nutrient as the label gives them for one **Serving size**.
_Avoid_: Per unit

**Entry total**:
A **Per-serving value** multiplied by the **Quantity** of a **Food entry**, rounded to two decimals.
_Avoid_: Total calories

### Logging

**Request id**:
A UUID a client makes for one intent to log an entry, such as one Add dialog, and sends with every retry, so that the entry is logged once. See `docs/adr/0002-log-an-entry-once.md`.
_Avoid_: Idempotency key, attempt
