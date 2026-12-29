import type ts from 'typescript'

export type FunctionBody = { file: string; body: ts.ConciseBody }

type Checks = { certain: string[]; written: string[] }

export type Place = { groups: string[]; cases: number; off: string; hooks: Checks }

export type Promised = {
  id: string
  place: string
  own: number
  checks: string[]
  written: string[]
  exact: number
  cases: number
  earlyEnds: number
  off: string
}

type Helper = { name: string; checks: string[] }

export type Inventory = {
  promises: Promised[]
  helpers: Helper[]
  replacesExpect: string[]
}

export type Dropped = { id: string; loss: string }

export type Losses = { broken: string[]; dropped: Dropped[] }
