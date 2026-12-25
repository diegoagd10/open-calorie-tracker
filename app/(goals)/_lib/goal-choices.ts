import type { GoalChoice } from './goal-choice.model'

export const EVERY_DAY: GoalChoice[] = [
  {
    measure: 'calories',
    label: 'Calories',
    unit: 'kcal',
    tone: 'kcal',
    step: 50,
    suggested: 2000,
    picks: [1800, 2000, 2200],
  },
  {
    measure: 'water',
    label: 'Water',
    unit: 'fl oz',
    tone: 'drink',
    step: 8,
    suggested: 64,
    picks: [48, 64, 80],
  },
]

export const MACROS: GoalChoice[] = [
  {
    measure: 'protein',
    label: 'Protein',
    unit: 'g',
    tone: 'protein',
    step: 5,
    suggested: 50,
    picks: [],
  },
  {
    measure: 'carbohydrate',
    label: 'Carbs',
    unit: 'g',
    tone: 'carbs',
    step: 5,
    suggested: 275,
    picks: [],
  },
  { measure: 'fat', label: 'Fat', unit: 'g', tone: 'fat', step: 5, suggested: 78, picks: [] },
]

export const OTHERS: GoalChoice[] = [
  { measure: 'fiber', label: 'Fiber', unit: 'g', tone: 'fiber', step: 1, suggested: 28, picks: [] },
  { measure: 'sugar', label: 'Sugar', unit: 'g', tone: 'sugar', step: 5, suggested: 50, picks: [] },
  {
    measure: 'sodium',
    label: 'Sodium',
    unit: 'mg',
    tone: 'sodium',
    step: 100,
    suggested: 2300,
    picks: [],
  },
]
