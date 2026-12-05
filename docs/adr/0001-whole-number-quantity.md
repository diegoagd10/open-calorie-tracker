# Whole-number Quantity so Entry totals are exact

Superseded by `0003-decimal-quantity.md`: a Quantity can have two decimals again.

A **Quantity** is a whole number from 1 to 20, and a **Per-serving value** has at most two decimals. Their product, the **Entry total**, therefore never has more than two decimals. The app stores it and shows it with up to two decimals, and dividing it by the Quantity gives back exactly what the user typed. Rounding to two decimals (`toTwoDecimals`, used by `totalOf` and `perServingOf` in `packages/shared`) only removes floating-point noise and never changes a value. It shifts the decimal point in the number's text instead of multiplying by 100, so a half such as 1.005 rounds up instead of turning into 100.4999… first.

## Considered Options

- **Half servings (steps of 0.5), totals rounded to one decimal.** This is what we did before. 12.3 × 0.5 = 6.15 can't be stored with one decimal, so the dialog's preview (tenths) and the stored total (hundredths) disagreed, and dividing a total by 1.5 didn't always give back the label value. We dropped it.
- **Half servings with three-decimal totals.** These are exact too, but they show numbers like 18.015 kcal that no label prints.

## Consequences

- Entries logged with a fractional Quantity before this change stay as they are. Their per-serving values are rounded to two decimals when they're read. To save one again, the user has to choose a whole number: `More servings` and `Fewer servings` round 1.5 to 2 or 1.
- Water and weight keep one decimal. They're never multiplied by a Quantity.
