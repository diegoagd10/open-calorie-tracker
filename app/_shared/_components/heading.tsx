type HeadingProps = {
  variant?: 'page' | 'intro' | 'divided' | 'hidden'
  live?: boolean
  children: string
}

export function Heading({ variant = 'page', live, children }: HeadingProps) {
  return (
    <h1
      aria-live={live ? 'polite' : undefined}
      className={
        variant === 'hidden'
          ? 'sr-only'
          : variant === 'intro'
            ? 'font-serif text-[clamp(2.25rem,10vw,3.25rem)] leading-[1.12] tracking-[-0.035em]'
            : variant === 'divided'
              ? 'mt-3 mb-7 border-b border-ink/60 pb-6 font-serif text-[42px] leading-tight tracking-[-0.035em] sm:mt-5 sm:mb-9 sm:text-[54px]'
              : 'font-serif text-[42px] leading-tight tracking-[-0.035em] sm:text-[54px]'
      }
    >
      {children}
    </h1>
  )
}
