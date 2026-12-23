import { setImmediate, setTimeout } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { emptyDatabase, savedRows, startApp } from './real-app.ts'
import type { ModelState } from '../model-state.model.ts'
import type {
  BrokenCode,
  Mismatch,
  RealRequest,
  RealState,
  ReplayPlan,
  Step,
} from '../save-once.model.ts'

const REFUSED_AMOUNT = 0
const USERS = new Map([
  ['Owner', 1],
  ['Other', 2],
])

const expected = (state: ModelState): RealState => ({
  requests: state.request
    .slice(0, state.arrived)
    .map((status, index) => ({ status, answer: state.answer[index] ?? 0 })),
  rows: state.created
    .filter((entry) => !state.deleted[entry - 1])
    .map((entry) => ({ user: state.sender[entry - 1] ?? 0, amount: entry })),
})

const observed = async (requests: RealRequest[]): Promise<RealState> => ({
  requests: requests.map(({ outcome, bodyRead }) =>
    outcome.status === 'waiting' && bodyRead ? { ...outcome, status: 'running' } : outcome,
  ),
  rows: (await savedRows()).map(({ user, amount }) => ({ user, amount })),
})

const walk = async (path: Step[], broken?: BrokenCode): Promise<Mismatch | undefined> => {
  await emptyDatabase()
  const requestId = crypto.randomUUID()
  let app = await startApp(requestId, broken)
  const requests: RealRequest[] = []
  const steps: string[] = []
  for (const { action, state } of path) {
    steps.push(action)
    const [, verb, target = ''] = /^(Arrive|Save|Refuse|Delete|Restart)(\w*)$/.exec(action) ?? []
    const user = USERS.get(target) ?? 0
    const request = requests[Number(target) - 1]
    if (verb === 'Arrive') requests.push(app.send(user))
    else if (verb === 'Delete') await app.removeAll(user)
    else if (verb === 'Restart') {
      app = await startApp(requestId, broken)
      for (const item of requests)
        if (item.outcome.status === 'waiting') item.outcome = { status: 'lost', answer: 0 }
    } else if (request) request.sendBody(verb === 'Save' ? Number(target) : REFUSED_AMOUNT)
    else throw new Error(`The replay does not know ${action}`)

    const model = expected(state)
    for (let turn = 0; turn < 5; turn++) await setImmediate()
    let real = await observed(requests)
    for (let wait = 0; wait < 20 && !isDeepStrictEqual(real, model); wait++) {
      await setTimeout(10)
      real = await observed(requests)
    }
    if (!isDeepStrictEqual(real, model)) return { steps, model, real }
  }
  return undefined
}

export const replay = async (
  { paths }: ReplayPlan,
  broken?: BrokenCode,
): Promise<Mismatch | undefined> => {
  for (const path of paths) {
    const mismatch = await walk(path, broken)
    if (mismatch) return mismatch
  }
  return undefined
}
