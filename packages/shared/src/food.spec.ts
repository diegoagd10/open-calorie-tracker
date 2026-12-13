import { describe, expect, it } from 'vite-plus/test'
import {
  MAX_FOOD_NAME_LENGTH,
  MAX_PER_SERVING,
  MAX_SERVING_SIZE_LENGTH,
  MAX_QUANTITY,
  MIN_QUANTITY,
  createFoodEntrySchema,
  nutrientInputsSchema,
  perServingInputSchema,
  foodEntrySchema,
  servingSizeSchema,
  updateFoodEntrySchema,
} from './food'

const NUTRIENTS = ['protein', 'carbohydrate', 'fat', 'fiber', 'sugar', 'sodium'] as const

const GREEK_YOGURT = {
  name: 'Greek yogurt with honey',
  servingSizeId: 7,
  quantity: 2,
  calories: 180,
  protein: 17,
  carbohydrate: 20,
  fat: 4,
  fiber: 0,
  sugar: 18,
  sodium: 85,
}

describe('quantity', () => {
  it('goes from 0.01 to 20', () => {
    expect([MIN_QUANTITY, MAX_QUANTITY]).toEqual([0.01, 20])
  })

  it.each([0.01, 0.5, 1.5, 2.62, 20])('keeps %s when creating and editing', (quantity) => {
    const input = { ...GREEK_YOGURT, quantity }

    expect(createFoodEntrySchema.parse(input)).toEqual(input)
    expect(updateFoodEntrySchema.parse(input)).toEqual(input)
  })

  it.each([0, 2.625, 20.01, 21])('rejects %s when creating and editing', (quantity) => {
    const input = { ...GREEK_YOGURT, quantity }

    expect(createFoodEntrySchema.safeParse(input).success).toBe(false)
    expect(updateFoodEntrySchema.safeParse(input).success).toBe(false)
  })
})

describe('foodEntrySchema', () => {
  it('accepts an entry with every nutrient, per serving', () => {
    expect(foodEntrySchema.parse(GREEK_YOGURT)).toEqual(GREEK_YOGURT)
  })

  it('accepts an entry without nutrients and with 0 kcal', () => {
    const coffee = { name: 'Black coffee', servingSizeId: 7, quantity: 1, calories: 0 }

    expect(foodEntrySchema.parse(coffee)).toEqual(coffee)
  })

  it('trims the name', () => {
    expect(foodEntrySchema.parse({ ...GREEK_YOGURT, name: '  Greek yogurt  ' }).name).toBe(
      'Greek yogurt',
    )
  })

  it.each([
    ['the longest name', { name: 'a'.repeat(MAX_FOOD_NAME_LENGTH) }],
    ['the minimum quantity', { quantity: MIN_QUANTITY }],
    ['the maximum quantity', { quantity: MAX_QUANTITY }],
    ['one decimal of calories', { calories: 12.5 }],
    ['two decimals of calories', { calories: 12.02 }],
    ['two decimals of a nutrient', { protein: 12.02 }],
    ['the most calories', { calories: MAX_PER_SERVING }],
    ['the most of a nutrient', { sodium: MAX_PER_SERVING }],
  ])('accepts %s', (_case, change) => {
    expect(foodEntrySchema.safeParse({ ...GREEK_YOGURT, ...change }).success).toBe(true)
  })

  it.each([
    ['an empty name', { name: '' }],
    ['a blank name', { name: '   ' }],
    ['a name that is too long', { name: 'a'.repeat(MAX_FOOD_NAME_LENGTH + 1) }],
    ['a missing serving size', { servingSizeId: undefined }],
    ['a serving size id sent as text', { servingSizeId: '7' }],
    ['a serving size id that is not a whole number', { servingSizeId: 1.5 }],
    ['zero quantity', { quantity: 0 }],
    ['a quantity with three decimals', { quantity: 2.625 }],
    ['a quantity above the maximum', { quantity: MAX_QUANTITY + 1 }],
    ['a quantity sent as text', { quantity: '1' }],
    ['missing calories', { calories: undefined }],
    ['negative calories', { calories: -1 }],
    ['calories with three decimals', { calories: 12.555 }],
    ['more calories than the maximum', { calories: MAX_PER_SERVING + 1 }],
    ['calories sent as text', { calories: '180' }],
    ['an unknown key', { source: 'manual' }],
  ])('rejects %s', (_case, change) => {
    expect(foodEntrySchema.safeParse({ ...GREEK_YOGURT, ...change }).success).toBe(false)
  })

  it.each(
    NUTRIENTS.flatMap((nutrient) =>
      [-1, 12.555, MAX_PER_SERVING + 0.01].map((value) => [nutrient, value] as const),
    ),
  )('rejects %s of %s', (nutrient, value) => {
    expect(foodEntrySchema.safeParse({ ...GREEK_YOGURT, [nutrient]: value }).success).toBe(false)
  })
})

describe('createFoodEntrySchema', () => {
  it('keeps existing normalization when the timestamp is omitted', () => {
    expect(createFoodEntrySchema.parse({ ...GREEK_YOGURT, name: '  Yogurt  ' })).toEqual({
      ...GREEK_YOGURT,
      name: 'Yogurt',
    })
  })

  it.each(['2020-01-02T01:30:00.123Z', '2020-01-01T20:30:00-05:00'])(
    'accepts an explicit instant %s only for creation',
    (loggedAt) => {
      expect(createFoodEntrySchema.parse({ ...GREEK_YOGURT, loggedAt })).toEqual({
        ...GREEK_YOGURT,
        loggedAt,
      })
      expect(foodEntrySchema.safeParse({ ...GREEK_YOGURT, loggedAt }).success).toBe(false)
    },
  )
})

describe('servingSizeSchema', () => {
  it('trims the name and leaves single spaces inside it', () => {
    expect(servingSizeSchema.parse({ name: '  1   bowl ' })).toEqual({ name: '1 bowl' })
  })

  it('keeps the case of the name', () => {
    expect(servingSizeSchema.parse({ name: '1 Cup (245 g)' })).toEqual({ name: '1 Cup (245 g)' })
  })

  it('accepts the longest name', () => {
    const name = 'a'.repeat(MAX_SERVING_SIZE_LENGTH)

    expect(servingSizeSchema.parse({ name })).toEqual({ name })
  })

  it.each([
    ['an empty name', { name: '' }],
    ['a blank name', { name: '   ' }],
    ['a name that is too long', { name: 'a'.repeat(MAX_SERVING_SIZE_LENGTH + 1) }],
    ['a missing name', {}],
    ['an unknown key', { name: '1 cup', userId: 2 }],
  ])('rejects %s', (_case, body) => {
    expect(servingSizeSchema.safeParse(body).success).toBe(false)
  })
})

describe('perServingInputSchema', () => {
  it.each([
    ['180', 180],
    ['0', 0],
    ['12.02', 12.02],
    ['12,5', 12.5],
    [',01', 0.01],
    [String(MAX_PER_SERVING), MAX_PER_SERVING],
  ])('reads %j as %s per serving', (text, value) => {
    expect(perServingInputSchema.parse(text)).toBe(value)
  })

  it.each([
    '',
    ' ',
    '.',
    '1,',
    '1.2.3.4',
    '12.555',
    '12,500',
    '1,000',
    '1.234,56',
    'abc-1,8',
    '1e3',
    '0x10',
    '10000',
    '9999.01',
  ])('rejects %j instead of altering the per-serving value', (text) => {
    expect(perServingInputSchema.safeParse(text).success).toBe(false)
  })
})

describe('nutrientInputsSchema', () => {
  const fields = {
    protein: '12,50',
    carbohydrate: '0',
    fat: '',
    fiber: '',
    sugar: '',
    sodium: '1.2',
  }

  it('distinguishes a blank nutrient from zero and keeps both decimal formats', () => {
    expect(nutrientInputsSchema.parse(fields)).toEqual({
      protein: 12.5,
      carbohydrate: 0,
      fat: undefined,
      fiber: undefined,
      sugar: undefined,
      sodium: 1.2,
    })
  })

  it.each([' ', '5,', '1,2.3', '-10', '12,345', '10000'])(
    'reports %j against the affected nutrient',
    (protein) => {
      const result = nutrientInputsSchema.safeParse({ ...fields, protein })
      expect(result.error?.issues.map(({ path }) => path)).toEqual([['protein']])
    },
  )
})
