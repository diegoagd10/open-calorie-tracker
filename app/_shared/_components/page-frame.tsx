import type { ReactNode } from 'react'

type PageFrameProps = { variant?: 'standard' | 'detail' | 'centered'; children: ReactNode }

export function PageFrame({ variant = 'standard', children }: PageFrameProps) {
  if (variant === 'centered')
    return (
      <main className="grid min-h-svh place-items-center px-6 py-12">
        <div className="w-full max-w-[390px] pb-[6vh] text-center motion-safe:animate-reveal">
          {children}
        </div>
      </main>
    )
  return (
    <main
      className={
        variant === 'detail'
          ? 'mx-auto max-w-3xl px-5 pt-5 pb-12 sm:px-8 sm:pt-10'
          : 'mx-auto max-w-292 px-5 py-10 sm:px-8 sm:py-16'
      }
    >
      {children}
    </main>
  )
}
