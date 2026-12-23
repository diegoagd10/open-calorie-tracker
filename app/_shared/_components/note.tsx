type NoteProps = { children: string }

export function Note({ children }: NoteProps) {
  return <p className="mt-2 text-[15px] text-muted sm:text-base">{children}</p>
}
