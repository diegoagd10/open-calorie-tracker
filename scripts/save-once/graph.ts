import { ModelState } from '../model-state.model.ts'
import type { ReplayPlan, Step } from '../save-once.model.ts'

const stateOf = (label: string): ModelState => {
  const fields = label
    .replaceAll('\\n', '\n')
    .replaceAll('\\"', '"')
    .replaceAll('\\\\', '\\')
    .replaceAll('<<', '[')
    .replaceAll('>>', ']')
    .replaceAll('TRUE', 'true')
    .replaceAll('FALSE', 'false')
    .replaceAll(/^\/\\ (\w+) = /gm, '"$1": ')
    .split('\n')
  return ModelState.parse(JSON.parse(`{${fields.join()}}`))
}

export const replayPlan = (dot: string): ReplayPlan => {
  const states = new Map<string, ModelState>()
  for (const [, id = '', label = ''] of dot.matchAll(/^(-?\d+) \[label="((?:[^"\\]|\\.)*)"/gm))
    states.set(id, stateOf(label))
  const edges = new Map<string, { to: string; action: string }[]>()
  for (const [, from = '', to = '', action = ''] of dot.matchAll(
    /^(-?\d+) -> (-?\d+) \[label="(\w+)"/gm,
  ))
    edges.set(from, [...(edges.get(from) ?? []), { to, action }])
  const start = /^(-?\d+) \[label=[^\n]*style = filled\]/m.exec(dot)?.[1]
  if (start === undefined) throw new Error('The state graph has no start')

  const pathTo = new Map<string, Step[]>([[start, []]])
  const walks: { path: Step[]; ends: boolean }[] = []
  for (const [from, path] of pathTo) {
    for (const { to, action } of edges.get(from) ?? []) {
      const state = states.get(to)
      if (!state) throw new Error(`The state graph has no state ${to}`)
      const next = [...path, { action, state }]
      const known = pathTo.has(to)
      if (!known) pathTo.set(to, next)
      walks.push({ path: next, ends: known || !edges.has(to) })
    }
  }
  return { paths: walks.filter(({ ends }) => ends).map(({ path }) => path), edges: walks.length }
}
