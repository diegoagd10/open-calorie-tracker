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
    assert.ok(page.includes('(rehearsals.md)'))
  })

  await test(`the ${name} rehearsal stays local and checks owner settings`, (t) => {
    let redirect = false
    const commands: string[] = []
    t.mock.method(childProcess, 'spawnSync', (_file: string, args: string[]) => {
      const command = args.join(' ')
      commands.push(command)
      const body = command.startsWith('api GET /v1/daily-log')
        ? { entries: [{ name: food, calories }], totals: { foodEntries: 1, calories } }
        : { enabled: false, connections: [] }
      return {
        status: 0,
        stdout: JSON.stringify({
          url:
            redirect && command.endsWith('--mobile')
              ? 'http://localhost/weight'
              : command.includes('-breakfast.png')
                ? 'http://localhost/'
                : 'http://localhost/settings',
          aria: [food, '- heading "Settings" [level=1]', '- textbox "Username" [disabled]: ana'],
          status: 200,
          body,
        }),
      }
    })
    features[client]()
    assert.ok(commands.includes('api GET /v1/settings/connections'))
    const captured = commands.filter((cmd) => cmd.startsWith('screenshot '))
    assert.equal(captured.length, 2)
    const folder = /^screenshot (run-\d+-\d+)\//.exec(captured[0] ?? '')?.[1]
    assert.ok(folder)
    assert.deepEqual(captured, [
      'screenshot ' + folder + '/' + client + '-breakfast.png',
      'screenshot ' + folder + '/' + client + '-settings.png --mobile',
    ])
    assert.doesNotMatch(commands.join('\n'), /https?:\/\//)
    redirect = true
    assert.throws(() => features[client](), /unexpected page/)
  })
}

await test('OAuth off needs a successful browser tools read and no connected apps UI', (t) => {
  let access: unknown
  let extra = ''
  let diaryStatus = 200
  const empty = [
    '- region "Daily log":',
    '  - paragraph: No entries for this day',
    '- group "Calories":',
    '  - paragraph: 0 / 1,600 kcal',
    '  - paragraph: No Food Entries',
    '- group "Water":',
    '  - paragraph: 0 fl oz / 64 fl oz',
  ]
  let diary = empty
  t.mock.method(childProcess, 'spawnSync', (_file: string, args: string[]) => {
    const command = args.join(' ')
    const settings =
      command === 'click link Settings' ||
      command.includes('oauth-settings') ||
      (command === 'snapshot' && visited)
    if (command === 'click link Settings') visited = true
    return {
      status: 0,
      stdout: JSON.stringify({
        url: settings ? 'http://localhost/settings' : 'http://localhost/',
        aria: [
          settings ? '- heading "Settings" [level=1]' : '- heading "Food Log" [level=1]',
          ...(settings ? [extra] : diary),
        ],
        diaryStatus: [diaryStatus],
        status: command.includes('/v1/settings/connections') ? 200 : 404,
        body: { enabled: false, connections: [] },
        connectionAccess: access ? [access] : [],
      }),
    }
  })
  let visited = false
  const verify = () => {
    visited = false
    features.oauth()
  }
  assert.throws(verify, /connections\/tools/)
  access = { status: 503 }
  assert.throws(verify, /connections\/tools/)
  access = { status: 200, disabled: false }
  assert.throws(verify, /connections\/tools/)
  access = { status: 200, disabled: true }
  verify()
  diaryStatus = 503
  assert.throws(verify, /daily-log/)
  diaryStatus = 200
  for (diary of [
    empty.slice(2),
    [...empty, '- alert: Something went wrong. Please try again later.'],
    empty.map((line) => line.replace('0 /', '1 /')),
    empty.map((line) => line.replace('0 fl', '1 fl')),
  ])
    assert.throws(verify, assert.AssertionError)
  diary = empty
  for (extra of ['- region "Connected apps":', '- alert: Couldn’t load connected apps.'])
    assert.throws(verify, /connected apps/i)
})
