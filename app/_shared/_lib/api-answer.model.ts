import type { ZodType } from 'zod'
import type { Problem } from './api/models'

export type ApiAnswer = { status: number; data: unknown }

export type Answer<Contract> = Contract extends { status: infer Status; data: infer Data }
  ? { status: Status; data: Data }
  : never

type Saved<Contract> = Contract extends { status: Problem['status'] }
  ? never
  : Contract extends { data: infer Data }
    ? Data
    : never

export type AnswerModel<Contract> = [Saved<Contract>] extends [void]
  ? []
  : [model: ZodType<Saved<Contract>>]
