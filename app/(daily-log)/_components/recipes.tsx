'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { Dialog, DialogActions } from '../../_shared/_components/dialog'
import { RecipeList } from '../../_shared/_components/recipe-list'
import type { Day } from '../../_shared/_lib/day.model'
import { useSubmission } from '../../_shared/_lib/use-submission'
import { boxOf, formatTotal } from '../_lib/nutrition'
import { newPendingFood } from '../_lib/pending-food'
import type { Recipe } from '../_lib/recipe.model'
import { mealFrom } from '../_lib/recipe-meal'
import { deleteRecipe } from '../../_shared/_lib/recipes-actions'

type RecipesProps = { recipes: Recipe[]; day: Day }

export function Recipes({ recipes, day }: RecipesProps) {
  const router = useRouter()
  const [deleting, setDeleting] = useState<Recipe>()
  const { pending, error, submit, dismiss } = useSubmission(() => setDeleting(undefined))
  return (
    <>
      <RecipeList
        label="Recipes"
        empty="Open a meal and tap “Save as a recipe”."
        recipes={recipes.map((recipe) => {
          const { id, name, ingredients } = recipe
          const count = ingredients.length
          return {
            key: id,
            name,
            detail: `${count} ${count === 1 ? 'ingredient' : 'ingredients'} · ${formatTotal(ingredients, 'calories')} kcal`,
            foods: boxOf(ingredients.map((ingredient, index) => ({ id: index, ...ingredient }))),
            onLog: (): void => {
              newPendingFood({ name, newMeal: mealFrom(recipe, day) })
              router.push('/')
            },
            onDelete: (): void => setDeleting(recipe),
          }
        })}
      />
      {deleting && (
        <Dialog
          title={`Delete ${deleting.name}?`}
          description="The meals you logged with it stay."
          pending={pending}
          onDismiss={dismiss}
          onSubmit={() => void submit(() => deleteRecipe(deleting.id))}
        >
          {error && <Alert>{error}</Alert>}
          <DialogActions>
            <Button variant="secondary" disabled={pending} onClick={dismiss}>
              Cancel
            </Button>
            <Button type="submit" pending={pending}>
              Delete
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  )
}
