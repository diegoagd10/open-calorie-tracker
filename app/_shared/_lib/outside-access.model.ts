import type { SCOPES } from './outside-scopes'

export type OutsideScope = (typeof SCOPES)[number]

export type OutsideAccess = { userId: string; scopes: OutsideScope[] }

export type ToolAnswer = { content: { type: 'text'; text: string }[]; isError: boolean }
