type OneTimeCodeProps = { children: string }

export function OneTimeCode({ children }: OneTimeCodeProps) {
  return (
    <p role="status" className="font-serif text-[32px] leading-tight select-all">
      {children}
    </p>
  )
}
