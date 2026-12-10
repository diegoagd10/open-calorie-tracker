type NutrientDefinition = {
  key: string
  label: string
  unit: 'g' | 'mg'
  goal: 'target' | 'limit'
  defaultGoal: number
  openFoodFacts: string
}

export const NUTRIENTS = [
  {
    key: 'protein',
    label: 'Protein',
    unit: 'g',
    goal: 'target',
    defaultGoal: 120,
    openFoodFacts: 'proteins',
  },
  {
    key: 'carbohydrate',
    label: 'Carbohydrate',
    unit: 'g',
    goal: 'target',
    defaultGoal: 230,
    openFoodFacts: 'carbohydrates',
  },
  { key: 'fat', label: 'Fat', unit: 'g', goal: 'target', defaultGoal: 70, openFoodFacts: 'fat' },
  {
    key: 'fiber',
    label: 'Fiber',
    unit: 'g',
    goal: 'target',
    defaultGoal: 25,
    openFoodFacts: 'fiber',
  },
  {
    key: 'sugar',
    label: 'Sugar',
    unit: 'g',
    goal: 'limit',
    defaultGoal: 50,
    openFoodFacts: 'sugars',
  },
  {
    key: 'sodium',
    label: 'Sodium',
    unit: 'mg',
    goal: 'limit',
    defaultGoal: 2300,
    openFoodFacts: 'sodium',
  },
] as const satisfies readonly NutrientDefinition[]

export type NutrientInfo = (typeof NUTRIENTS)[number]

export type Nutrient = NutrientInfo['key']

export const nutrientRecord = <T>(valueOf: (nutrient: NutrientInfo) => T) =>
  Object.fromEntries(NUTRIENTS.map((nutrient) => [nutrient.key, valueOf(nutrient)])) as Record<
    Nutrient,
    T
  >
