import { useState } from 'react'
import { EntryButton, TextButton } from './button'

type EntryListProps = {
  title: string
  label: string
  empty: string
  entries: readonly {
    key: string
    title: string
    value: string
    time: string
    note: string
    removed: boolean
    onOpen: (() => void) | undefined
    onRetry: (() => void) | undefined
    onDismiss: (() => void) | undefined
    onUndo: (() => void) | undefined
  }[]
}

export function EntryList({ title: heading, label, empty, entries }: EntryListProps) {
  const [first] = useState(() => new Set(entries.map(({ key }) => key)))
  return (
    <div>
      <h2 className="mb-3 text-xl font-semibold tracking-[-0.035em]">{heading}</h2>
      {entries.length === 0 ? (
        <p className="border-y border-rule py-10 text-center text-muted">{empty}</p>
      ) : (
        <ul aria-label={label} className="divide-y divide-rule border-y border-rule">
          {entries.map(
            ({ key, title, value, time, note, removed, onOpen, onRetry, onDismiss, onUndo }) => (
              <li key={key} className={first.has(key) ? undefined : 'motion-safe:animate-reveal'}>
                {removed ? (
                  <div className="flex min-h-16 items-center justify-between gap-4">
                    <p role="status" className="text-[15px] text-muted">{`Removed ${value}`}</p>
                    {onUndo && (
                      <TextButton tone="accent" focused onClick={onUndo}>
                        Undo
                      </TextButton>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center">
                    {onOpen ? (
                      <EntryButton
                        title={title}
                        value={value}
                        time={time}
                        note={onRetry ? '' : note}
                        onClick={onOpen}
                      />
                    ) : (
                      <p className="grid min-h-16 min-w-48 flex-1 grid-cols-[5.25rem_1fr_auto] items-center gap-2">
                        <span className="text-[15px] text-muted">{time}</span>
                        <span className="font-serif text-[22px]">{value}</span>
                        {!onRetry && <span className="text-sm text-muted">{note}</span>}
                      </p>
                    )}
                    {onRetry && (
                      <div className="ml-auto flex items-center">
                        <p role="alert" className="text-sm font-semibold text-error">
                          {note}
                        </p>
                        <TextButton tone="error" onClick={onRetry}>
                          Retry
                        </TextButton>
                        {onDismiss && (
                          <TextButton tone="muted" onClick={onDismiss}>
                            Dismiss
                          </TextButton>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  )
}
