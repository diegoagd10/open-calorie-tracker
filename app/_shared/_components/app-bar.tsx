import Link from 'next/link'
import type { ChildrenProps } from '../_lib/children-props.model'

export function AppBar({ children }: ChildrenProps) {
  return (
    <header>
      <Link prefetch={false} href="/">
        Open Calorie Tracker
      </Link>
      <nav aria-label="Main">{children}</nav>
    </header>
  )
}
