import type { OutsideScope } from './outside-access.model'

export const SCOPES = ['water:read', 'water:write'] as const

const LABELS: Record<OutsideScope, string> = {
  'water:read': 'See your water.',
  'water:write': 'Log, change and delete water.',
}

export const describeAccess = (scopes: string[]): string[] =>
  SCOPES.filter((scope) => scopes.includes(scope)).map((scope) => LABELS[scope])
