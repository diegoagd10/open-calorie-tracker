import type { ReactNode } from 'react'
import { Brand } from '../../../_shared/_components/brand'

type AuthPageProps = { title: string; description: string; children: ReactNode }

export function AuthPage({ title, description, children }: AuthPageProps) {
  return (
    <main className="grid min-h-svh place-items-center px-6 py-12">
      <div className="w-full max-w-[390px] pb-[6vh] text-center motion-safe:animate-reveal">
        <Brand />
        <div className="my-12 flex items-center gap-6 text-accent before:h-px before:flex-1 before:bg-rule after:h-px after:flex-1 after:bg-rule">
          <svg
            aria-hidden="true"
            viewBox="0 0 64 72"
            className="h-18 w-16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          >
            <path d="M16 9Q32 -1 48 9M4 26C10 11 26 9 32 9Q52 9 60 26M2 42C2 6 62 6 62 42M6 51C14 42 4 23 32 23C55 23 52 44 58 51M11 57C26 42 11 30 32 30C50 30 40 44 54 57M17 62C32 48 21 37 32 37C42 37 32 48 48 62M24 66C30 60 32 50 32 44M33 58Q36 64 41 67" />
          </svg>
        </div>
        <h1 className="font-serif text-[clamp(2.25rem,10vw,3.25rem)] leading-[1.12] tracking-[-0.035em]">
          {title}
        </h1>
        <p className="mx-auto mt-3 max-w-[320px] text-base leading-relaxed text-balance text-muted">
          {description}
        </p>
        <div className="mt-8 flex flex-col gap-4 text-left">{children}</div>
      </div>
    </main>
  )
}
