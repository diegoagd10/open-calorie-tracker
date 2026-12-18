'use client'

import {
  type FoodEntryInput,
  type FoodLogEntry,
  GENERIC_ERROR_MESSAGE,
  MAX_FOOD_NAME_LENGTH,
  type ServingSize,
  normalizeServingSize,
  servingSizeKey,
  nutrientInputsSchema,
  perServingInputError,
  perServingInputSchema,
  toTwoDecimals,
  totalOf,
} from '@open-calorie-tracker/shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { requestJson } from '@/lib/request-json'
import { Alert } from '@/components/alert'
import { BUTTON, DialogHeader, GoalBar, SECONDARY_BUTTON } from '@/components/dialog-parts'
import { formatNumber } from '@/components/food-log/format'
import { useEntrySubmission } from '@/components/food-log/use-entry-submission'
import { ForkKnifeIcon, MinusIcon, PlusIcon, TrashIcon } from '@/components/icons'
import { Modal } from '@/components/modal'
import type { Outcome } from '@/components/requests'
import { useRequestId } from '@/components/use-request-id'
import { addFood, saveServingSize, updateFood } from './food-requests'
import {
  NO_NUTRIENTS,
  NUTRIENT_FIELDS,
  type NutrientValues,
  NutrientsSection,
} from './nutrients-section'
import { ServingSizeField, findServingSize } from './serving-size-field'
import {
  canDecreaseQuantity,
  canIncreaseQuantity,
  decreaseQuantity,
  goalStatus,
  increaseQuantity,
} from './quantity'

const PRIMARY_BUTTON = `${BUTTON} bg-accent text-on-accent disabled:bg-disabled disabled:text-on-disabled disabled:opacity-100`

const INPUT_BOX =
  'flex items-center gap-2 rounded-xl border border-line-strong bg-bg px-3.5 focus-within:border-accent focus-within:ring-3 focus-within:ring-focus'

const STEPPER = 'flex h-full w-11 items-center justify-center disabled:opacity-40'

type FoodDialogProps = {
  day: string | undefined
  isToday: boolean
  entry?: FoodLogEntry
  total: number
  goal: number
  onClose: () => void
  onSaved: () => void
  onDelete?: () => void
}

const submitLabel = (adding: boolean, complete: boolean, calories: number) => {
  if (!complete) return adding ? 'Add food' : 'Save'
  return `${adding ? 'Add' : 'Save'} ${formatNumber(calories)} kcal`
}

const SERVING_SIZES_KEY = ['serving-sizes']

const fieldText = (value: number | null) => (value === null ? '' : String(value))

export function FoodDialog({
  day,
  isToday,
  entry,
  total,
  goal,
  onClose,
  onSaved,
  onDelete,
}: FoodDialogProps) {
  const titleId = useId()
  const nameId = useId()
  const caloriesId = useId()
  const quantityLabelId = useId()
  const [initial] = useState(() =>
    entry === undefined
      ? { name: '', servingSize: '', quantity: 1, calories: '', nutrients: NO_NUTRIENTS }
      : {
          name: entry.name,
          servingSize: entry.servingSize,
          quantity: entry.quantity,
          calories: String(entry.perServing.calories),
          nutrients: Object.fromEntries(
            NUTRIENT_FIELDS.map(({ key }) => [key, fieldText(entry.perServing[key])]),
          ) as NutrientValues,
        },
  )
  const [name, setName] = useState(initial.name)
  const [servingSize, setServingSize] = useState(initial.servingSize)
  const [listOpen, setListOpen] = useState(false)
  const [quantity, setQuantity] = useState(initial.quantity)
  const [calories, setCalories] = useState(initial.calories)
  const [nutrients, setNutrients] = useState<NutrientValues>(initial.nutrients)
  const { pending, failed, add, prompt, notice, submit } = useEntrySubmission(day, isToday, onSaved)
  const requestId = useRequestId()

  const queryClient = useQueryClient()
  const servingSizesQuery = useQuery({
    queryKey: SERVING_SIZES_KEY,
    queryFn: () => requestJson<ServingSize[]>('/api/serving-sizes'),
    refetchOnMount: 'always',
  })
  const servingSizes = servingSizesQuery.data ?? []

  const perServing = perServingInputSchema.safeParse(calories).data
  const invalidCalories = calories !== '' && perServing === undefined
  const parsedNutrients = nutrientInputsSchema.safeParse(nutrients)
  const invalidNutrients = new Set(parsedNutrients.error?.issues.map(({ path }) => String(path[0])))
  const entryCalories = totalOf(perServing ?? 0, quantity)
  const others = toTwoDecimals(total - (entry?.calories ?? 0))
  const after = toTwoDecimals(others + entryCalories)
  const over = after > goal
  const complete =
    name.trim() !== '' &&
    normalizeServingSize(servingSize) !== '' &&
    perServing !== undefined &&
    parsedNutrients.success
  const unchanged =
    entry !== undefined &&
    name.trim() === initial.name &&
    servingSizeKey(servingSize) === servingSizeKey(initial.servingSize) &&
    quantity === initial.quantity &&
    perServing === entry.perServing.calories &&
    NUTRIENT_FIELDS.every(
      ({ key }) => parsedNutrients.data?.[key] === (entry.perServing[key] ?? undefined),
    )

  const close = () => !pending && (failed ? onSaved() : onClose())

  const save = async (loggedAt: string): Promise<Outcome> => {
    if (!complete) return 'failed'
    const known = servingSizesQuery.isFetched
      ? servingSizes
      : ((await servingSizesQuery.refetch()).data ?? [])
    let chosen = findServingSize(known, servingSize)
    if (chosen === undefined) {
      const saved = await saveServingSize(normalizeServingSize(servingSize))
      if (saved.servingSize === undefined) return saved.outcome
      chosen = saved.servingSize
      const added = saved.servingSize
      queryClient.setQueryData<ServingSize[]>(SERVING_SIZES_KEY, (current = []) => [
        ...current,
        added,
      ])
    }
    const input: FoodEntryInput = {
      name: name.trim(),
      servingSizeId: chosen.id,
      quantity,
      calories: perServing,
      ...parsedNutrients.data,
    }
    return entry === undefined
      ? addFood({
          ...input,
          requestId,
          loggedAt,
        })
      : updateFood(entry.id, input)
  }

  if (notice !== null) return notice
  return (
    <Modal labelledBy={titleId} onDismiss={close}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (!complete) return
          if (unchanged) onClose()
          else if (entry === undefined) add(save)
          else void submit(() => save(entry.loggedAt))
        }}
      >
        <DialogHeader
          titleId={titleId}
          title={entry === undefined ? 'Add food' : 'Edit food'}
          subtitle={
            entry === undefined
              ? `${formatNumber(total)} of ${formatNumber(goal)} kcal${isToday ? ' today' : ''} · ${goalStatus(total, goal)}`
              : entry.name
          }
          icon={
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-food-soft text-accent-text">
              <ForkKnifeIcon className="size-6" />
            </span>
          }
          onClose={close}
          disabled={pending}
        />
        <div className="flex flex-col gap-2">
          <GoalBar
            from={others}
            to={after}
            goal={goal}
            fill="var(--accent)"
            stripes={over ? 'var(--danger)' : 'var(--accent)'}
          />
          {perServing !== undefined && (
            <p className={`text-xs ${over ? 'text-danger-text' : 'text-fg-soft'}`}>
              With {formatNumber(entryCalories)} kcal: {formatNumber(after)} / {formatNumber(goal)}{' '}
              kcal{over && ` · ${formatNumber(toTwoDecimals(after - goal))} over`}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={nameId} className="text-sm font-medium">
            Food
          </label>
          <input
            id={nameId}
            type="text"
            autoComplete="off"
            placeholder="e.g. Greek yogurt with honey"
            maxLength={MAX_FOOD_NAME_LENGTH}
            disabled={pending}
            value={name}
            onChange={(event) => setName(event.target.value.slice(0, MAX_FOOD_NAME_LENGTH))}
            onFocus={() => setListOpen(false)}
            className={`${INPUT_BOX} h-12 outline-none placeholder:text-muted`}
          />
        </div>
        <ServingSizeField
          value={servingSize}
          onChange={setServingSize}
          servingSizes={servingSizes}
          open={listOpen}
          onOpenChange={setListOpen}
          disabled={pending}
          aside={
            <div className="flex flex-col gap-1.5">
              <span id={quantityLabelId} className="text-sm font-medium">
                Servings
              </span>
              {/* oxlint-disable-next-line local/no-comments */}
              {/* The fieldset only groups; it doesn't stretch its content, so the pill is a div. */}
              <fieldset aria-labelledby={quantityLabelId} className="m-0 min-w-0 border-0 p-0">
                <div className="flex h-12 items-center rounded-full border border-line-strong bg-bg">
                  <button
                    type="button"
                    aria-label="Fewer servings"
                    disabled={pending || !canDecreaseQuantity(quantity)}
                    onClick={() => setQuantity(decreaseQuantity(quantity))}
                    className={STEPPER}
                  >
                    <MinusIcon className="size-[18px]" />
                  </button>
                  <span aria-live="polite" className="min-w-9 text-center font-serif text-[22px]">
                    {formatNumber(quantity)}
                  </span>
                  <button
                    type="button"
                    aria-label="More servings"
                    disabled={pending || !canIncreaseQuantity(quantity)}
                    onClick={() => setQuantity(increaseQuantity(quantity))}
                    className={STEPPER}
                  >
                    <PlusIcon className="size-[18px]" />
                  </button>
                </div>
              </fieldset>
            </div>
          }
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={caloriesId} className="text-sm font-medium">
            Calories per serving
          </label>
          <div className={`${INPUT_BOX} h-14`}>
            <input
              id={caloriesId}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              disabled={pending}
              value={calories}
              onChange={(event) => setCalories(event.target.value)}
              aria-invalid={invalidCalories}
              aria-describedby={`${caloriesId}-hint`}
              onFocus={() => setListOpen(false)}
              className="w-full min-w-0 bg-transparent font-serif text-[28px] outline-none placeholder:text-muted"
            />
            <span className="text-sm text-muted">kcal</span>
          </div>
          <p
            id={`${caloriesId}-hint`}
            className={`text-xs ${invalidCalories ? 'text-danger-text' : 'text-muted'}`}
          >
            {invalidCalories
              ? perServingInputError('kcal')
              : perServing !== undefined && quantity !== 1
                ? `${formatNumber(quantity)} × ${formatNumber(perServing)} kcal = ${formatNumber(entryCalories)} kcal`
                : 'As printed on the label, for one serving.'}
          </p>
        </div>
        <NutrientsSection
          values={nutrients}
          invalid={invalidNutrients}
          onChange={setNutrients}
          disabled={pending}
        />
        {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
        <div
          className={`grid items-center gap-2 ${onDelete === undefined ? 'grid-cols-[auto_1fr]' : 'grid-cols-[auto_auto_1fr]'}`}
        >
          {onDelete !== undefined && (
            <button
              type="button"
              disabled={pending}
              onClick={onDelete}
              className="flex h-12 items-center gap-2 px-1 font-semibold text-danger-text disabled:opacity-60"
            >
              <TrashIcon className="size-5" />
              Delete
            </button>
          )}
          <button type="button" disabled={pending} onClick={close} className={SECONDARY_BUTTON}>
            Cancel
          </button>
          <button type="submit" disabled={pending || !complete} className={PRIMARY_BUTTON}>
            {entry === undefined && <PlusIcon className="size-5" />}
            {submitLabel(entry === undefined, complete, entryCalories)}
          </button>
        </div>
      </form>
      {prompt}
    </Modal>
  )
}
