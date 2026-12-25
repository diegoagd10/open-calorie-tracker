import type { Ingredient, IngredientEdit, Meal, MealGroup } from './api/models'

export type MealChange = {
  newMeals: { id: string; name: string | null; loggedAt: string; ingredients: Ingredient[] }[]
  newIngredients: { mealId: string; ingredient: Ingredient }[]
  changedMeals: {
    mealId: string
    name?: string | undefined
    loggedAt?: string | undefined
  }[]
  changedIngredients: { ingredientId: number; edit: IngredientEdit }[]
  groupedMeals: MealGroup[]
  deletedMeals: string[]
  deletedIngredients: number[]
}

type MovedMeal = {
  name?: string | undefined
  date?: string | undefined
  time?: string | undefined
}

export type ChangeRequest = {
  newMeals: (MovedMeal & { ingredients: Ingredient[] })[]
  newIngredients: MealChange['newIngredients']
  changedMeals: (MovedMeal & { mealId: string })[]
  changedIngredients: MealChange['changedIngredients']
  groupedMeals: {
    mealId?: string | undefined
    name?: string | undefined
    ingredientIds: number[]
  }[]
  deletedMeals: string[]
  deletedIngredients: number[]
}

export type PlannedChange = { change: MealChange; before: Meal[]; after: Meal[] }
