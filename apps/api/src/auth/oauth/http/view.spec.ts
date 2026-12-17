import { describe, expect, it } from 'vite-plus/test'
import { profiles } from '../clients.js'
import { consentView, handoffView } from './view.js'

describe('connection permissions', () => {
  for (const client of profiles) {
    const intent = {
      client,
      scopes: ['meals:read', 'meals:append', 'offline_access'],
      expiresAt: Date.now() + 300_000,
    }
    it('shows a permission review before the ' + client.name + ' login', () => {
      const page = consentView(intent, 'synthetic', 200)
      expect(page).toContain('Open Calorie Tracker')
      expect(page).toContain('Connect ' + client.name)
      expect(page).toContain(client.redirectUri)
      expect(page).toContain('Read meals')
      expect(page).toContain('Log food')
      expect(page).toContain('serving sizes')
      expect(page).toContain('30 days')
      expect(page).toContain('90 days')
      expect(page).toContain('1 year')
      expect(page).toContain('Never')
      expect(page).toMatch(/name="lifetime" value="30d" checked/)
      expect(page).not.toContain('expires after 30 days')
      expect(page).toContain('Settings')
      expect(page).toMatch(/<details>\s*<summary><span class="start">Continue to sign in/)
      expect(page).toMatch(/<details>[\s\S]*name="password"[\s\S]*<\/details>/)
      expect(page).not.toMatch(/<input[^>]*name="append"[^>]*checked/)
      expect(page).toMatch(/<input[^>]*name="offline"[^>]*checked/)
      expect(page).not.toMatch(/<script|<iframe|<img|<link/)
    })
    it('keeps the selected scopes on a failed ' + client.name + ' sign-in', () => {
      const page = consentView(intent, 'synthetic', 401, ['meals:read', 'meals:append'])
      expect(page).toContain('<details open>')
      expect(page).toContain('role="alert"')
      expect(page).toMatch(/<input[^>]*name="append"[^>]*checked/)
      expect(page).not.toMatch(/<input[^>]*name="offline"[^>]*checked/)
      expect(page).toMatch(/name="lifetime" value="30d" checked/)
    })
    it('omits write and offline controls when ' + client.name + ' asks only to read', () => {
      const page = consentView({ ...intent, scopes: ['meals:read'] }, 'synthetic', 200)
      expect(page).not.toContain('name="append"')
      expect(page).not.toContain('name="offline"')
      expect(page).toContain('Cancel')
    })
  }
})

it('escapes the handoff callback so the browser keeps the authorization URL', () => {
  const redirect = `https://client.example/cb?code=a&b&state=x"y'z<w>&iss=https://oct.invalid/api/auth`
  const page = handoffView({ name: `A<B>&"'` }, redirect)
  const raw = /<meta http-equiv="refresh" content="0;url=([^"]*)">/.exec(page)?.[1]
  expect(raw).toBe(
    'https://client.example/cb?code=a&amp;b&amp;state=x&quot;y&#39;z&lt;w&gt;&amp;iss=https://oct.invalid/api/auth',
  )
  expect(page).toContain(`<a href="${raw}">Continue to A&lt;B&gt;&amp;&quot;&#39;</a>`)
  expect(page).toContain('Returning to A&lt;B&gt;&amp;&quot;&#39;…')
  expect(page).not.toMatch(/<script|<iframe|<img|<link|<form/)
  const decoded = raw?.replaceAll(/&(?:amp|lt|gt|quot|#39);/g, (entity) => {
    const text = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[entity.slice(1, -1)]
    if (!text) throw new Error('Unexpected HTML entity')
    return text
  })
  expect(decoded).toBe(redirect)
})

it('asks for each requested operation independently and restores the selection after a failed login', () => {
  const intent = {
    client: profiles[0],
    scopes: ['mcp:get_weight_history', 'mcp:log_water', 'offline_access'],
    expiresAt: Date.now() + 300_000,
  }
  const page = consentView(intent, 'synthetic', 200)
  expect(page).not.toContain('Read meals')
  expect(page).not.toContain('name="append"')
  expect(page).toMatch(/name="mcp:get_weight_history" value="yes"/)
  expect(page).toMatch(/name="mcp:log_water" value="yes">/)
  const retry = consentView(intent, 'synthetic', 401, ['mcp:log_water'], 'never')
  expect(retry).toMatch(/name="mcp:get_weight_history" value="yes">/)
  expect(retry).toMatch(/name="mcp:log_water" value="yes" checked>/)
  expect(retry).toMatch(/name="offline" value="yes">/)
  expect(retry).toMatch(/name="lifetime" value="never" checked/)
  expect(retry).not.toMatch(/name="lifetime" value="30d" checked/)
})
