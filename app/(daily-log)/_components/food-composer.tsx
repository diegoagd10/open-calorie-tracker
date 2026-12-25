import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Composer } from '../../_shared/_components/composer'
import { formatAmount, parseWaterAmount } from '../../_shared/_lib/water-amount'
import type { WaterContainer } from '../../_shared/_lib/water-container.model'
import type { Ingredient } from '../_lib/api/models'
import { searchFoods } from '../_lib/food-search'
import { formatServings, formatTotal } from '../_lib/nutrition'
import type { Drink } from '../_lib/water-log.model'

type FoodComposerProps = {
  foods: Ingredient[]
  containers: WaterContainer[]
  onLog: (food: Ingredient) => void
  onDrink: (drink: Drink) => void
}

export function FoodComposer({ foods, containers, onLog, onDrink }: FoodComposerProps) {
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
    onPick: (): void => onLog(food),
  }))
  const other = {
    key: 'new food',
    food: undefined,
    container: undefined,
    title: `New food “${name}”`,
    detail: 'Type its label',
    onPick: (): void => router.push(`/new-food?${new URLSearchParams({ name })}`),
  }
  return (
    <Composer
      label="Add food or water"
      placeholder="Beef, 2 eggs, 16 oz…"
      value={text}
      suggestions={
        amount !== undefined
          ? drinks.length
            ? drinks.slice(0, 1)
            : [plainWater]
          : name
            ? [...drinks, ...known, other]
            : known
      }
      onChange={setText}
    />
  )
}
