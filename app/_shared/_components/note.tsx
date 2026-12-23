type NoteProps = { children: string; date?: string | undefined; live?: boolean }

export function Note({ children, date, live }: NoteProps) {
  return (
    <p aria-live={live ? 'polite' : undefined} className="mt-2 text-[15px] text-muted sm:text-base">
      {date === undefined ? children : <time dateTime={date}>{children}</time>}
    </p>
  )
}
