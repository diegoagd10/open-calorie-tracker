import { type DailyGoals, NUTRIENTS, type Nutrient } from '@open-calorie-tracker/shared'

type Goal<Key extends keyof DailyGoals> = { key: Key; label: string; unit: string; color: string }

export const NUTRIENT_GOALS: Goal<Nutrient>[] = NUTRIENTS.map(({ key, label, unit, goal }) => ({
  key,
  label: goal === 'limit' ? `${label} max` : label,
  unit,
  color: `var(--${key})`,
}))

export const GOALS: Goal<keyof DailyGoals>[] = [
  { key: 'calories', label: 'Calories', unit: 'kcal', color: 'var(--accent)' },
  ...NUTRIENT_GOALS,
  { key: 'water', label: 'Water', unit: 'fl oz', color: 'var(--water)' },
]
