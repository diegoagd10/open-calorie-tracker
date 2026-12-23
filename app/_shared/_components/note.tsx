type NoteProps = { children: string; date?: string | undefined }

export function Note({ children, date }: NoteProps) {
  return (
    <p className="mt-2 text-[15px] text-muted sm:text-base">
      {date === undefined ? children : <time dateTime={date}>{children}</time>}
    </p>
  )
}
