import { describe, expect, it } from 'vite-plus/test'

import { POST } from './route'

function login(body: unknown): Promise<Response> {
  return POST(
    new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
}

describe('POST /api/auth/login', () => {
  it('returns 200 with the user and role for valid credentials', async () => {
    const res = await login({ email: 'user@example.com', password: 'user123' })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      user: { email: 'user@example.com', name: 'Uma User', role: 'user' },
      role: 'user',
    })
  })

  it('returns 401 for invalid credentials', async () => {
    const res = await login({ email: 'user@example.com', password: 'nope' })

    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'Invalid email or password' })
  })

  it('returns 400 for a malformed body', async () => {
    expect((await login('not json')).status).toBe(400)
    expect((await login({ email: 'user@example.com' })).status).toBe(400)
  })
})
