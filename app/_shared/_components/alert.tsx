import type { ChildrenProps } from '../_lib/children-props.model'

export function Alert({ children }: ChildrenProps) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2.5 rounded-xl bg-error-bg p-4 text-sm leading-5 font-medium text-error"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="size-5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      >
        <circle cx="10" cy="10" r="8" />
        <path d="M10 5.5v6m0 1.5v1.5" />
      </svg>
      {children}
    </p>
  )
}
