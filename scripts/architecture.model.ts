import type { rules } from './architecture-rules.ts'

export type Rule = keyof typeof rules
export type Violation = { file: string; rule: Rule; detail: string }

type Feature = { kind: 'feature'; groups: string[] }
type SharedDomain = { kind: 'domain-shared'; groups: string[] }
type SharedApp = { kind: 'app-shared' }
type AppRoot = { kind: 'app-root' }

export type Owner = Feature | SharedDomain | SharedApp | AppRoot

export type Problem = { rule: Rule; detail: string }
export type Classified = { owner: Owner | null; problem: Problem | null }
