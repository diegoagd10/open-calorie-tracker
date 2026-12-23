import type { MessageResponse } from './message-response.model'

export type ApiAnswer = { status: number; data: unknown }

export type ApiFailure = { status: number; data: MessageResponse }

export type Answer<Contract> = Contract extends { status: infer Status; data: infer Data }
  ? { status: Status; data: Data }
  : never
