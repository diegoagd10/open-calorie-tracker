import type { AREAS, SCOPES } from './outside-scopes'

export type Area = (typeof AREAS)[number]

export type OutsideAccess = { userId: string; clientId: string; scopes: (typeof SCOPES)[number][] }

export type AreaAccess = {
  area: Area
  title: string
  detail: string
  on: boolean
  available: boolean
}

export type ToolOutput =
  | { deleted: boolean }
  | { entries: { id: number }[] }
  | { goals: { measure: string }[] }
  | { goalWeight: number }
  | { id: string | number }
  | { meals: { id: string }[] }
  | { measure: string }
  | { recipes: { id: string }[] }
  | { saveWith: string }
  | { weighIns: { date: string }[] }
  | { weight: number }

export type ToolAnswer<Output extends ToolOutput> = {
  content: { type: 'text'; text: string }[]
  structuredContent?: Output
  isError: boolean
}
