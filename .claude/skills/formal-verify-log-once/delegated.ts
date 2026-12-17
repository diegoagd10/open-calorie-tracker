import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect } from 'vite-plus/test'
import { FoodEntriesService } from '../../../apps/api/src/food-entries/food-entries.service.js'
import { claude } from '../../../apps/api/test/oauth-clients.js'
import { grantFixture, issued } from '../../../apps/api/test/oauth-grant.js'
import type { Step } from '../../formal-verification/graph.ts'

export const replayDelegated = async (path: Step[], lifetime: '30d' | 'never') => {
  const folder = await mkdtemp(join(tmpdir(), 'oct-log-once-'))
  try {
    const fixture = await grantFixture('file:' + join(folder, 'private.db'))
    const { app, access, database, approve, exchange, owner } = await fixture.open()
    try {
      const service = app.get(FoodEntriesService)
      const { query } = database.db
      const code = await approve(claude, ['meals:read', 'meals:append'], lifetime)
      const actor = await access.resolve((await issued(await exchange(code))).access_token)
      if (!actor) throw new Error('Expected an active grant')
      const requestId = randomUUID()
      const taken: string[] = []
      for (const { action, state } of path) {
        taken.push(action)
        const where = 'Delegated (' + lifetime + '): ' + taken.join(', ')
        if (action.startsWith('Append')) {
          const attempt = Number(action.slice('Append'.length))
          const response = service.append(actor, {
            requestId,
            name: 'Fruit',
            quantity: 1,
            calories: attempt * 100,
            servingSize: 'Size ' + attempt,
          })
          if (state['deleted'] || state['revoked']) {
            const result = await response.then(
              () => 'accepted',
              (error: unknown) => (error instanceof Error ? error.name : 'unknown'),
            )
            expect(result, where).toBe(state['revoked'] ? 'ForbiddenException' : 'GoneException')
          } else {
            const saved = await response
            expect([saved.calories / 100], where).toEqual(state['rows'])
            expect(saved.servingSize, where).toBe('Size ' + saved.calories / 100)
          }
        } else if (action === 'RemoveEntry') {
          const stored = await query.foodEntries.findFirst({ columns: { id: true } })
          if (!stored) throw new Error(where)
          await service.remove(owner.userId, stored.id)
        } else if (action === 'Disconnect') {
          await access.disconnect(owner, actor.grantId)
        } else if (action !== 'Delegate') throw new Error(where)
        const rows = await query.foodEntries.findMany({
          columns: { calories: true, servingSizeId: true },
        })
        const sizes = await query.servingSizes.findMany({ columns: { id: true, name: true } })
        const keys = await query.servingSizeKeys.findMany({
          columns: { servingSizeId: true, key: true },
        })
        const deleted = await query.deletedRequests.findMany({ columns: { type: true } })
        const grant = await query.oauthConnections.findFirst({ columns: { revokedAt: true } })
        expect(
          rows.map((row) => row.calories / 100),
          where,
        ).toEqual(state['rows'])
        expect(
          sizes.map((size) => Number(size.name.slice('Size '.length))),
          where,
        ).toEqual(state['servings'])
        expect(keys, where).toEqual(
          sizes.map((size) => ({ servingSizeId: size.id, key: size.name.toLowerCase() })),
        )
        for (const row of rows) expect(row.servingSizeId, where).toEqual(sizes[0]?.id)
        expect(deleted, where).toEqual(state['deleted'] ? [{ type: 'food' }] : [])
        if (!grant) throw new Error(where)
        expect(grant.revokedAt !== null, where).toBe(state['revoked'])
      }
    } finally {
      await app.close()
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}
