import {
  type McpOperation,
  ENTRY_NOT_FOUND_MESSAGE,
  GENERIC_ERROR_MESSAGE,
} from '@open-calorie-tracker/shared'
import type { Contract, Replies } from './outcomes.js'

const replies = {
  denied: () => GENERIC_ERROR_MESSAGE,
  deleted: () => GENERIC_ERROR_MESSAGE,
  not_found: () => ENTRY_NOT_FOUND_MESSAGE,
  invalid_args: () => 'Invalid tool arguments',
  upstream: () => GENERIC_ERROR_MESSAGE,
  unexpected: () => GENERIC_ERROR_MESSAGE,
} satisfies Replies

const descriptions: Partial<Record<McpOperation, string>> = {
  get_meals:
    'Food entries for one local calendar day, including calories and nutrients. Use an IANA time zone.',
  get_food_entry: 'One of your food entries by ID, with calories and nutrients per serving.',
  log_food:
    'Log a food entry once. Generate one requestId UUID per entry and reuse it for every retry. The first saved entry wins. The serving size is created if needed. Use calories (kcal) and nutrients per serving (sodium in mg, others in g). Quantity is 0.01 to 20 servings. Omit unknown nutrients. loggedAt defaults to now.',
}

export const legacyOAuth: Contract = { replies, descriptions }
