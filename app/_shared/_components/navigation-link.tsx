import Link from 'next/link'

type NavigationLinkProps = { href: string; icon: 'settings' | 'back'; children: string }

export function NavigationLink({ href, icon, children }: NavigationLinkProps) {
  if (icon === 'back')
    return (
      <Link
        prefetch={false}
        href={href}
        className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-[15px] font-medium text-accent transition-colors hover:bg-soft"
      >
        <svg
          viewBox="0 0 20 20"
          aria-hidden="true"
          className="size-5"
          stroke="currentColor"
          strokeWidth="1.6"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M17 10H3m6-6-6 6 6 6" />
        </svg>
        {children}
      </Link>
    )
  return (
    <Link
      prefetch={false}
      href={href}
      aria-label={children}
      className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-2 transition-colors hover:bg-soft sm:px-4"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
      </svg>
      <span className="hidden sm:inline">{children}</span>
    </Link>
  )
}

type ActionLinkProps = { variant?: 'outlined' | 'text'; href: string; children: string }

export function ActionLink({ variant = 'outlined', href, children }: ActionLinkProps) {
  return (
    <Link
      prefetch={false}
      href={href}
      className={
        variant === 'text'
          ? '-mr-2 flex min-h-11 items-center rounded-full px-2 text-[15px] font-semibold text-accent transition-colors hover:bg-soft'
          : 'flex min-h-12 items-center justify-center rounded-full border border-muted px-5 text-[15px] font-semibold transition-colors hover:bg-soft'
      }
    >
      {children}
    </Link>
  )
}
