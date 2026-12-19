import { describe, expect, it } from 'vite-plus/test'

import { GET } from './route'

describe('GET /api/hello', () => {
  it('returns the greeting the home page shows', async () => {
    const res = GET()

    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('application/json')
    expect(await res.json()).toEqual({ message: 'Goodbye, world!' })
  })
})
