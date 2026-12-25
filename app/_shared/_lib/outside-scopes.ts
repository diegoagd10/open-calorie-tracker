import type { Area, AreaAccess } from './outside-access.model'

export const AREAS = ['food', 'water', 'weight', 'goals'] as const

export const SCOPES = [
  'food:read',
  'food:write',
  'water:read',
  'water:write',
  'weight:read',
  'weight:write',
  'goals:read',
  'goals:write',
] as const

const TITLES: Record<Area, string> = {
  food: 'Food',
  water: 'Water',
  weight: 'Weight',
  goals: 'Goals',
}

const CHANGES: Record<Area, string> = {
  food: 'Shows you each change in the chat first.',
  water: 'Saves the amount you tell it.',
  weight: 'Saves the weight you tell it.',
  goals: 'Shows you each change in the chat first.',
}

export const isAreaOf = (area: string, scope: string): boolean => scope.startsWith(`${area}:`)

export const describeArea = (
  area: Area,
  app: string,
  scopes: string[],
  granted: string[],
): AreaAccess => {
  const writes = scopes.includes(`${area}:write`)
  const available = granted.some((scope) => isAreaOf(area, scope))
  const on = writes || scopes.includes(`${area}:read`)
  return {
    area,
    title: TITLES[area],
    on,
    available,
    detail: on
      ? `Sees your ${area}. ${writes ? CHANGES[area] : `${app} can’t change it.`}`
      : available
        ? `${app} can’t see or change your ${area}.`
        : `${app} can’t see or change your ${area}. Connect it again to allow it.`,
  }
}
