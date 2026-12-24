import { useState } from 'react'
import { IconButton, RowButton, TextButton } from './button'
import { ContainerArt } from './container-art'

const FIRST_SHOWN = 4

type EntryListProps = {
  label: string
  empty: string
  entries: {
    key: string
    title: string
    amount: string
    time: string
    note: string
    removed: boolean
    art: { shape: string; size: number; level: number }
    onEdit: (() => void) | undefined
    onDelete: (() => void) | undefined
    onRetry: (() => void) | undefined
    onDismiss: (() => void) | undefined
    onUndo: (() => void) | undefined
  }[]
}

export function EntryList({ label, empty, entries }: EntryListProps) {
  const [first] = useState(() => new Set(entries.map(({ key }) => key)))
  const [all, setAll] = useState(false)
  if (entries.length === 0)
    return <p className="mt-1.5 border-y border-rule py-6 text-[15px] text-muted">{empty}</p>
  const shown = entries.filter(
    ({ note, removed }, index) => all || index < FIRST_SHOWN || note !== '' || removed,
  )
  return (
    <>
      <ul aria-label={label} className="mt-1.5 divide-y divide-rule border-y border-rule">
        {shown.map(
          ({
            key,
            title,
            amount,
            time,
            note,
            removed,
            art,
            onEdit,
            onDelete,
            onRetry,
            onDismiss,
            onUndo,
          }) => (
            <li key={key} className={first.has(key) ? undefined : 'motion-safe:animate-reveal'}>
              {removed ? (
                <div className="flex min-h-18 items-center justify-between gap-4">
                  <p role="status" className="text-[15px] text-muted">{`Removed ${amount}`}</p>
                  {onUndo && (
                    <TextButton tone="accent" focused onClick={onUndo}>
                      Undo
                    </TextButton>
                  )}
                </div>
              ) : (
                <div className="flex min-h-18 flex-wrap items-center">
                  <span className="flex w-9 justify-center">
                    <ContainerArt
                      shape={art.shape}
                      size={art.size}
                      level={art.level}
                      scale={0.58}
                    />
                  </span>
                  <span className="ml-3 min-w-36 flex-1">
                    <span className="block truncate text-[17px] leading-6 font-medium">
                      {title}
                    </span>
                    <span className="block text-sm whitespace-nowrap text-muted">
                      {amount} · {time}
                    </span>
                  </span>
                  {onRetry ? (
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
                  ) : (
                    <span className="text-sm text-muted">{note}</span>
                  )}
                  {onEdit && (
                    <RowButton label={`Edit ${title}, ${time}`} tone="soft" onClick={onEdit}>
                      Edit
                    </RowButton>
                  )}
                  {onDelete && (
                    <IconButton
                      label={`Delete ${title}, ${time}`}
                      icon="delete"
                      onClick={onDelete}
                    />
                  )}
                </div>
              )}
            </li>
          ),
        )}
      </ul>
      {(all || shown.length < entries.length) && (
        <TextButton tone="accent" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${entries.length}`}
        </TextButton>
      )}
    </>
  )
}
