import type ts from 'typescript'

export type FunctionBody = { file: string; body: ts.ConciseBody }

export type Place = { groups: string[]; cases: number; off: string }

export type Promised = {
  id: string
  place: string
  checks: string[]
  written: string[]
  exact: number
  cases: number
  earlyEnds: number
  off: string
}

type Helper = { name: string; checks: number }

export type Inventory = {
  promises: Promised[]
  helpers: Helper[]
  replacesExpect: string[]
}

export type Dropped = { id: string; loss: string }

export type Losses = { broken: string[]; dropped: Dropped[] }
