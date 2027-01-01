'use client'

import Link from 'next/link'
import { IconButton } from './button'

const DRAWINGS = {
  claude: 'M5 9h14v10H5zM9 13v2M15 13v2M9 9V5M15 9V5',
  passkeys: 'M12 16a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM11 13l8-8M16 8l3 3',
}

type SettingsLinksProps = {
  label: string
  title: string
  links: { href: string; icon: 'claude' | 'passkeys'; title: string; detail: string }[]
}

export function SettingsLinks({ label, title, links }: SettingsLinksProps) {
  return (
    <>
      <h2 className="mb-4 text-xl font-semibold tracking-[-0.035em]">{title}</h2>
      <ul aria-label={label} className="mb-9 divide-y divide-rule border-y border-rule">
        {links.map(({ href, icon, title, detail }) => (
          <li key={href}>
            <Link
              prefetch={false}
              href={href}
              className="flex min-h-20 items-center gap-4 transition-colors hover:bg-soft"
            >
              <RowIcon icon={icon} />
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-semibold">{title}</span>{' '}
                <span className="block text-sm text-muted">{detail}</span>
              </span>
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="mr-1 size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m10 6 6 6-6 6" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}

type PasskeyListProps = {
  label: string
  passkeys: { key: string; name: string; detail: string; onDelete: (() => void) | undefined }[]
}

export function PasskeyList({ label, passkeys }: PasskeyListProps) {
  return (
    <ul aria-label={label} className="my-5 divide-y divide-rule border-b border-rule">
      {passkeys.map(({ key, name, detail, onDelete }) => (
        <li key={key} className="flex min-h-18 items-center gap-3.5">
          <RowIcon icon="passkeys" />
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-semibold">{name}</span>
            <span className="block text-sm text-muted">{detail}</span>
          </span>
          {onDelete && (
            <IconButton label={`Delete ${name}, ${detail}`} icon="delete" onClick={onDelete} />
          )}
        </li>
      ))}
    </ul>
  )
}

type RowIconProps = { icon: 'claude' | 'passkeys' }

function RowIcon({ icon }: RowIconProps) {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-soft">
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={DRAWINGS[icon]} />
      </svg>
    </span>
  )
}
