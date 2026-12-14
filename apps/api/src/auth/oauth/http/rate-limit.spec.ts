import { expect, it } from 'vite-plus/test'
import { OAuthRateLimit } from './rate-limit.js'

it('limits requests by a bounded key for a minute without resetting a busy peer', () => {
  let now = 0
  const requests = new OAuthRateLimit(2, () => now)
  expect(requests.allow('A')).toBe(true)
  expect(requests.allow('A')).toBe(true)
  expect(requests.allow('A')).toBe(false)
  now = 59999
  expect(requests.allow('B')).toBe(true)
  expect(requests.allow('A')).toBe(false)
  now = 60000
  expect(requests.allow('A')).toBe(true)
  expect(requests.allow('B')).toBe(true)
  expect(requests.allow('B')).toBe(false)
})

it('refuses new keys rather than evicting busy peers until their windows close', () => {
  let now = 0
  const requests = new OAuthRateLimit(1, () => now)
  for (let i = 0; i < 4096; i++) expect(requests.allow(String(i))).toBe(true)
  expect(requests.allow('extra')).toBe(false)
  expect(requests.allow('0')).toBe(false)
  now = 60000
  expect(requests.allow('extra')).toBe(true)
})
