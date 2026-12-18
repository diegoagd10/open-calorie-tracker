export const control = '.claude/skills/verify-open-calorie-tracker/control-oct.ts'
export const cleanup = (url: string) =>
  `If this is your interrupted run, inspect ${control} down --dry-run --url ${url} then run ${control} down --url ${url} and retry. Otherwise use a separate checkout and free ports.`
export const alternative = (port: number) =>
  `Choose three consecutive unused ports, for example export OCT_URL=http://localhost:${port > 65520 ? port - 10 : port + 10} then retry pnpm verify. Do not stop unrelated processes.`
