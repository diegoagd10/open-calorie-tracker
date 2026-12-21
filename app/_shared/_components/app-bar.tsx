import Link from 'next/link'
import type { ReactNode } from 'react'

export function AppBar({ children }: { children: ReactNode }) {
  return (
    <header>
      <Link prefetch={false} href="/">
        Open Calorie Tracker
      </Link>
      <nav aria-label="Main">{children}</nav>
    </header>
  )
}
