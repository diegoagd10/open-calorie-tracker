import { mock } from 'node:test'

export const setClock = (instant: string): void => {
  mock.timers.reset()
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: new Date(instant) })
}

export const letTimePass = (minutes: number): void => mock.timers.tick(minutes * 60 * 1000)
