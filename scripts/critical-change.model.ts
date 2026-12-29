export type CriticalReason = {
  title: string
  harm: string
}

export type CriticalRule = CriticalReason & {
  files: RegExp
  lines?: RegExp
}

export type ChangedLine = {
  file: string
  line: number
  sign: '+' | '-'
  text: string
}

export type CriticalChange = CriticalReason & {
  lines: ChangedLine[]
}

export type CriticalChanges = {
  changes: CriticalChange[]
  lines: number
  files: number
}
