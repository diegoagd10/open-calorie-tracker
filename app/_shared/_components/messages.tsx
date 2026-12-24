import { TextButton } from './button'

type MessagesProps = {
  messages: {
    key: string
    text: string
    failed: boolean
    onUndo: (() => void) | undefined
    onRetry: (() => void) | undefined
    onDismiss: (() => void) | undefined
  }[]
}

export function Messages({ messages }: MessagesProps) {
  return (
    <ul
      aria-label="Messages"
      className="pointer-events-none fixed inset-x-0 bottom-24 z-10 mx-auto grid max-w-xl justify-items-center gap-2 px-3"
    >
      {messages.map(({ key, text, failed, onUndo, onRetry, onDismiss }) => (
        <li
          key={key}
          className="pointer-events-auto flex min-h-12 flex-wrap items-center gap-x-2 rounded-3xl border border-rule bg-page pr-2 pl-5 shadow-lg motion-safe:animate-reveal"
        >
          <p
            role={failed ? 'alert' : 'status'}
            className={failed ? 'text-[15px] font-medium text-error' : 'text-[15px] font-medium'}
          >
            {text}
          </p>
          {onUndo && (
            <TextButton tone="accent" onClick={onUndo}>
              Undo
            </TextButton>
          )}
          {onRetry && (
            <TextButton tone="error" onClick={onRetry}>
              Retry
            </TextButton>
          )}
          {onDismiss && (
            <TextButton tone="muted" onClick={onDismiss}>
              Dismiss
            </TextButton>
          )}
        </li>
      ))}
    </ul>
  )
}
