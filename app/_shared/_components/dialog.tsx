import { type ReactNode, useId, useLayoutEffect, useRef } from 'react'
import type { ChildrenProps } from '../_lib/children-props.model'

type DialogProps = {
  role?: 'dialog' | 'alertdialog'
  title: string
  description: string
  pending: boolean
  onDismiss: () => void
  onSubmit: () => void
  children: ReactNode
}

export function Dialog({
  role = 'dialog',
  title,
  description,
  pending,
  onDismiss,
  onSubmit,
  children,
}: DialogProps) {
  const element = useRef<HTMLDialogElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    const dialog = element.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog
      ref={element}
      role={role}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) onDismiss()
      }}
      onClose={() => element.current?.showModal()}
      className="mx-0 mt-auto mb-0 w-full max-w-none rounded-t-3xl border border-rule bg-page text-ink backdrop:bg-black/50 sm:m-auto sm:max-w-md sm:rounded-3xl"
    >
      <form
        noValidate
        action={onSubmit}
        className="flex flex-col gap-6 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        <div>
          <h2
            id={`${id}-title`}
            className="font-serif text-[32px] leading-tight tracking-[-0.035em]"
          >
            {title}
          </h2>
          <p id={`${id}-description`} className="mt-1.5 text-[15px] text-muted">
            {description}
          </p>
        </div>
        {children}
      </form>
    </dialog>
  )
}

export function DialogActions({ children }: ChildrenProps) {
  return <div className="grid grid-cols-2 gap-3">{children}</div>
}

export function DialogChoices({ children }: ChildrenProps) {
  return <div className="grid grid-cols-3 gap-2.5">{children}</div>
}
