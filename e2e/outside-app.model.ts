import type { FoodPreview } from './food-preview.model'

export type OutsideApp = { id: string; redirect: string }

export type RegisteringApp = { name: string; redirect: string }

export type AccessRequest = { url: string; verifier: string }

export type TokenRequest = {
  grant_type: 'authorization_code' | 'refresh_token'
  client_id: string
  redirect_uri?: string
  code?: string
  code_verifier?: string
  refresh_token?: string
}

export type Reply = { status: number; challenge: string; body: string }

type NewFood = {
  name: string
  servingSize: string
  quantity: number
  calories: number
  protein: number
  carbohydrate: number
  fat: number
}

export type FoodRequest = {
  newMeals?: { name?: string; date?: string; time?: string; ingredients: NewFood[] }[]
  newIngredients?: { mealId: string; ingredient: NewFood }[]
  changedMeals?: { mealId: string; name?: string; date?: string; time?: string }[]
  changedIngredients?: { ingredientId: number; edit: { calories: number } }[]
  groupedMeals?: { mealId?: string; name?: string; ingredientIds: number[] }[]
  deletedMeals?: string[]
  deletedIngredients?: number[]
}

export type ToolInput = FoodRequest & {
  id?: number | string
  amount?: number
  requestId?: string
  date?: string
  time?: string
  timeZone?: string
  container?: string
  preview?: FoodPreview['preview']
  change?: FoodPreview['change']
  search?: string
  mealId?: string
  name?: string
  startDate?: string
  measure?: string
  type?: string
  goalWeight?: number
  weight?: number
  from?: string
}

export type ToolCall = { name: string; arguments: ToolInput }

export type ToolResult = { failed: boolean; text: string }
