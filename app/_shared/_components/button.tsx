import { Spinner } from './spinner'

type ButtonProps = {
  variant?: 'primary' | 'secondary'
  icon?: 'passkey' | 'log-out'
  pending: boolean
  onClick: () => void
  children: string
}

export function Button({ variant = 'primary', icon, pending, onClick, children }: ButtonProps) {
  return (
    <button
      type="button"
      aria-busy={pending}
      disabled={pending}
      onClick={onClick}
      className={
        variant === 'primary'
          ? 'flex min-h-14 w-full items-center justify-center gap-2.5 rounded-full bg-action px-4 text-[15px] font-semibold text-on-action transition-colors enabled:hover:bg-action-hover disabled:opacity-80 sm:text-base'
          : 'flex min-h-12 items-center justify-center gap-2 rounded-full border border-muted px-5 text-[15px] font-semibold transition-colors hover:bg-soft disabled:text-muted'
      }
    >
      {pending ? (
        <Spinner />
      ) : icon === 'passkey' ? (
        <PasskeyIcon />
      ) : icon === 'log-out' ? (
        <LogOutIcon />
      ) : null}
      {children}
    </button>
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
