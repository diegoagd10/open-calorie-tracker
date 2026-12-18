import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { REPO_ROOT, SOURCE_DIR, analyze, newFindings, type Finding } from './check-web-requests.ts'

type Files = Record<string, string>

const repoFile = (path: string): [string, string] => [
  path,
  readFileSync(join(REPO_ROOT, path), 'utf8'),
]

const LIBRARY = [
  repoFile('apps/web/src/lib/request-json.ts'),
  repoFile('apps/web/src/components/requests.ts'),
  repoFile('apps/web/src/clients/http.ts'),
  repoFile('apps/web/src/clients/daily-goals.ts'),
]

const sources = (files: Files) =>
  new Map([
    ...LIBRARY,
    ...Object.entries(files).map(([name, text]): [string, string] => [
      `${SOURCE_DIR}/${name}`,
      text,
    ]),
  ])

const shape = (findings: Finding[]) =>
  findings.map(({ rule, file, context }) => ({
    rule,
    file: file.slice(SOURCE_DIR.length + 1),
    context,
  }))

const findingsOf = (files: Files) => shape(analyze(sources(files)).findings)

const addedFindings = (base: Files, head: Files) =>
  shape(newFindings(analyze(sources(base)).findings, analyze(sources(head)).findings))

const ACTIONS = `'use server'

export async function saveGoals(calories: number) {
  return calories
}
`

const LEGACY_EFFECT = `'use client'
import { useEffect } from 'react'
import { sendRequest } from './requests'

export function useLegacy(id: string) {
  useEffect(() => {
    void sendRequest('PATCH', '/api/legacy/' + id)
  }, [id])
}
`

await test('A1 — a Server Component that reads through the server clients is allowed', () => {
  assert.deepEqual(
    findingsOf({
      'app/goals/page.tsx': `import { fetchDailyGoals } from '@/clients/daily-goals'

export default async function GoalsPage() {
  const response = await fetchDailyGoals('token')
  return <p>{response.status}</p>
}
`,
    }),
    [],
  )
})

await test('A2 — a read-only feature reads through useQuery and requestJson', () => {
  assert.deepEqual(
    findingsOf({
      'components/goals.tsx': `'use client'
import { useQuery } from '@tanstack/react-query'
import { requestJson } from '@/lib/request-json'

type Goals = { calories: number }

const loadGoals = () => requestJson<Goals>('/api/daily-goals')

export function Goals() {
  const inline = useQuery({
    queryKey: ['goals'],
    queryFn: () => requestJson<Goals>('/api/daily-goals'),
  })
  const referenced = useQuery({ queryKey: ['goals', 'referenced'], queryFn: loadGoals })
  return <p>{(inline.data?.calories ?? 0) + (referenced.data?.calories ?? 0)}</p>
}
`,
    }),
    [],
  )
})

await test('A3 — a write-only feature calls a Server Action from a user event or useMutation', () => {
  assert.deepEqual(
    findingsOf({
      'components/actions.ts': ACTIONS,
      'components/save.tsx': `'use client'
import { useMutation } from '@tanstack/react-query'
import { saveGoals } from './actions'

export function SaveButton() {
  return <button onClick={() => void saveGoals(1)}>Save</button>
}

export function SaveForm() {
  const mutation = useMutation({ mutationFn: saveGoals })
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        mutation.mutate(2)
      }}
    />
  )
}
`,
    }),
    [],
  )
})

await test('A4 — an effect that only synchronizes the UI is allowed', () => {
  assert.deepEqual(
    findingsOf({
      'components/title.tsx': `'use client'
import { useEffect } from 'react'

export function Title({ title }: { title: string }) {
  useEffect(() => {
    document.title = title
  }, [title])
  return null
}
`,
    }),
    [],
  )
})

await test('A5 — unchanged legacy code adds no findings', () => {
  const legacy = { 'components/use-legacy.ts': LEGACY_EFFECT }
  assert.equal(findingsOf(legacy).length, 1)
  assert.deepEqual(addedFindings(legacy, legacy), [])
})

await test('B1 — a raw browser fetch POST in a handler is reported', () => {
  assert.deepEqual(
    findingsOf({
      'components/raw.tsx': `'use client'

export function Raw() {
  return <button onClick={() => void fetch('/api/goals', { method: 'POST' })}>Save</button>
}
`,
    }),
    [{ rule: 'unmanaged-http', file: 'components/raw.tsx', context: 'Raw > onClick' }],
  )
})

await test('B2 — aliased fetch and an aliased Server Action in an effect are reported', () => {
  assert.deepEqual(
    findingsOf({
      'components/actions.ts': ACTIONS,
      'components/aliased.tsx': `'use client'

export function Aliased() {
  const go = fetch
  return <button onClick={() => void go('/api/goals', { method: 'POST' })}>Save</button>
}
`,
      'components/auto-save.tsx': `'use client'
import { useEffect } from 'react'
import { saveGoals as persist } from './actions'

export function AutoSave({ calories }: { calories: number }) {
  useEffect(() => {
    void persist(calories)
  }, [calories])
  return null
}
`,
    }),
    [
      { rule: 'unmanaged-http', file: 'components/aliased.tsx', context: 'Aliased > onClick' },
      {
        rule: 'automatic-write',
        file: 'components/auto-save.tsx',
        context: 'AutoSave > useEffect',
      },
    ],
  )
})

await test('B3 — a new caller of the existing sendRequest helper is one new finding', () => {
  const base = { 'components/use-legacy.ts': LEGACY_EFFECT }
  assert.deepEqual(
    addedFindings(base, {
      ...base,
      'components/remove.ts': `import { sendRequest } from './requests'

export const remove = (id: string) => sendRequest('DELETE', '/api/items/' + id)
`,
      'components/remove-button.tsx': `'use client'
import { remove } from './remove'

export function RemoveButton({ id }: { id: string }) {
  return <button onClick={() => void remove(id)}>Remove</button>
}
`,
    }),
    [
      {
        rule: 'unmanaged-http',
        file: 'components/remove-button.tsx',
        context: 'RemoveButton > onClick',
      },
    ],
  )
})

await test('B4 — a Server Action inside a query loader is an automatic write', () => {
  assert.deepEqual(
    findingsOf({
      'components/actions.ts': ACTIONS,
      'components/loader.tsx': `'use client'
import { useQuery } from '@tanstack/react-query'
import { saveGoals } from './actions'

export function Loader() {
  const query = useQuery({ queryKey: ['goals'], queryFn: () => saveGoals(1) })
  return <p>{query.data}</p>
}
`,
    }),
    [{ rule: 'automatic-write', file: 'components/loader.tsx', context: 'Loader > queryFn' }],
  )
})

await test('B5 — mutate in an effect and a Server Action during render are automatic writes', () => {
  assert.deepEqual(
    findingsOf({
      'components/actions.ts': ACTIONS,
      'components/automatic.tsx': `'use client'
import { useMutation } from '@tanstack/react-query'
import { useEffect } from 'react'
import { saveGoals } from './actions'

export function AutoMutate() {
  const { mutate } = useMutation({ mutationFn: saveGoals })
  useEffect(() => {
    mutate(1)
  }, [mutate])
  return null
}

export function SaveOnRender() {
  void saveGoals(3)
  return null
}
`,
    }),
    [
      {
        rule: 'automatic-write',
        file: 'components/automatic.tsx',
        context: 'AutoMutate > useEffect',
      },
      { rule: 'automatic-write', file: 'components/automatic.tsx', context: 'SaveOnRender' },
    ],
  )
})

await test('B6 — requestJson in an effect is an unmanaged read', () => {
  assert.deepEqual(
    findingsOf({
      'components/effect-read.tsx': `'use client'
import { useEffect, useState } from 'react'
import { requestJson } from '@/lib/request-json'

export function EffectRead() {
  const [calories, setCalories] = useState(0)
  useEffect(() => {
    void requestJson<number>('/api/calories').then(setCalories)
  }, [])
  return <p>{calories}</p>
}
`,
    }),
    [
      {
        rule: 'unmanaged-read',
        file: 'components/effect-read.tsx',
        context: 'EffectRead > useEffect',
      },
    ],
  )
})

await test('B7 — a browser module importing a privileged server client is reported', () => {
  assert.deepEqual(
    findingsOf({
      'components/privileged.tsx': `'use client'
import { get } from '@/clients/http'

export function Privileged() {
  return <button onClick={() => void get('/v1/me')}>Load</button>
}
`,
    }),
    [{ rule: 'privileged-import', file: 'components/privileged.tsx', context: '<module>' }],
  )
})

await test('B8 — a violation in a newly added file is new', () => {
  const base = { 'components/use-legacy.ts': LEGACY_EFFECT }
  assert.deepEqual(
    addedFindings(base, {
      ...base,
      'components/poll.tsx': `'use client'
import { useEffect } from 'react'

export function Poll() {
  useEffect(() => {
    void fetch('/api/poll', { cache: 'no-store' })
  }, [])
  return null
}
`,
    }),
    [{ rule: 'unmanaged-http', file: 'components/poll.tsx', context: 'Poll > useEffect' }],
  )
})

await test('B9 — a request reached through a hook wrapper and a timer callback is reported', () => {
  assert.deepEqual(
    findingsOf({
      'components/use-saver.ts': `import { sendRequest } from './requests'

export const useSaver = () => {
  const save = () => sendRequest('PUT', '/api/goals')
  return { save }
}
`,
      'components/saver.tsx': `'use client'
import { useEffect } from 'react'
import { useSaver } from './use-saver'

export function Saver() {
  const { save } = useSaver()
  useEffect(() => {
    setTimeout(() => void save(), 0)
  }, [save])
  return null
}
`,
    }),
    [{ rule: 'unmanaged-http', file: 'components/saver.tsx', context: 'Saver > useEffect' }],
  )
})

await test('B10 — every browser HTTP primitive is raw HTTP', () => {
  assert.deepEqual(
    findingsOf({
      'components/primitives.tsx': `'use client'

export function Primitives() {
  return (
    <>
      <button onClick={() => void window.fetch('/api/a', { method: 'POST' })} />
      <button onFocus={() => navigator.sendBeacon('/api/b')} />
      <button onBlur={() => new XMLHttpRequest()} />
      <button onKeyDown={() => new EventSource('/api/c')} />
    </>
  )
}
`,
    }),
    ['onClick', 'onFocus', 'onBlur', 'onKeyDown'].map((handler) => ({
      rule: 'unmanaged-http',
      file: 'components/primitives.tsx',
      context: `Primitives > ${handler}`,
    })),
  )
})

await test('B11 — a new component calling a legacy hook that loads in an effect is one new finding', () => {
  const hook = `'use client'
import { useEffect, useState } from 'react'
import { sendRequest } from '../requests'

export function useGoals() {
  const [goals, setGoals] = useState<Response>()
  useEffect(() => {
    void sendRequest('GET', '/api/goals').then(({ response }) => setGoals(response))
  }, [])
  return goals
}
`
  const caller = (name: string) => `'use client'
import { useGoals } from './use-goals'

export function ${name}() {
  return <span>{useGoals()?.status}</span>
}
`
  const base = {
    'components/settings/use-goals.ts': hook,
    'components/settings/goals-page.tsx': caller('GoalsPage'),
  }
  assert.deepEqual(
    addedFindings(base, { ...base, 'components/settings/goals-badge.tsx': caller('GoalsBadge') }),
    [
      {
        rule: 'unmanaged-http',
        file: 'components/settings/goals-badge.tsx',
        context: 'GoalsBadge',
      },
    ],
  )
})

await test('C1 — blank lines above an existing violation add no findings', () => {
  assert.deepEqual(
    addedFindings(
      { 'components/use-legacy.ts': LEGACY_EFFECT },
      { 'components/use-legacy.ts': LEGACY_EFFECT.replace('\nexport', '\n\n\n\nexport') },
    ),
    [],
  )
})

await test('C2 — a duplicated legacy call in the same function is one new finding', () => {
  assert.deepEqual(
    addedFindings(
      { 'components/use-legacy.ts': LEGACY_EFFECT },
      {
        'components/use-legacy.ts': LEGACY_EFFECT.replace(
          "    void sendRequest('PATCH', '/api/legacy/' + id)\n",
          "    void sendRequest('PATCH', '/api/legacy/' + id)\n    void sendRequest('PATCH', '/api/legacy/' + id)\n",
        ),
      },
    ),
    [
      {
        rule: 'unmanaged-http',
        file: 'components/use-legacy.ts',
        context: 'useLegacy > useEffect',
      },
    ],
  )
})

await test('C3 — removing one violation does not pay for a different one', () => {
  const button = (name: string) => `'use client'

export function ${name}() {
  return <button onClick={() => void fetch('/api/${name}', { method: 'POST' })}>Go</button>
}
`
  assert.deepEqual(
    addedFindings(
      { 'components/first.tsx': button('First') },
      { 'components/second.tsx': button('Second') },
    ),
    [{ rule: 'unmanaged-http', file: 'components/second.tsx', context: 'Second > onClick' }],
  )
})

await test('C4 — an unresolvable base revision is a setup error', () => {
  const run = spawnSync(process.execPath, [join(REPO_ROOT, 'scripts/check-web-requests.ts')], {
    cwd: REPO_ROOT,
    env: { ...process.env, WEB_REQUESTS_BASE: 'refs/heads/no-such-base-revision' },
    encoding: 'utf8',
  })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /setup error/)
})
