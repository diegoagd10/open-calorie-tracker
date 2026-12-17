# Food

A user adds a food by hand on the Food Log: its name, a serving size, the number of servings, the calories per serving, and optional nutrients. The `Calories` total, the nutrient bars, and the `Daily log` list update at once. The user can then edit or delete the entry.

## Sub-features

- `food-dialog` opens `Add food` with an empty form, today's calories, and the amount to go.
- `food-serving-size-create` offers `Create “<name>”` for a serving size the user has not saved, and saves it with the food.
- `food-serving-size-pick` lists the user's saved serving sizes that match what is typed.
- `food-servings` steps the servings by 0.5, from 0.01 to 20, with `More servings` and `Fewer servings`, and multiplies the calories and nutrients.
- `food-nutrients` opens six optional fields per serving: protein, carbohydrate, fat, fiber, sugar, and sodium.
- `food-decimals` takes calories and nutrients per serving with up to two decimals, and shows every total with up to two decimals and no trailing zeros, as in `99.99` and `150`.
- `food-preview` names the total on the submit button, as in `Add 99.99 kcal`, and previews today's calories.
- `food-edit` opens an entry in `Edit food` and saves the changes in place.
- `food-delete` deletes an entry after the `Delete this food?` confirmation.

## How to get to it (user POV)

- Choose `Add food` under the Daily log on the Food Log, `/`.
- Choose a food entry in the `Entries` list to edit or delete it.

## Driving it with control-oct

Preconditions:

- A fresh `up`. Today has no entries and the seed user has no serving sizes.

```bash
C=.claude/skills/verify-open-calorie-tracker/control-oct.ts
TODAY=$(TZ=America/New_York date +%F)
$C login
$C click button "Add food"
$C type textbox "Food" "Greek yogurt"
$C type combobox "Serving size" cup
$C click button "Create “cup”"
$C click button "More servings"         # Servings 1.5
$C click button "More servings"         # Servings 2
$C click button "More servings"         # Servings 2.5
$C click button "More servings"         # Servings 3
$C type textbox "Calories per serving" 33,33
$C click button "Nutrients"
$C type textbox "Protein g" 12,02
$C snapshot                             # "3 × 33.33 kcal = 99.99 kcal", "With 99.99 kcal: 99.99 / 1,600 kcal", button "Add 99.99 kcal"
$C click button "Add 99.99 kcal"        # Entries has "Greek yogurt, 99.99 kcal"; Calories 99.99 / 1,600 kcal; Protein 36.06 / 120 g
$C click button "Add food"
$C type textbox "Food" Banana
$C type combobox "Serving size" cu
$C click button "cup"                   # the saved serving size, listed under "Matching serving sizes"
$C type textbox "Calories per serving" 105
$C click button "Add 105 kcal"
$C click button "Greek yogurt, 99.99 kcal"   # dialog "Edit food", Servings 3, "Calories per serving" 33.33, "Protein g" 12.02
$C click button "Fewer servings"        # Servings 2.5
$C click button "Fewer servings"        # Servings 2
$C click button "Save 66.66 kcal"
$C click button "Banana, 105 kcal"
$C click button "Delete"                # alertdialog "Delete this food?"
$C click button "Delete 105 kcal"
$C snapshot                             # Calories 66.66 / 1,600 kcal, Protein 24.04 / 120 g; Entries has only "Greek yogurt, 66.66 kcal" with "cup × 2"
$C api GET "/v1/daily-log?date=$TODAY&timeZone=America/New_York"   # one entry: Greek yogurt, servingSize cup, quantity 2, calories 66.66, protein 24.04
$C api GET /v1/serving-sizes            # [{name: cup}]
$C screenshot daily-log-food.png
```

End state that proves it works:

- The last snapshot and `daily-log-food.png` show `66.66 / 1,600 kcal`, `24.04 / 120 g` of protein, and one entry, `Greek yogurt`, `cup × 2`, `66.66 kcal`.
- `GET /v1/daily-log` for today returns that entry with `source` `manual`, `quantity` 2, `calories` 66.66, and `protein` 24.04, and `totals.foodEntries` 1.
- `GET /v1/serving-sizes` returns the `cup` that the first save created, once.

## Gotchas

- Calories and nutrients accept a comma or a point. Invalid values stay visible and block saving. A blank nutrient remains optional.
- Equivalent serving sizes such as `tazón` and `TAZÓN` share one suggestion. Long names wrap before the calories on mobile.
- Retrying a deleted food or water request within 30 days returns HTTP 410. The dialog reports the deletion and offers to close.
- The web app has no barcode scanner. Barcode lookup exists only in the API, as `GET /v1/products/:barcode` and the MCP tool available to authorized API keys and granular OAuth connections. It calls Open Food Facts at `OPEN_FOOD_FACTS_URL`, which `up` leaves at the real `https://world.openfoodfacts.org`. Do not call it in a proof. No production boundary mocks it in this instance.
- The API stores calories and nutrients per serving, as typed, and multiplies them by the servings when it reads them, with up to two decimals. `Edit food` shows them per serving, exactly as typed, at any number of servings. `GET /v1/daily-log` has the totals in each entry's `calories` and nutrients, and the typed values in `perServing`. See `docs/adr/0004-store-per-serving-values.md`.
- `Add food` stays disabled until the food has a name, a serving size, and a calorie value. `0` counts as a value. Typing a new serving size is enough. `Create` only marks it as new.
- A blank nutrient is stored as `null` and counts as 0 in the totals.
- The serving size list opens only once something is typed. It lists at most 5 matches.
- `Edit food` sends nothing when nothing changed, so `Save` closes the dialog without a request.
