import { describe, expect, it } from 'vite-plus/test'

import { GET } from './route'

function permissionsOf(query: string): Response {
  return GET(new Request(`http://localhost/api/auth/permissions${query}`))
}

describe('GET /api/auth/permissions', () => {
  it('returns the permissions of a known role', async () => {
    const res = permissionsOf('?role=user')

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ role: 'user', permissions: ['meals:read', 'meals:write'] })
  })

  it('returns 400 for an unknown or missing role', async () => {
    const unknown = permissionsOf('?role=nope')
    expect(unknown.status).toBe(400)
    expect(await unknown.json()).toEqual({
      error: 'Unknown role "nope", expected one of: admin, user',
    })
    expect(permissionsOf('').status).toBe(400)
  })
})
