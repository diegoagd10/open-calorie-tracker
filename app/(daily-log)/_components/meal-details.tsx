'use client'

import * as Sentry from '@sentry/nextjs'
import { useRouter } from 'next/navigation'
import { useEffectEvent, useLayoutEffect, useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button, IngredientButton } from '../../_shared/_components/button'
import { Heading } from '../../_shared/_components/heading'
import { FormActions } from '../../_shared/_components/form'
import { MealSummary } from '../../_shared/_components/meal-summary'
import { Messages } from '../../_shared/_components/messages'
import { ActionLink } from '../../_shared/_components/navigation-link'
import { Note } from '../../_shared/_components/note'
import { RowList } from '../../_shared/_components/stack'
import { ApiFailure } from '../../_shared/_lib/api-failure'
import { useSubmission } from '../../_shared/_lib/use-submission'
import type { Meal } from '../_lib/api/models'
import type { FoodChange } from '../_lib/food-changes.model'
import { markMealSeen } from '../_lib/food-requests'
import { formatTime } from '../_lib/format'
import { splitMeal, takeOut, titleOf, withChanges } from '../_lib/meal-view'
import { boxOf, formatServings, formatTotal, nutrientsOf } from '../_lib/nutrition'
import { newPendingFood } from '../_lib/pending-food'
import { saveMealAsRecipe } from '../../_shared/_lib/recipes-actions'
import { useFoodChanges } from '../_lib/use-food-changes'
import { IngredientForm } from './ingredient-form'

const LONGEST_NAME = 120

type MealDetailsProps = { meal: Meal; timeZone: string; back: string }

export function MealDetails({ meal: saved, timeZone, back }: MealDetailsProps) {
  const router = useRouter()
  const { changes, messages, start } = useFoodChanges([saved])
  const [openId, setOpenId] = useState<number>()
  const meal = withChanges([saved], changes).find(({ id }) => id === saved.id) ?? saved
  const { ingredients } = meal
  const name = titleOf(meal)
  const [isRecipe, setIsRecipe] = useState(false)
  const { pending, error, submit } = useSubmission(() => undefined)
  const several = ingredients.length > 1
  const open = ingredients.find(({ id }) => id === openId)
  const finish = (change: FoodChange): void => {
    newPendingFood(change)
    router.push(back)
  }
  const change = (next: FoodChange): void => {
    setOpenId(undefined)
    start(next)
  }

  const seen = useEffectEvent(async () => {
    if (!saved.isNew) return
    try {
      await markMealSeen(saved.id)
      router.refresh()
    } catch (failure) {
      Sentry.captureException(failure)
    }
  })
  useLayoutEffect(() => void seen(), [])

  const saveAsRecipe = (): void => {
    setIsRecipe(false)
    void submit(async () => {
      if ((await saveMealAsRecipe(meal.id, name.slice(0, LONGEST_NAME))) === 'no such meal')
        throw new ApiFailure('This meal no longer exists.')
      setIsRecipe(true)
    })
  }

  return (
    <>
      <Heading>{name}</Heading>
      <Note>{formatTime(meal.loggedAt, timeZone)}</Note>
      <MealSummary
        foods={boxOf(ingredients)}
        calories={formatTotal(ingredients, 'calories')}
        nutrients={nutrientsOf(ingredients).slice(0, 3)}
      />
      {open ? (
        <IngredientForm
          key={open.id}
          ingredient={open}
          onClose={() => setOpenId(undefined)}
          onTakeOut={
            several
              ? () => change({ name: open.name, arrangement: takeOut(meal, open.id) })
              : undefined
          }
          onDelete={() =>
            several
              ? change({ name: open.name, deletedIngredient: open.id })
              : finish({ name, deletedMeal: meal.id })
          }
        />
      ) : (
        <>
          <RowList>
            {ingredients.map((ingredient) => (
              <IngredientButton
                key={ingredient.id}
                name={ingredient.name}
                servings={formatServings(ingredient)}
                calories={formatTotal([ingredient], 'calories')}
                onClick={() => setOpenId(ingredient.id)}
              />
            ))}
          </RowList>
          <FormActions>
            <ActionLink href={`/meals/${meal.id}/join`}>Join with…</ActionLink>
            {several && (
              <Button
                variant="secondary"
                onClick={() => finish({ name, arrangement: splitMeal(meal) })}
              >
                Split the meal
              </Button>
            )}
            <Button variant="secondary" pending={pending} onClick={saveAsRecipe}>
              Save as a recipe
            </Button>
            <Button variant="danger" onClick={() => finish({ name, deletedMeal: meal.id })}>
              Delete
            </Button>
          </FormActions>
          {isRecipe && <Note live>{`${name} is one of your recipes.`}</Note>}
          {error && <Alert>{error}</Alert>}
        </>
      )}
      <Messages messages={messages} />
    </>
  )
}
