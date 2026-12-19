import type { Role } from '../../_shared/roles'

export const permissions = ['meals:read', 'meals:write', 'admin:access', 'users:manage'] as const

export type Permission = (typeof permissions)[number]

const grants: Record<Role, readonly Permission[]> = {
  admin: permissions,
  user: ['meals:read', 'meals:write'],
}

export function permissionsFor(role: Role): readonly Permission[] {
  return grants[role]
}

export function can(role: Role, permission: Permission): boolean {
  return grants[role].includes(permission)
}
