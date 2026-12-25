import { z } from 'zod'

export const GoalAmount = z.number().min(1).max(99_999).multipleOf(0.01)
