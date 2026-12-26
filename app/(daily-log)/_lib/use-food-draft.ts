import { useState } from 'react'
import { formatNumber } from '../../_shared/_lib/formatters'
import {
  MealNameMax,
  PerServing,
  PerServingMax,
  Quantity,
  QuantityMax,
  QuantityMin,
  ingredientServingSizeMax,
} from './api/models'
import type { Ingredient } from './api/models'
import type { FoodDraft, FoodField } from './food-draft.model'
import { NUTRIENTS } from './nutrition'

const DECIMALS = 'with up to two decimal places.'
const NAME_MESSAGE = 'Type the name of the food.'
const SERVINGS_MESSAGE = `Enter ${QuantityMin} to ${QuantityMax} ${DECIMALS}`
const MEASURE_MESSAGE = `Enter 0 to ${formatNumber(PerServingMax)} ${DECIMALS}`

const FIELDS: Pick<FoodField, 'key' | 'label' | 'inputMode' | 'maxLength'>[] = [
  { key: 'name', label: 'Food', inputMode: 'text', maxLength: MealNameMax },
  {
    key: 'servingSize',
    label: 'Serving size',
    inputMode: 'text',
    maxLength: ingredientServingSizeMax,
  },
  { key: 'quantity', label: 'Servings', inputMode: 'decimal' },
  { key: 'calories', label: 'Calories (kcal)', inputMode: 'decimal' },
  ...NUTRIENTS.map(({ measure, label, unit }): Pick<FoodField, 'key' | 'label' | 'inputMode'> => ({
    key: measure,
    label: `${label} (${unit})`,
    inputMode: 'decimal',
  })),
]

export const useFoodDraft = (start: Partial<Ingredient>): FoodDraft => {
  const [texts, setTexts] = useState(
    FIELDS.map(({ key }) => ({ key, value: String(start[key] ?? '') })),
  )
  const [rejected, setRejected] = useState(false)
  const textOf = (key: FoodField['key']): string =>
    (texts.find((text) => text.key === key)?.value ?? '').trim()
  const amountOf = (key: FoodField['key']): number | undefined => {
    if (!/^(\d+|\d*[.,]\d+)$/.test(textOf(key))) return undefined
    const amount = Number(textOf(key).replace(',', '.'))
    return (key === 'quantity' ? Quantity : PerServing).safeParse(amount).data
  }
  const messageFor = (key: FoodField['key']): string | undefined => {
    if (key === 'name') return textOf(key) ? undefined : NAME_MESSAGE
    if (key === 'quantity') return amountOf(key) === undefined ? SERVINGS_MESSAGE : undefined
    const optional = key !== 'calories' && !textOf(key)
    if (key === 'servingSize' || optional || amountOf(key) !== undefined) return undefined
    return MEASURE_MESSAGE
  }
  const [quantity, calories] = [amountOf('quantity'), amountOf('calories')]
  const [fiber, sugar, sodium] = [amountOf('fiber'), amountOf('sugar'), amountOf('sodium')]
  const wrong = FIELDS.some(({ key }) => messageFor(key) !== undefined)
  const food =
    wrong || quantity === undefined || calories === undefined
      ? undefined
      : {
          name: textOf('name'),
          servingSize: textOf('servingSize') || '1 serving',
          quantity,
          calories,
          protein: amountOf('protein') ?? 0,
          carbohydrate: amountOf('carbohydrate') ?? 0,
          fat: amountOf('fat') ?? 0,
          ...(fiber !== undefined && { fiber }),
          ...(sugar !== undefined && { sugar }),
          ...(sodium !== undefined && { sodium }),
        }

  return {
    food,
    fields: FIELDS.map((field) => ({
      ...field,
      value: texts.find(({ key }) => key === field.key)?.value ?? '',
      error: rejected ? messageFor(field.key) : undefined,
      onChange: (value) =>
        setTexts(texts.map((text) => (text.key === field.key ? { key: field.key, value } : text))),
    })),
    submit: (save) => {
      setRejected(true)
      if (food) save(food)
    },
  }
}
