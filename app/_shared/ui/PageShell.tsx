import Link from 'next/link'
import type { ReactNode } from 'react'

const links = [
  { href: '/', label: 'Home' },
  { href: '/login', label: 'Login' },
  { href: '/admin', label: 'Admin' },
  { href: '/meals', label: 'Meals' },
] as const

export function PageShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main>
      <nav>
        {links.map((link) => (
          <Link key={link.href} href={link.href} style={{ marginRight: '1rem' }}>
            {link.label}
          </Link>
        ))}
      </nav>
      <h1>{title}</h1>
      {children}
    </main>
  )
}
