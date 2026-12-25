import Link from 'next/link'
import type { ShownTabs } from '../_lib/shown-tabs.model'

type DayTabsProps = { tabs: ShownTabs }

export function DayTabs({ tabs }: DayTabsProps) {
  const { title, date, detail, open, calendar, previous, next } = tabs
  return (
    <nav aria-label="Days" className="mx-auto grid max-w-md grid-cols-[1fr_auto_1fr] items-center">
      <Link
        prefetch={false}
        scroll={false}
        href={previous.href}
        aria-label={`Previous day, ${previous.weekday} ${previous.number}`}
        className="flex min-h-14 w-18 flex-col items-center justify-center rounded-2xl text-muted transition-colors hover:bg-soft"
      >
        <span className="text-[15px] font-medium">{previous.weekday}</span>
        <span className="text-[13px]">{previous.number}</span>
      </Link>
      <Link
        prefetch={false}
        scroll={false}
        href={calendar}
        aria-label={`Choose a day. ${title}, ${detail}`}
        className="flex flex-col items-center rounded-2xl px-4 py-1.5 transition-colors hover:bg-soft"
      >
        <span className="font-serif text-[34px] leading-9 tracking-[-0.03em]">{title}</span>
        <span className="mt-0.5 flex items-center gap-1 text-sm text-muted">
          <time dateTime={date}>{detail}</time>
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="size-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={open ? 'm5 15 7-7 7 7' : 'm5 9 7 7 7-7'} />
          </svg>
        </span>
      </Link>
      {next.href === undefined ? (
        <span
          aria-hidden="true"
          className="flex min-h-14 w-18 flex-col items-center justify-center justify-self-end text-muted opacity-40"
        >
          <span className="text-[15px] font-medium">{next.weekday}</span>
          <span className="text-[13px]">{next.number}</span>
        </span>
      ) : (
        <Link
          prefetch={false}
          scroll={false}
          href={next.href}
          aria-label={`Next day, ${next.weekday} ${next.number}`}
          className="flex min-h-14 w-18 flex-col items-center justify-center justify-self-end rounded-2xl text-muted transition-colors hover:bg-soft"
        >
          <span className="text-[15px] font-medium">{next.weekday}</span>
          <span className="text-[13px]">{next.number}</span>
        </Link>
      )}
    </nav>
  )
}
