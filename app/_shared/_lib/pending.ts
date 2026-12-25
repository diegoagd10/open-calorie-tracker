const PREFIX = 'pending:'
const onlyInMemory = new Set<string>()

let device: Storage | undefined
let leaving = false
if (typeof window !== 'undefined') {
  try {
    device = localStorage
  } catch {
    device = undefined
  }
  window.addEventListener('beforeunload', () => (leaving = true))
  window.addEventListener('pagehide', () => (leaving = true))
  window.addEventListener('pageshow', () => (leaving = false))
}

export const isLeaving = (): boolean => leaving

export const allPending = (kind: string): string[] => {
  return Object.keys(device ?? {})
    .filter((key) => key.startsWith(`${PREFIX}${kind}:`))
    .map((key) => device?.getItem(key) ?? '')
}

export const keepPending = (kind: string, id: string, text: string): void => {
  if (leaving) return
  const key = `${PREFIX}${kind}:${id}`
  onlyInMemory.add(key)
  try {
    device?.setItem(key, text)
    if (device) onlyInMemory.delete(key)
  } catch {
    return
  }
}

export const isPending = (kind: string, id: string): boolean => {
  const key = `${PREFIX}${kind}:${id}`
  return onlyInMemory.has(key) || (device?.getItem(key) ?? null) !== null
}

export const dropPending = (kind: string, id: string): void => {
  const key = `${PREFIX}${kind}:${id}`
  onlyInMemory.delete(key)
  device?.removeItem(key)
}

export const forgetPending = (): void => {
  for (const key of Object.keys(device ?? {})) if (key.startsWith(PREFIX)) device?.removeItem(key)
}
