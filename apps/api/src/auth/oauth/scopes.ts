import { isMcpScope } from '@open-calorie-tracker/shared'
import type { IssuerConfig } from '../../config/oauth.js'
import type { Permission } from '../policy/actors.js'

export const scopePermissions = (
  scopes: readonly string[],
  mode: IssuerConfig['mode'],
): Permission[] | null => {
  if (new Set(scopes).size !== scopes.length) return null
  const permissions = scopes.filter((scope) => scope !== 'offline_access')
  if (permissions.length === 0) return null
  if (mode === 'granular' && permissions.every(isMcpScope)) return permissions
  if (!permissions.includes('meals:read')) return null
  if (permissions.length === 1) return ['meals:read']
  return mode !== 'read' && permissions.length === 2 && permissions.includes('meals:append')
    ? ['meals:read', 'meals:append']
    : null
}
