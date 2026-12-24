import {
  deleteContainer,
  orderContainers,
  saveContainer,
} from '../app/(containers)/_lib/containers-actions.ts'
import { createWaterEntry, findWaterEntry } from '../app/(daily-log)/_lib/water-entries.ts'
import { findContainers } from '../app/_shared/_lib/containers.ts'
import { database } from '../app/_shared/_lib/database.ts'
import { waterContainer, waterContainerShape } from '../app/_shared/_lib/schema.ts'
import { succeeds } from './network.ts'
import type { Scenario } from './scenario.model.ts'
import { owner } from './stand-ins.ts'

const NAMES = ['Glass', 'Bottle'] as const

const shownNames = async (): Promise<string> =>
  (await findContainers(owner.id)).map(({ name }) => name).join(', ') || 'nothing'

const ownContainers = async (names: readonly string[]): Promise<string[]> => {
  const db = await database()
  await db.insert(waterContainerShape).values({ name: 'glass' })
  const own = names.map((name, position) => ({
    id: crypto.randomUUID(),
    userId: owner.id,
    name,
    shape: 'glass',
    size: 8,
    position,
  }))
  if (own.length) await db.insert(waterContainer).values(own)
  return own.map(({ id }) => id)
}

export const scenarios: Scenario[] = [
  {
    name: 'New container dialog',
    rule: 'when it closes, the list has one container with the name it showed',
    run: async (choose, presses) => {
      await ownContainers([])
      const id = crypto.randomUUID()
      for (let press = 1; press <= presses; press++) {
        const name = choose('type', NAMES)
        const closed = await succeeds(saveContainer(id, { name, shape: 'glass', size: 8 }))
        const shown = await shownNames()
        if (shown.includes(',')) return `One dialog saved ${shown}`
        if (closed)
          return shown === name ? undefined : `The dialog showed ${name}, and the list has ${shown}`
      }
      return undefined
    },
  },
  {
    name: 'Move up and down',
    rule: 'when the page says it is saved, the list has the order it showed',
    run: async (choose, presses) => {
      const [glass = '', bottle = '', mug = ''] = await ownContainers(['Glass', 'Bottle', 'Mug'])
      for (let press = 1; press <= presses; press++) {
        const order = choose('press', ['Bottle up', 'Mug up'])
        const ids = order === 'Bottle up' ? [bottle, glass, mug] : [glass, mug, bottle]
        if (!(await succeeds(orderContainers(ids)))) continue
        const wanted = order === 'Bottle up' ? 'Bottle, Glass, Mug' : 'Glass, Mug, Bottle'
        const shown = await shownNames()
        return shown === wanted ? undefined : `The page showed ${wanted}, and the list has ${shown}`
      }
      return undefined
    },
  },
  {
    name: 'Delete container and its retries',
    rule: 'when the dialog closes, the container is gone and its water stays the same',
    run: async (_, presses) => {
      const [containerId = ''] = await ownContainers(['Glass'])
      const before = await createWaterEntry(owner.id, { amount: 8, containerId })
      for (let press = 1; press <= presses; press++) {
        const closed = await succeeds(deleteContainer(containerId))
        const water = await findWaterEntry(owner.id, before.id)
        if (water?.amount !== 8 || water.container?.name !== 'Glass') return 'The water changed'
        if (closed)
          return (await findContainers(owner.id)).length
            ? 'The dialog closed and the list keeps the container'
            : undefined
      }
      return undefined
    },
  },
]
