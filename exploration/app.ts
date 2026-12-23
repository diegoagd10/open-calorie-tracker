import { existsSync, globSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Endpoint, Handler } from './endpoint.model.ts'
import { overNetwork } from './network.ts'
import { owner, receive } from './stand-ins.ts'

const STAND_INS = new URL('stand-ins.ts', import.meta.url).href
const REPLACED =
  /^(server-only|next\/(headers|cache|navigation)|@sentry\/nextjs)$|\/current-session$/
const ACTIONS = /-actions(\.ts)?$/
const OUTSIDE_CONTRACT = /^app\/\((auth|api-docs)\)\//

process.env.DATABASE_URL = 'file::memory:'

const actionNames = (file: string): string[] =>
  [...readFileSync(file, 'utf8').matchAll(/^export (?:const|async function) (\w+)/gm)].map(
    ([, name = '']) => name,
  )

registerHooks({
  resolve: (specifier, context, next) => {
    if (REPLACED.test(specifier)) return { url: STAND_INS, shortCircuit: true }
    if (!specifier.startsWith('.') || !context.parentURL) return next(specifier, context)
    const path = fileURLToPath(new URL(specifier, context.parentURL))
    const file = [path, `${path}.ts`, `${path}/index.ts`].find(
      (candidate) => candidate.endsWith('.ts') && existsSync(candidate),
    )
    if (!file) return next(specifier, context)
    const { href } = pathToFileURL(file)
    const isAction = ACTIONS.test(specifier) && !context.parentURL.endsWith('?over-network')
    return next(isAction ? `${href}?over-network` : href, context)
  },
  load: (url, context, next) => {
    if (!url.endsWith('?over-network')) return next(url, context)
    const file = fileURLToPath(url)
    const source = [
      `import * as actions from './${file.split('/').at(-1)}'`,
      `import { overNetwork } from '${new URL('network.ts', import.meta.url).href}'`,
      ...actionNames(file).map(
        (name) =>
          `export const ${name} = (...input) => overNetwork('${name}', () => actions.${name}(...input))`,
      ),
    ].join('\n')
    return { format: 'module', source, shortCircuit: true }
  },
})

const { database } = await import('../app/_shared/_lib/database.ts')
const schema = await import('../app/_shared/_lib/schema.ts')

const endpoints: Endpoint[] = []
for (const file of globSync('app/**/route.ts').sort()) {
  if (OUTSIDE_CONTRACT.test(file)) continue
  const route = file.replace(/^app|\/\([^)]+\)|\/route\.ts$/g, '')
  const path = new RegExp(`^${route.replace(/\[(\w+)\]/g, '(?<$1>[^/]+)')}$`)
  const handlers: Record<string, Handler> = await import(pathToFileURL(file).href)
  for (const [method, handle] of Object.entries(handlers))
    endpoints.push({ change: `${method} ${route}`, method, path, handle })
}

export const changes = [
  ...endpoints.map(({ change }) => change),
  ...globSync('app/**/_lib/*-actions.ts')
    .filter((file) => !OUTSIDE_CONTRACT.test(file))
    .flatMap(actionNames),
]

globalThis.fetch = async (input, init) => {
  const request = new Request(new URL(String(input), 'http://localhost'), init)
  const { pathname } = new URL(request.url)
  const endpoint = endpoints.find(
    ({ method, path }) => method === request.method && path.test(pathname),
  )
  if (!endpoint) throw new Error(`No route answers ${request.method} ${pathname}`)
  const { change, path, handle } = endpoint
  return overNetwork(change, () => {
    receive(request.headers)
    return handle(request, { params: Promise.resolve({ ...path.exec(pathname)?.groups }) })
  })
}

export const startEmpty = async (): Promise<void> => {
  const db = await database()
  for (const table of Object.values(schema)) await db.delete(table)
  await db.insert(schema.user).values(owner)
}
