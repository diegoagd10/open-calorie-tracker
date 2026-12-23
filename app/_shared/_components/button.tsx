import { useId, useState } from 'react'
import { Spinner } from './spinner'

type ButtonProps = {
  type?: 'button' | 'submit'
  variant?: 'primary' | 'secondary' | 'danger'
  icon?: 'passkey' | 'log-out' | 'add'
  pending?: boolean
  disabled?: boolean
  onClick?: () => void
  children: string
}

export function Button({
  type = 'button',
  variant = 'primary',
  icon,
  pending = false,
  disabled = false,
  onClick,
  children,
}: ButtonProps) {
  return (
    <button
      type={type}
      aria-busy={pending}
      disabled={pending || disabled}
      onClick={onClick}
      className={
        variant === 'primary'
          ? 'flex min-h-14 w-full items-center justify-center gap-2.5 rounded-full bg-action px-4 text-[15px] font-semibold text-on-action transition-colors enabled:hover:bg-action-hover disabled:opacity-80 sm:text-base'
          : variant === 'secondary'
            ? 'flex min-h-12 items-center justify-center gap-2 rounded-full border border-muted px-5 text-[15px] font-semibold transition-colors hover:bg-soft disabled:text-muted'
            : 'flex min-h-12 items-center justify-center gap-2 rounded-full border border-error px-5 text-[15px] font-semibold text-error transition-colors hover:bg-error-bg disabled:opacity-80'
      }
    >
      {pending ? (
        <Spinner />
      ) : icon === 'passkey' ? (
        <PasskeyIcon />
      ) : icon === 'log-out' ? (
        <LogOutIcon />
      ) : icon === 'add' ? (
        <AddIcon />
      ) : null}
      {children}
    </button>
  )
}

type ChoiceButtonProps = {
  label: string
  detail: string
  icon: 'glass' | 'bottle' | 'gallon'
  onClick: () => void
}

export function ChoiceButton({ label, detail, icon, onClick }: ChoiceButtonProps) {
  const [taps, setTaps] = useState(0)
  return (
    <button
      type="button"
      onClick={() => {
        setTaps(taps + 1)
        onClick()
      }}
      className="flex min-h-26 flex-col items-center justify-center rounded-xl border border-muted px-2 transition-colors hover:bg-soft"
    >
      <DrinkIcon key={taps} drink={icon} pouring={taps > 0} />
      <span className="text-[15px] font-semibold">{label}</span>{' '}
      <span className="text-sm text-muted">{detail}</span>
    </button>
  )
}

type EntryButtonProps = {
  title: string
  value: string
  time: string
  note: string
  onClick: () => void
}

export function EntryButton({ title, value, time, note, onClick }: EntryButtonProps) {
  return (
    <button
      type="button"
      aria-label={`${title}, ${value}, ${time}`}
      onClick={onClick}
      className="grid min-h-16 min-w-0 flex-1 grid-cols-[5.25rem_1fr_auto] items-center gap-2 rounded-lg text-left transition-colors hover:bg-soft"
    >
      <span className="text-[15px] text-muted">{time}</span>
      <span className="font-serif text-[22px]">{value}</span>
      <span className="text-sm text-muted">{note}</span>
    </button>
  )
}

type TextButtonProps = { tone: 'accent' | 'error' | 'muted'; onClick: () => void; children: string }

export function TextButton({ tone, onClick, children }: TextButtonProps) {
  return (
    <button
      type="button"
      autoFocus={tone === 'accent'}
      onClick={onClick}
      className={
        tone === 'accent'
          ? 'min-h-11 rounded-full px-3 text-[15px] font-semibold text-accent transition-colors hover:bg-soft'
          : tone === 'error'
            ? 'min-h-11 rounded-full px-3 text-[15px] font-semibold text-error transition-colors hover:bg-error-bg'
            : 'min-h-11 rounded-full px-3 text-[15px] font-semibold text-muted transition-colors hover:bg-soft'
      }
    >
      {children}
    </button>
  )
}

type DrinkIconProps = { drink: 'glass' | 'bottle' | 'gallon'; pouring: boolean }

function DrinkIcon({ drink, pouring }: DrinkIconProps) {
  const clip = useId()
  const { shape, details, level } = {
    glass: { shape: 'M6 4h12l-1.4 16H7.4z', details: 'M6.6 11h10.8', level: 11 },
    bottle: {
      shape: 'M10 3h4v4c0 2 2.5 2.5 2.5 5v9h-9v-9c0-2.5 2.5-3 2.5-5z',
      details: 'M7.5 13.5h9',
      level: 13.5,
    },
    gallon: {
      shape: 'M7 3h5v3.5l3.5 3.5v11h-12V10L7 6.5z',
      details: 'M15.5 11c6 0 6 7.5 0 7.5M3.5 13h12',
      level: 13,
    },
  }[drink]
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="mb-1.5 size-8 text-accent"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <clipPath id={clip}>
        <path d={shape} />
      </clipPath>
      <g clipPath={`url(#${clip})`} stroke="none">
        <rect
          y={level}
          width="24"
          height="24"
          className={pouring ? 'fill-pour motion-safe:animate-pour' : 'fill-pour'}
        />
      </g>
      <path d={shape} />
      <path d={details} />
    </svg>
  )
}

function AddIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5"
      stroke="currentColor"
      strokeWidth="1.7"
      fill="none"
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function PasskeyIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-[22px] shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="9" cy="7" r="4" />
      <path d="M2 20v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 2.5.55" />
      <circle cx="18.5" cy="12.5" r="3.2" />
      <path d="M18.5 16v6m0-3.5h2m-2 3h1.5" />
    </svg>
  )
}

function LogOutIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5"
      stroke="currentColor"
      strokeWidth="1.7"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m0-8h11m-5-5 5 5-5 5" />
    </svg>
  )
}
