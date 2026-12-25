'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button, PickButton } from '../../_shared/_components/button'
import { Form } from '../../_shared/_components/form'
import { LunchBox } from '../../_shared/_components/lunch-box'
import { Note } from '../../_shared/_components/note'
import { PickGrid } from '../../_shared/_components/stack'
import type { Meal } from '../_lib/api/models'
import { groupName, joinMeals, titleOf } from '../_lib/meal-view'
import { boxOf } from '../_lib/nutrition'
import { newPendingFood } from '../_lib/pending-food'
import { MealNameField } from './meal-name-field'

type JoinFormProps = { meals: Meal[]; picked: string; back: string }

export function JoinForm({ meals, picked, back }: JoinFormProps) {
  const router = useRouter()
  const [ids, setIds] = useState([picked])
  const [typed, setTyped] = useState<string>()
  const [rejected, setRejected] = useState(false)
  const joined = meals.filter(({ id }) => ids.includes(id))
  const name = typed ?? groupName(joined)
  return (
    <Form
      variant="page"
      onSubmit={() => {
        setRejected(true)
        if (!name.trim()) return
        const arrangement = joinMeals(joined, name.trim())
        newPendingFood({ name: name.trim(), arrangement })
        router.push(back)
      }}
    >
      <Note>Tap the ones that go in the same meal.</Note>
      <PickGrid>
        {meals.map((meal) => {
          const { id, ingredients } = meal
          const chosen = ids.includes(id)
          return (
            <PickButton
              key={id}
              label={titleOf(meal)}
              picked={chosen}
              onClick={() => setIds(chosen ? ids.filter((one) => one !== id) : [...ids, id])}
            >
              <LunchBox foods={boxOf(ingredients)} size="small" />
            </PickButton>
          )
        })}
      </PickGrid>
      {joined.length > 1 && (
        <LunchBox foods={boxOf(joined.flatMap(({ ingredients }) => ingredients))} size="day" />
      )}
      <MealNameField name={name} rejected={rejected} onChange={setTyped} />
      <Button type="submit" disabled={joined.length < 2}>
        Join
      </Button>
    </Form>
  )
}
