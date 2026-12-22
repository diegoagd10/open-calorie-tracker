import type { rules } from './sql-rules.ts'

export type Rule = keyof typeof rules
export type Violation = { file: string; line: number; rule: Rule; detail: string }
