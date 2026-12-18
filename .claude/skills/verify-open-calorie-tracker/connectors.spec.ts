import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { profiles } from '../../../apps/api/src/auth/oauth/clients.ts'
import { features } from './features.ts'

for (const [client, name, food, calories] of [
  ['claude', 'Claude', 'Oatmeal', 150],
  ['chatgpt', 'ChatGPT', 'Greek yogurt', 125],
] as const) {
  await test(`the ${name} setup example matches the issuer and links the rehearsal`, async () => {
    const profile = profiles.find((candidate) => candidate.name === name)
    assert.ok(profile)
    const page = await readFile(
      new URL(`../../../docs/connect-${client}.md`, import.meta.url),
      'utf8',
    )
    const example = page.match(/```json\n([\s\S]+?)\n```/)
    assert.ok(example?.[1])
    assert.deepEqual(JSON.parse(example[1]), {
      client_id: profile.id,
      redirect_uri: profile.redirectUri,
      token_endpoint_auth_method: profile.method,
    })
    assert.ok(page.includes('pnpm verify ' + client))
  })

  await test(`the ${name} rehearsal stays local and checks owner settings`, (t) => {
    const commands: string[] = []
    t.mock.method(childProcess, 'spawnSync', (_file: string, args: string[]) => {
      const command = args.join(' ')
      commands.push(command)
      const body = command.startsWith('api GET /v1/daily-log')
        ? { entries: [{ name: food, calories }], totals: { foodEntries: 1, calories } }
        : { enabled: false, connections: [] }
      return { status: 0, stdout: JSON.stringify({ aria: [food, 'ana'], status: 200, body }) }
    })
    features[client]()
    assert.ok(commands.includes('api GET /v1/settings/connections'))
    assert.ok(commands.includes('screenshot ' + client + '-settings.png --mobile'))
    assert.doesNotMatch(commands.join('\n'), /https?:\/\//)
  })
}
