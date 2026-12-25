'use client'

import { useRouter } from 'next/navigation'
import { Button } from '../../_shared/_components/button'
import { Form } from '../../_shared/_components/form'
import type { Day } from '../../_shared/_lib/day.model'
import { newPendingFood } from '../_lib/pending-food'
import { useFoodDraft } from '../_lib/use-food-draft'
import { FoodFields } from './food-fields'

type NewFoodFormProps = { name: string; day: Day; back: string }

export function NewFoodForm({ name, day, back }: NewFoodFormProps) {
  const router = useRouter()
  const { fields, submit } = useFoodDraft({ name, quantity: 1 })
  return (
    <Form
      variant="page"
      onSubmit={() =>
        submit((food) => {
          newPendingFood({
            name: food.name,
            newMeal: {
              id: crypto.randomUUID(),
              ingredients: [food],
              tap: { at: new Date().toISOString(), ...day },
            },
          })
          router.push(back)
        })
      }
    >
      <FoodFields fields={fields} disabled={false} />
      <Button type="submit">Add food</Button>
    </Form>
  )
}
