import type { ServerClock } from './server-clock.model'

const aheadMs = Number(process.env.SERVER_CLOCK_AHEAD_MINUTES ?? 0) * 60 * 1000

if (aheadMs > 0) {
  const realNow = Date.now
  Date.now = (): number => realNow() + aheadMs
  globalThis.Date = new Proxy(Date, {
    construct: (target, values, newTarget): object =>
      Reflect.construct(target, values.length > 0 ? values : [Date.now()], newTarget),
  })
}

export const serverClockAhead = (minutes: number): ServerClock => ({
  NODE_OPTIONS: `--import ${import.meta.url}`,
  SERVER_CLOCK_AHEAD_MINUTES: String(minutes),
})
