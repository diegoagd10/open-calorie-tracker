type Checks = { certain: string[]; strict: string[]; written: string[] }

export type Place = { groups: string[]; cases: number; off: string; hooks: Checks }

export type Promised = {
  id: string
  place: string
  own: string[]
  hook: string[]
  strict: string[]
  written: string[]
  conditional: string[]
  cases: number
  earlyEnds: number
  off: string
}

type Helper = { name: string; checks: string[]; written: string[] }

export type Inventory = {
  promises: Promised[]
  helpers: Helper[]
  replacesExpect: string[]
}

export type Difference = { gone: string[]; gained: string[]; fewer: boolean }

export type Dropped = { id: string; loss: string }

export type Losses = { broken: string[]; dropped: Dropped[] }
