import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { DialogActions } from '../../_shared/_components/dialog'
import { Form, FormTitle } from '../../_shared/_components/form'
import { useSubmission } from '../../_shared/_lib/use-submission'
import type { MealIngredient } from '../_lib/api/models'
import { editIngredient } from '../_lib/food-requests'
import { formatTotal } from '../_lib/nutrition'
import { useFoodDraft } from '../_lib/use-food-draft'
import { FoodFields } from './food-fields'

type IngredientFormProps = {
  ingredient: MealIngredient
  onClose: () => void
  onTakeOut: (() => void) | undefined
  onDelete: () => void
}

export function IngredientForm({ ingredient, onClose, onTakeOut, onDelete }: IngredientFormProps) {
  const { pending, error, submit: send, dismiss } = useSubmission(onClose)
  const { food, fields, submit } = useFoodDraft(ingredient)
  return (
    <Form
      variant="panel"
      onSubmit={() =>
        submit(
          ({ fiber = null, sugar = null, sodium = null, ...edit }) =>
            void send((requestId) =>
              editIngredient(requestId, ingredient.id, { ...edit, fiber, sugar, sodium }),
            ),
        )
      }
    >
      <FormTitle
        food={ingredient.name}
        detail={`For one serving of ${ingredient.servingSize}`}
        calories={formatTotal([food ?? ingredient], 'calories')}
      />
      <FoodFields fields={fields} disabled={pending} />
      {error && <Alert>{error}</Alert>}
      <DialogActions>
        <Button variant="secondary" disabled={pending} onClick={dismiss}>
          Cancel
        </Button>
        <Button type="submit" pending={pending}>
          Save
        </Button>
      </DialogActions>
      {onTakeOut && (
        <Button variant="secondary" disabled={pending} onClick={onTakeOut}>
          Take out of the meal
        </Button>
      )}
      <Button variant="danger" disabled={pending} onClick={onDelete}>
        Delete
      </Button>
    </Form>
  )
}
