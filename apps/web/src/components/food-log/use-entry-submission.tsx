import { ENTRY_DELETED_MESSAGE } from '@open-calorie-tracker/shared'
import { useId, useRef, useState } from 'react'
import { SECONDARY_BUTTON } from '@/components/dialog-parts'
import { Modal } from '@/components/modal'
import type { Outcome } from '@/components/requests'
import { useSubmission } from '@/components/use-submission'
import { formatLongDay, parseDay } from './format'
import { loggedAtOnDay } from './selected-day'
import { localDate } from './use-today'

type Save = (loggedAt: string) => Promise<Outcome>

export const useEntrySubmission = (
  day: string | undefined,
  isToday: boolean,
  onDone: () => void,
) => {
  const { pending, failed, submit, deleted } = useSubmission(onDone)
  const [opened] = useState(() => (isToday ? localDate(new Date()) : undefined))
  const instant = useRef<string | undefined>(undefined)
  const [choice, setChoice] = useState<{ today: string; save: Save }>()
  const title = useId()

  const send = (save: Save, timestamp: string) => {
    instant.current = timestamp
    setChoice(undefined)
    void submit(() => save(timestamp))
  }

  const add = (save: Save) => {
    if (instant.current !== undefined) {
      send(save, instant.current)
      return
    }
    const now = new Date()
    const today = localDate(now)
    if (opened !== undefined && today !== opened) {
      setChoice({ today, save })
      return
    }
    send(save, opened !== undefined || day === undefined ? now.toISOString() : loggedAtOnDay(day))
  }

  const prompt =
    choice === undefined || opened === undefined ? null : (
      <Modal role="alertdialog" labelledBy={title} onDismiss={() => setChoice(undefined)}>
        <h2 id={title} className="font-serif text-2xl">
          Which day should this go on?
        </h2>
        <p>The date changed while you were adding this entry.</p>
        {[opened, choice.today].map((date) => (
          <button
            type="button"
            key={date}
            className={SECONDARY_BUTTON}
            onClick={() =>
              send(
                choice.save,
                date === localDate(new Date()) ? new Date().toISOString() : loggedAtOnDay(date),
              )
            }
          >
            {formatLongDay(parseDay(date))}
          </button>
        ))}
        <button type="button" onClick={() => setChoice(undefined)}>
          Back to editing
        </button>
      </Modal>
    )

  const notice = deleted ? (
    <Modal role="alertdialog" labelledBy={title} onDismiss={onDone}>
      <h2 id={title} className="font-serif text-2xl">
        Entry deleted
      </h2>
      <p>{ENTRY_DELETED_MESSAGE}</p>
      <button type="button" className={SECONDARY_BUTTON} onClick={onDone}>
        Close
      </button>
    </Modal>
  ) : null
  return { pending, failed, submit, add, prompt, notice }
}
