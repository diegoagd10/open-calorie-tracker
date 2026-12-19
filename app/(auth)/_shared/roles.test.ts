import { describe, expect, it } from 'vite-plus/test'

import { isRole } from './roles'

describe('isRole', () => {
  it('accepts known roles', () => {
    expect(isRole('admin')).toBe(true)
    expect(isRole('user')).toBe(true)
  })

  it('rejects anything else', () => {
    expect(isRole('nope')).toBe(false)
    expect(isRole(undefined)).toBe(false)
  })
})
