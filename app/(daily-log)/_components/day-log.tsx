'use client'

import { useState } from 'react'
import { DayTotals } from '../../_shared/_components/day-totals'
import { MealGrid } from '../../_shared/_components/meal-grid'
import { Messages } from '../../_shared/_components/messages'
import { WaterLine } from '../../_shared/_components/water-line'
import type { DailyGoal } from '../../_shared/_lib/daily-goal.model'
import type { Day } from '../../_shared/_lib/day.model'
import { dateIn } from '../../_shared/_lib/follow-today'
import { formatNumber } from '../../_shared/_lib/formatters'
import { formatAmount } from '../../_shared/_lib/water-amount'
import type { WaterContainer } from '../../_shared/_lib/water-container.model'
import type { Ingredient, Meal, WaterEntry } from '../_lib/api/models'
import type { ShownMeal } from '../_lib/food-changes.model'
import { formatTime, formatTimeOn } from '../_lib/format'
import { joinMeals, titleOf, withChanges } from '../_lib/meal-view'
import { boxOf, formatTotal, nutrientsOf, progressOf } from '../_lib/nutrition'
import type { Recipe } from '../_lib/recipe.model'
import { mealFrom } from '../_lib/recipe-meal'
import { useFoodChanges } from '../_lib/use-food-changes'
import { useWaterLog } from '../_lib/use-water-log'
import { pathOnDay } from '../_lib/shown-day'
import { waterGoal } from '../_lib/water'
import { useWeighIn } from '../_lib/use-weigh-in'
import { FoodComposer } from './food-composer'
import { JoinDialog } from './join-dialog'

type DayLogProps = {
  meals: Meal[]
  eatenBefore: Ingredient[]
  water: WaterEntry[]
  containers: WaterContainer[]
  goals: DailyGoal[]
  recipes: Recipe[]
  day: Day
  today: string
}

export function DayLog({
  meals: saved,
  eatenBefore,
  water,
  containers,
  goals,
  recipes,
  day,
  today,
}: DayLogProps) {
  const { rows, total, add } = useWaterLog(water, day)
  const { changes, messages, start, retry, dismiss } = useFoodChanges(saved)
  const [joining, setJoining] = useState<ShownMeal[]>()
  const weighIn = useWeighIn(day.date, today)
  const goal = waterGoal(goals)
  const meals = withChanges(saved, changes)
  const isOnDay = ({ loggedAt, pending }: ShownMeal): boolean =>
    (pending?.newMeal?.tap.date ?? dateIn(new Date(loggedAt), day.timeZone)) === day.date
  const eaten = meals
    .filter((meal) => !meal.pending?.failed && isOnDay(meal))
    .flatMap(({ ingredients }) => ingredients)
  const join = (joined: Meal[], name: string): void =>
    start({ name, arrangement: joinMeals(joined, name) })

  const unsavedWater = rows
    .filter(({ state }) => state === 'not-saved' || state === 'not-deleted')
    .map(({ key, amount, state, retry: onRetry, dismiss: onDismiss }) => ({
      key,
      text: `${formatAmount(amount)} of water was not ${state === 'not-saved' ? 'saved' : 'deleted'}`,
      failed: true,
      onUndo: undefined,
      onRetry,
      onDismiss: state === 'not-saved' ? onDismiss : undefined,
    }))

  return (
    <>
      <DayTotals
        label="Calories and nutrients"
        calories={formatTotal(eaten, 'calories')}
        goal={progressOf(eaten, 'calories', goals)}
        nutrients={nutrientsOf(eaten)
          .filter(
            ({ measure }) =>
              !goals.some((one) => one.measure === measure && one.type === 'not_tracked'),
          )
          .map((nutrient) => ({ ...nutrient, goal: progressOf(eaten, nutrient.measure, goals) }))}
      />
      <WaterLine
        href={pathOnDay('/water', day.date, today)}
        amount={`${formatNumber(total)} of ${formatAmount(goal)}`}
        value={total}
        goal={goal}
        container={containers[0]}
        onAdd={({ size, ...container }) => add({ amount: size, container })}
      />
      <MealGrid
        title="Food"
        hint="Hold one and drag it onto another to join them."
        label="Meals"
        empty="No food yet."
        meals={meals.map((meal) => {
          const { id, loggedAt, ingredients, pending } = meal
          return {
            key: id,
            href: pending ? undefined : `/meals/${id}`,
            isNew: meal.isNew,
            title: titleOf(meal),
            calories: formatTotal(ingredients, 'calories'),
            time: (isOnDay(meal) ? formatTime : formatTimeOn)(
              loggedAt,
              pending?.newMeal?.tap.timeZone ?? day.timeZone,
            ),
            foods: boxOf(ingredients),
            note: pending ? (pending.failed ? 'Not saved' : 'Saving…') : '',
            onRetry: pending?.failed ? () => retry(pending) : undefined,
            onDismiss: pending?.failed ? () => dismiss(pending) : undefined,
          }
        })}
        onJoin={(dragged, target) => {
          const joined = meals.filter(({ id }) => id === dragged || id === target)
          const onto = joined.find(({ id }) => id === target)
          if (onto?.name && onto.ingredients.length > 1) join(joined, onto.name)
          else setJoining(joined)
        }}
      />
      {joining && (
        <JoinDialog
          meals={joining}
          onClose={() => setJoining(undefined)}
          onJoin={(name) => join(joining, name)}
        />
      )}
      <Messages messages={[...messages, ...unsavedWater, ...weighIn.messages]} />
      <FoodComposer
        foods={eatenBefore}
        containers={containers}
        onDrink={add}
        recipes={recipes}
        day={day.date === today ? undefined : day.date}
        onWeigh={weighIn.save}
        onLog={(name, ingredients) =>
          start({ name, newMeal: mealFrom({ name, ingredients }, day) })
        }
      />
    </>
  )
}
