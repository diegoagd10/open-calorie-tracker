import { describe, expect, it } from 'vite-plus/test'
import {
  MAX_WATER_AMOUNT,
  createWaterEntrySchema,
  waterAmountInputSchema,
  waterEntrySchema,
} from './water'

describe('waterEntrySchema', () => {
  it.each([0.1, 12.5, 16, MAX_WATER_AMOUNT])('accepts %s fl oz', (amount) => {
    expect(waterEntrySchema.parse({ amount })).toEqual({ amount })
  })

  it.each([
    ['zero', { amount: 0 }],
    ['a negative amount', { amount: -8 }],
    ['more than the maximum', { amount: MAX_WATER_AMOUNT + 0.1 }],
    ['more than one decimal', { amount: 12.55 }],
    ['an amount sent as text', { amount: '16' }],
    ['a missing amount', {}],
  ])('rejects %s', (_case, body) => {
    expect(waterEntrySchema.safeParse(body).success).toBe(false)
  })
})

describe('createWaterEntrySchema', () => {
  it('accepts omission without adding a timestamp', () => {
    expect(createWaterEntrySchema.parse({ amount: 16 })).toEqual({ amount: 16 })
  })

  it.each(['2020-01-02T01:30:00.123Z', '2020-01-01T20:30:00-05:00'])(
    'accepts an explicit instant %s only for creation',
    (loggedAt) => {
      expect(createWaterEntrySchema.parse({ amount: 16, loggedAt })).toEqual({
        amount: 16,
        loggedAt,
      })
      expect(waterEntrySchema.parse({ amount: 16, loggedAt })).toEqual({ amount: 16 })
    },
  )
})

describe('waterAmountInputSchema', () => {
  it.each([
    ['8,5', 8.5],
    ['8.5', 8.5],
    ['.1', 0.1],
    [',5', 0.5],
    ['16', 16],
    [String(MAX_WATER_AMOUNT), MAX_WATER_AMOUNT],
  ])('reads %j as %s fl oz', (text, amount) => {
    expect(waterAmountInputSchema.parse(text)).toBe(amount)
  })

  it.each([
    '',
    '.',
    ',',
    '1.',
    '8,',
    '0',
    '1a2',
    '16 oz',
    '1.2.',
    '1.2,3',
    '-5',
    '7.25',
    '8,50',
    '129',
    '128.1',
    '256',
  ])('rejects %j instead of altering the amount', (text) => {
    expect(waterAmountInputSchema.safeParse(text).success).toBe(false)
  })
})
