import { useCallback, useEffect, useState } from 'react'
import type { Day } from './day.model'
import type { WaterEntry } from './water-entry.model'
import type { WaterLog } from './water-log.model'
import { loadWater } from './water-requests'

export const useWaterLog = (day: Day): WaterLog => {
  const [entries, setEntries] = useState<WaterEntry[]>()
  const [failed, setFailed] = useState(false)

  const load = useCallback((): void => {
    loadWater(day)
      .then(setEntries)
      .catch(() => setFailed(true))
  }, [day])

  useEffect(load, [load])

  return {
    entries,
    failed,
    reload: () => {
      setEntries(undefined)
      setFailed(false)
      load()
    },
    saved: (entry) =>
      setEntries((current = []) =>
        current.some(({ id }) => id === entry.id)
          ? current.map((item) => (item.id === entry.id ? entry : item))
          : [entry, ...current],
      ),
    removed: (removedId) =>
      setEntries((current = []) => current.filter(({ id }) => id !== removedId)),
  }
}
