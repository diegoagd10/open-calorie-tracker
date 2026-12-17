import { MCP_OPERATIONS, mcpScope } from '@open-calorie-tracker/shared'
import { expect, it } from 'vite-plus/test'
import { userIdSchema } from './actors.js'
import { operationsFor } from './delegated.js'

it('gives both credentials exactly the selected tools for every subset of the 15 operations', () => {
  const userId = userIdSchema.parse(1)
  expect(MCP_OPERATIONS).toHaveLength(15)
  for (let mask = 0; mask < 2 ** MCP_OPERATIONS.length; mask++) {
    const operations = MCP_OPERATIONS.filter((_, i) => mask & (1 << i))
    const key = operationsFor({ kind: 'api-key', userId, scopes: [], keyId: 1, operations })
    const oauth = operationsFor({
      kind: 'oauth',
      userId,
      grantId: 'grant',
      clientId: 'client',
      permissions: operations.map(mcpScope),
    })
    if (key.join() !== operations.join() || oauth.join() !== operations.join()) {
      throw new Error(JSON.stringify({ operations, key, oauth }))
    }
  }
})
