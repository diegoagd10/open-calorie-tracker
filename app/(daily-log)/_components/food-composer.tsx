import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Composer } from '../../_shared/_components/composer'
import { parsePounds } from '../../_shared/_lib/pounds'
import { formatAmount, parseWaterAmount } from '../../_shared/_lib/water-amount'
import type { WaterContainer } from '../../_shared/_lib/water-container.model'
import type { Ingredient } from '../_lib/api/models'
import { formatDate } from '../_lib/format'
import { searchFoods } from '../_lib/food-search'
import type { Recipe } from '../_lib/recipe.model'
import { formatServings, formatTotal } from '../_lib/nutrition'
import type { Drink } from '../_lib/water-log.model'

type FoodComposerProps = {
  foods: Ingredient[]
  containers: WaterContainer[]
  recipes: Recipe[]
  day: string | undefined
  onLog: (name: string, ingredients: Ingredient[]) => void
  onDrink: (drink: Drink) => void
  onWeigh: (weight: number) => void
}

export function FoodComposer({
  foods,
  containers,
  recipes,
  day,
  onLog,
  onDrink,
  onWeigh,
}: FoodComposerProps) {
  const router = useRouter()
  const [text, setText] = useState('')
  const name = text.trim()
  const amount = parseWaterAmount(name.replace(/\s*(fl\s*)?oz$/i, ''))
  const matching = containers.filter((container) =>
    amount === undefined
      ? name !== '' && container.name.toLowerCase().includes(name.toLowerCase())
      : container.size === amount,
  )
  const drinks = matching.map(({ size, ...container }) => ({
    key: container.id,
    food: undefined,
    container: { shape: container.shape, size },
    title: container.name,
    detail: `Water · ${formatAmount(size)}`,
    onPick: (): void => onDrink({ amount: size, container }),
  }))
  const plainWater = {
    key: 'water',
    food: undefined,
    container: { shape: 'glass', size: amount ?? 1 },
    title: `${formatAmount(amount ?? 1)} of water`,
    detail: 'Log it now',
    onPick: (): void => onDrink({ amount: amount ?? 1 }),
  }
  const known = searchFoods(foods, text).map((food) => ({
    key: food.name,
    food: food.name,
    container: undefined,
    title: food.name,
    detail: `${formatServings(food)} · ${formatTotal([food], 'calories')} kcal`,
    onPick: (): void => onLog(food.name, [food]),
  }))
  const saved = recipes
    .filter(({ name: title }) => title.toLowerCase().includes(name.toLowerCase()))
    .map(({ id, name: title, ingredients }) => ({
      key: id,
      food: ingredients[0]?.name,
      container: undefined,
      title,
      detail: `Recipe · ${formatTotal(ingredients, 'calories')} kcal`,
      onPick: (): void => onLog(title, ingredients),
    }))
  const weight = parsePounds(name.replace(/\s*lbs?$/i, ''))
  const weighIns =
    weight === undefined
      ? []
      : [
          {
            key: 'weight',
            food: undefined,
            container: undefined,
            title: `${weight} lb`,
            detail: day ? `Save for ${formatDate(day)}` : 'Save as today’s weight',
            onPick: (): void => onWeigh(weight),
          },
        ]
  const other = {
    key: 'new food',
    food: undefined,
    container: undefined,
    title: `New food “${name}”`,
    detail: 'Type its label',
    onPick: (): void =>
      router.push(`/new-food?${new URLSearchParams({ name, ...(day && { day }) })}`),
  }
  return (
    <Composer
      label="Add food, water or weight"
      placeholder="Beef, 16 oz, 177.6 lb…"
      value={text}
      suggestions={
        amount !== undefined
          ? drinks.length
            ? [...drinks.slice(0, 1), ...weighIns]
            : [plainWater, ...weighIns]
          : weighIns.length
            ? weighIns
            : name
              ? [...drinks, ...saved, ...known, other]
              : [...saved, ...known]
      }
      onChange={setText}
    />
  )
}
