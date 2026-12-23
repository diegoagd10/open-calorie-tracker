import Link from 'next/link'
import type { ReactNode } from 'react'
import { Brand } from './brand'

type AppBarProps = { children?: ReactNode }

export function AppBar({ children }: AppBarProps) {
  return (
    <header className="border-b border-rule">
      <nav
        aria-label="Main"
        className="mx-auto flex h-18 max-w-292 items-center justify-between px-5 sm:h-21 sm:px-8"
      >
        <Link
          prefetch={false}
          href="/"
          className="flex min-h-11 items-center rounded-md transition-colors hover:text-accent"
        >
          <Brand />
        </Link>
        {children && (
          <div className="-mr-2 flex items-center gap-6 text-[15px] font-medium">{children}</div>
        )}
      </nav>
    </header>
  )
}
