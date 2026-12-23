'use client'

import { useState, useSyncExternalStore } from 'react'
import { Alert } from '../../_shared/_components/alert'

const choices = ['System', 'Light', 'Dark']

function subscribe(notify: () => void): () => void {
  window.addEventListener('appearance', notify)
  return () => window.removeEventListener('appearance', notify)
}

export function Appearance() {
  const theme = useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.theme,
    () => 'system',
  )
  const [failed, setFailed] = useState(false)

  const select = (value: string): void => {
    document.documentElement.dataset.theme = value
    window.dispatchEvent(new Event('appearance'))
    try {
      localStorage.setItem('appearance', value)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  return (
    <fieldset>
      <legend className="text-xl font-semibold tracking-[-0.035em]">Appearance</legend>
      <p className="mt-1.5 text-[15px] text-muted sm:text-base">
        System follows the theme on this device.
      </p>
      <div className="mt-6 grid grid-cols-3 gap-2.5 sm:gap-5">
        {choices.map((label) => (
          <label key={label} className="group relative min-w-0">
            <input
              type="radio"
              name="appearance"
              className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
              value={label.toLowerCase()}
              checked={theme === label.toLowerCase()}
              onChange={(event) => select(event.target.value)}
            />
            <span
              aria-hidden="true"
              className="relative block aspect-[1.42] overflow-hidden rounded-xl border border-rule outline-accent transition-shadow group-hover:shadow-md peer-checked:outline-2 peer-checked:outline-offset-2 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-[6px]"
            >
              <svg viewBox="0 0 160 112" className="h-full w-full" preserveAspectRatio="none">
                {['Light', 'Dark'].map((mode) => (
                  <g
                    key={mode}
                    className={mode === 'Light' ? 'scheme-light' : 'scheme-dark'}
                    clipPath={mode === 'Dark' && label === 'System' ? 'url(#half)' : undefined}
                    visibility={label === mode || label === 'System' ? 'visible' : 'hidden'}
                  >
                    <rect width="160" height="112" className="fill-page" />
                    <rect x="12" y="13" width="48" height="5" rx="2.5" className="fill-ink" />
                    <rect x="12" y="30" width="62" height="69" rx="7" className="fill-forest" />
                    <path
                      d="M27 70a20 20 0 1 1 32 0"
                      fill="none"
                      strokeWidth="4"
                      strokeDasharray="3 2"
                      className="stroke-gold"
                    />
                    <path d="M25 85h36" strokeWidth="4" className="stroke-water" />
                    <path d="M86 38h32m-32 35h32" strokeWidth="5" className="stroke-ink" />
                    <path
                      d="M86 50h60M86 59h52M86 85h60M86 94h52"
                      strokeWidth="3"
                      className="stroke-muted"
                    />
                  </g>
                ))}
                {label === 'System' && (
                  <defs>
                    <clipPath id="half">
                      <rect x="80" width="80" height="112" />
                    </clipPath>
                  </defs>
                )}
              </svg>
            </span>
            <span className="mt-3 flex min-h-9 items-center justify-center gap-1.5 text-sm font-medium sm:gap-2 sm:text-base">
              <span
                aria-hidden="true"
                className="size-4 rounded-full border border-muted group-has-checked:border-[5px] group-has-checked:border-accent"
              />
              {label}
            </span>
          </label>
        ))}
      </div>
      {failed && <Alert>Could not save this choice on your device.</Alert>}
    </fieldset>
  )
}
