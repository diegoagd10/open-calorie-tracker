import { describe, expect, it } from 'vite-plus/test'
import { profiles } from '../clients.js'
import { consentView } from './view.js'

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
    })
    it('omits write and offline controls when ' + client.name + ' asks only to read', () => {
      const page = consentView({ ...intent, scopes: ['meals:read'] }, 'synthetic', 200)
      expect(page).not.toContain('name="append"')
      expect(page).not.toContain('name="offline"')
      expect(page).toContain('Cancel')
    })
  }
})
