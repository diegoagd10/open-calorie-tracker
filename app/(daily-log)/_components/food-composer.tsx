import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Composer } from '../../_shared/_components/composer'
import type { Ingredient } from '../_lib/api/models'
import { searchFoods } from '../_lib/food-search'
import { formatServings, formatTotal } from '../_lib/nutrition'

type FoodComposerProps = { foods: Ingredient[]; onLog: (food: Ingredient) => void }

export function FoodComposer({ foods, onLog }: FoodComposerProps) {
  const router = useRouter()
  const [text, setText] = useState('')
  const name = text.trim()
  const known = searchFoods(foods, text).map((food) => ({
    key: food.name,
    food: food.name,
    title: food.name,
    detail: `${formatServings(food)} · ${formatTotal([food], 'calories')} kcal`,
    onPick: (): void => onLog(food),
  }))
  const other = {
    key: 'new food',
    food: undefined,
    title: `New food “${name}”`,
    detail: 'Type its label',
    onPick: (): void => router.push(`/new-food?${new URLSearchParams({ name })}`),
  }
  return (
    <Composer
      label="Add food"
      placeholder="Beef, 2 eggs…"
      value={text}
      suggestions={name ? [...known, other] : known}
      onChange={setText}
    />
  )
}
