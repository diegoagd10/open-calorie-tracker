import { useState } from 'react'
import type { WaterContainer } from '../_lib/water-container.model'
import { SendButton, SuggestionButton } from './button'

type ComposerProps = {
  label: string
  placeholder: string
  value: string
  suggestions: {
    key: string
    food: string | undefined
    container: Pick<WaterContainer, 'shape' | 'size'> | undefined
    title: string
    detail: string
    onPick: () => void
  }[]
  onChange: (value: string) => void
}

export function Composer({ label, placeholder, value, suggestions, onChange }: ComposerProps) {
  const [open, setOpen] = useState(false)
  const pick = (onPick: () => void): void => {
    setOpen(false)
    onChange('')
    onPick()
  }
  return (
    <>
      {open && <div aria-hidden="true" className="fixed inset-0 z-10 bg-black/45" />}
      <form
        noValidate
        action={() => {
          const [first] = suggestions
          if (first && value.trim()) pick(first.onPick)
        }}
        className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-xl px-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <div
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
          }}
          className="rounded-[30px] border border-rule bg-page p-1.5 shadow-lg"
        >
          {open && suggestions.length > 0 && (
            <ul aria-label="Suggestions" className="max-h-80 overflow-y-auto px-1 pt-1">
              {suggestions.map(({ key, food, container, title, detail, onPick }) => (
                <li key={key}>
                  <SuggestionButton
                    food={food}
                    container={container}
                    title={title}
                    detail={detail}
                    onClick={() => pick(onPick)}
                  />
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-1.5 pl-4">
            <input
              type="text"
              aria-label={label}
              placeholder={placeholder}
              autoComplete="off"
              value={value}
              onFocus={() => setOpen(true)}
              onChange={(event) => {
                setOpen(true)
                onChange(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setOpen(false)
              }}
              className="h-12 min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-muted"
            />
            <SendButton label="Log food" disabled={!value.trim()} />
          </div>
        </div>
      </form>
    </>
  )
}
