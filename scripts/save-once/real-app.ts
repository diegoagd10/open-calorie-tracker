import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type {
  BrokenCode,
  CreateRoute,
  DeleteRoute,
  RealApp,
  RealRequest,
  SavedRow,
} from '../save-once.model.ts'
import { SavedAnswer } from '../saved-answer.model.ts'

const ROUTES = 'app/(daily-log)/api/water-entries'
const SURVIVES_RESTART = /\/_shared\/_lib\/database$/

const standIn = (source: string): string => `data:text/javascript,${encodeURIComponent(source)}`
const STAND_INS = new Map([
  ['server-only', standIn('')],
  ['next/headers', standIn('export const headers = async () => globalThis.arriving.headers')],
  ['@sentry/nextjs', standIn('export const captureException = (error) => { throw error }')],
  [
    'current-session',
    standIn(
      'export const currentSession = async () => ({ user: { id: globalThis.arriving.userId } })',
    ),
  ],
])

let brokenCode: BrokenCode | undefined
let starts = 0

registerHooks({
  resolve: (specifier, context, next) => {
    const replaced = STAND_INS.get(specifier.replace(/^.*\/(?=current-session$)/, ''))
    if (replaced) return { url: replaced, shortCircuit: true }
    if (!specifier.startsWith('.') || !context.parentURL) return next(specifier, context)
    const path = fileURLToPath(new URL(specifier, context.parentURL))
    const file = [path, `${path}.ts`, `${path}/index.ts`].find(
      (candidate) => candidate.endsWith('.ts') && existsSync(candidate),
    )
    if (!file) return next(specifier, context)
    const { search } = new URL(context.parentURL)
    return next(pathToFileURL(file).href + (SURVIVES_RESTART.test(path) ? '' : search), context)
  },
  load: (url, context, next) => {
    if (!brokenCode || !url.includes(`${brokenCode.file}?`)) return next(url, context)
    const source = readFileSync(fileURLToPath(url), 'utf8')
    if (!source.includes(brokenCode.from))
      throw new Error(`${brokenCode.file} no longer has: ${brokenCode.from}`)
    return {
      format: 'module-typescript',
      source: source.replace(brokenCode.from, () => brokenCode?.to ?? ''),
      shortCircuit: true,
    }
  },
})

const { database } = await import('../../app/_shared/_lib/database.ts')
const { user, waterEntry } = await import('../../app/_shared/_lib/schema.ts')

const userId = (sender: number): string => `user-${sender}`

export const emptyDatabase = async (): Promise<void> => {
  const db = await database()
  await db.delete(user)
  const createdAt = new Date()
  for (const sender of [1, 2])
    await db.insert(user).values({
      id: userId(sender),
      name: '',
      email: userId(sender),
      createdAt,
      updatedAt: createdAt,
    })
}

export const savedRows = async (): Promise<SavedRow[]> => {
  const db = await database()
  const rows = await db.select().from(waterEntry).orderBy(waterEntry.id)
  return rows.map((row) => ({
    id: row.id,
    user: Number(row.userId.replace('user-', '')),
    amount: row.amount,
  }))
}

export const startApp = async (requestId: string, broken?: BrokenCode): Promise<RealApp> => {
  brokenCode = broken
  const start = `?start=${++starts}`
  const load = (file: string): string => pathToFileURL(`${ROUTES}/${file}`).href + start
  const { POST }: CreateRoute = await import(load('route.ts'))
  const { DELETE }: DeleteRoute = await import(load('[id]/route.ts'))

  const arrive = (sender: number, key: string): void => {
    const headers = new Headers({ 'Idempotency-Key': key })
    Object.assign(globalThis, { arriving: { userId: userId(sender), headers } })
  }

  const send = (sender: number): RealRequest => {
    const body = Promise.withResolvers<number>()
    const request: RealRequest = {
      outcome: { status: 'waiting', answer: 0 },
      bodyRead: false,
      sendBody: body.resolve,
    }
    const stream = new ReadableStream<Uint8Array>(
      {
        pull: async (controller: ReadableStreamDefaultController<Uint8Array>) => {
          request.bodyRead = true
          controller.enqueue(
            new TextEncoder().encode(JSON.stringify({ amount: await body.promise })),
          )
          controller.close()
        },
      },
      { highWaterMark: 0 },
    )
    arrive(sender, requestId)
    const init = { method: 'POST', body: stream, duplex: 'half' }
    const answered = async (): Promise<void> => {
      const response = await POST(new Request('http://localhost/api/water-entries', init))
      request.outcome =
        response.status === 201
          ? { status: 'answered', answer: SavedAnswer.parse(await response.json()).amount }
          : { status: response.status === 400 ? 'refused' : String(response.status), answer: 0 }
    }
    void answered()
    return request
  }

  const removeAll = async (sender: number): Promise<void> => {
    for (const { id } of (await savedRows()).filter((row) => row.user === sender)) {
      arrive(sender, crypto.randomUUID())
      const { status } = await DELETE(
        new Request(`http://localhost/api/water-entries/${id}`, { method: 'DELETE' }),
        { params: Promise.resolve({ id: String(id) }) },
      )
      if (status !== 204) throw new Error(`DELETE answered ${status}`)
    }
  }

  return { send, removeAll }
}
