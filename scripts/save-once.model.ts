import type { ModelState } from './model-state.model.ts'

export type Rule = 'OneEntry' | 'SameAnswer' | 'NoResurrection' | 'UsersApart'

export type World = { design: string; requests: number; restarts: number }

export type ModelRun = { broken: string | undefined; steps: string[]; states: string }

export type TlcOutput = { stdout: string; stderr: string }

export type Step = { action: string; state: ModelState }

export type ReplayPlan = { paths: Step[][]; edges: number }

export type BrokenCode = { name: string; file: string; from: string; to: string }

type Outcome = { status: string; answer: number }

export type SavedRow = { id: number; user: number; amount: number }

export type RealState = { requests: Outcome[]; rows: Omit<SavedRow, 'id'>[] }

export type Mismatch = { steps: string[]; model: RealState; real: RealState }

export type RealRequest = {
  outcome: Outcome
  bodyRead: boolean
  sendBody: (amount: number) => void
}

export type CreateRoute = { POST: (request: Request) => Promise<Response> }

type EntryContext = { params: Promise<{ id: string }> }

export type DeleteRoute = {
  DELETE: (request: Request, context: EntryContext) => Promise<Response>
}

export type RealApp = {
  send: (user: number) => RealRequest
  removeAll: (user: number) => Promise<void>
}
