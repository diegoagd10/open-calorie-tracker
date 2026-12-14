import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { profiles } from '../../../apps/api/src/auth/oauth/clients.ts'

const guide = new URL('../../../docs/connect-chatgpt.md', import.meta.url)
const recipe = new URL('./features/chatgpt.md', import.meta.url)

await test('the ChatGPT setup example matches the client accepted by the issuer', async () => {
  const profile = profiles.find((client) => client.name === 'ChatGPT')
  assert.ok(profile)
  const page = await readFile(guide, 'utf8')
  const example = page.match(/```json\n([\s\S]+?)\n```/)
  assert.ok(example?.[1])
  assert.deepEqual(JSON.parse(example[1]), {
    client_id: profile.id,
    redirect_uri: profile.redirectUri,
    token_endpoint_auth_method: profile.method,
  })
})

await test('the ChatGPT rehearsal links to the setup guide and exercises owner settings', async () => {
  const instructions = await readFile(recipe, 'utf8')
  const relative = instructions.match(/\]\(([^)]+connect-chatgpt\.md)\)/)?.[1]
  assert.ok(relative)
  assert.equal(new URL(relative, recipe).href, guide.href)
  const script = instructions.match(/```bash\n([\s\S]+?)\n```/)?.[1]
  assert.ok(script)
  assert.match(script, /^\$C api GET \/v1\/settings\/connections$/m)
  assert.match(script, /^\$C screenshot [\w-]+\.png/m)
  assert.doesNotMatch(script, /https?:\/\//)
})
