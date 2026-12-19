import { describe, expect, it } from 'vite-plus/test'

import { jsonError, readJsonObject } from './responses'

function post(body: string): Request {
  return new Request('http://localhost/', { method: 'POST', body })
}

describe('jsonError', () => {
  it('returns the status and a JSON error body', async () => {
    const res = jsonError(418, 'teapot')

    expect(res.status).toBe(418)
    expect(await res.json()).toEqual({ error: 'teapot' })
  })
})

describe('readJsonObject', () => {
  it('parses a JSON object', async () => {
    expect(await readJsonObject(post('{"a":1}'))).toEqual({ a: 1 })
  })

  it('returns null for invalid JSON, arrays and primitives', async () => {
    expect(await readJsonObject(post('not json'))).toBeNull()
    expect(await readJsonObject(post('[1]'))).toBeNull()
    expect(await readJsonObject(post('3'))).toBeNull()
  })
})
