export type ApiAnswer = { status: number; data: unknown }

export type Answer<Contract> = Contract extends { status: infer Status; data: infer Data }
  ? { status: Status; data: Data }
  : never
