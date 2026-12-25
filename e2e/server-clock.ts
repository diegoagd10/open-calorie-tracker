import { mock } from 'node:test'
import type { ServerClock } from './server-clock.model'

const minutesAhead = Number(process.env.SERVER_CLOCK_AHEAD_MINUTES ?? 0)

if (minutesAhead > 0) {
  mock.timers.enable({ apis: ['Date'], now: Date.now() + minutesAhead * 60 * 1000 })
}

export const serverClockAhead = (minutes: number): ServerClock => ({
  NODE_OPTIONS: `--import ${import.meta.url}`,
  SERVER_CLOCK_AHEAD_MINUTES: String(minutes),
})
