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

type ChoiceButtonProps = { label: string; detail: string; pending: boolean; onClick: () => void }

export function ChoiceButton({ label, detail, pending, onClick }: ChoiceButtonProps) {
  return (
    <button
      type="button"
      disabled={pending}
      onClick={onClick}
      className="flex min-h-18 flex-col items-center justify-center rounded-xl border border-muted px-2 transition-colors hover:bg-soft disabled:text-muted"
    >
      <span className="text-[15px] font-semibold">{label}</span>{' '}
      <span className="text-sm text-muted">{detail}</span>
    </button>
  )
}

type EntryButtonProps = { title: string; value: string; time: string; onClick: () => void }

export function EntryButton({ title, value, time, onClick }: EntryButtonProps) {
  return (
    <button
      type="button"
      aria-label={`${title}, ${value}, ${time}`}
      onClick={onClick}
      className="flex min-h-16 w-full items-center justify-between gap-4 rounded-lg px-2 py-3 text-left transition-colors hover:bg-soft"
    >
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{time}</span>
      </span>
      <span className="font-serif text-[22px]">{value}</span>
    </button>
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
