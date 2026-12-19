import { describe, expect, it } from 'vite-plus/test'

import { can, permissions, permissionsFor } from './permissions'

describe('can', () => {
  it('lets an admin do everything', () => {
    for (const permission of permissions) expect(can('admin', permission)).toBe(true)
  })

  it('lets a user work with meals but not reach admin', () => {
    expect(can('user', 'meals:read')).toBe(true)
    expect(can('user', 'meals:write')).toBe(true)
    expect(can('user', 'admin:access')).toBe(false)
    expect(can('user', 'users:manage')).toBe(false)
  })
})

describe('permissionsFor', () => {
  it('lists the grants of a role', () => {
    expect(permissionsFor('user')).toEqual(['meals:read', 'meals:write'])
  })
})
