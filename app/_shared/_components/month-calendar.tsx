import Link from 'next/link'
import type { CalendarMonth } from '../_lib/calendar-month.model'

const ROUND = 2 * Math.PI * 17
const WEEKDAYS = [
  { name: 'Monday', letter: 'M' },
  { name: 'Tuesday', letter: 'T' },
  { name: 'Wednesday', letter: 'W' },
  { name: 'Thursday', letter: 'T' },
  { name: 'Friday', letter: 'F' },
  { name: 'Saturday', letter: 'S' },
  { name: 'Sunday', letter: 'S' },
]

type MonthCalendarProps = { label: string; month: CalendarMonth }

export function MonthCalendar({ label, month }: MonthCalendarProps) {
  const { title, daysBefore, previous, next, today, days } = month
  return (
    <section aria-label={label} className="mx-auto mt-5 max-w-md motion-safe:animate-reveal">
      <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center">
        <div className="justify-self-start">
          <MonthLink href={previous} label="Previous month" path="m14 6-6 6 6 6" />
        </div>
        <h2 className="text-center text-[17px] font-semibold">{title}</h2>
        <div className="flex items-center justify-self-end">
          {today !== undefined && (
            <Link
              prefetch={false}
              scroll={false}
              href={today}
              className="flex min-h-11 items-center rounded-full px-2 text-[15px] font-medium text-accent transition-colors hover:bg-soft"
            >
              Today
            </Link>
          )}
          {next !== undefined && <MonthLink href={next} label="Next month" path="m10 6 6 6-6 6" />}
        </div>
      </div>
      <ul aria-hidden="true" className="mb-3 grid grid-cols-7 text-center text-[13px] text-muted">
        {WEEKDAYS.map(({ name, letter }) => (
          <li key={name}>{letter}</li>
        ))}
      </ul>
      <ul className="grid grid-cols-7 gap-y-3">
        {Array.from(Array(daysBefore).keys(), (index) => (
          <li key={index} aria-hidden="true" />
        ))}
        {days.map(({ date, number, label: name, href, share, over, selected }) => (
          <li key={date}>
            {href === undefined ? (
              <span
                aria-hidden="true"
                className="relative mx-auto flex size-11 items-center justify-center text-[15px] opacity-35"
              >
                <Ring share={0} over={false} selected={false} />
                <span className="relative">{number}</span>
              </span>
            ) : (
              <Link
                prefetch={false}
                scroll={false}
                href={href}
                aria-label={name}
                aria-current={selected ? 'date' : undefined}
                className={
                  selected
                    ? 'relative mx-auto flex size-11 items-center justify-center rounded-full text-[15px] font-bold'
                    : 'relative mx-auto flex size-11 items-center justify-center rounded-full text-[15px]'
                }
              >
                <Ring share={share} over={over} selected={selected} />
                <span className="relative">{number}</span>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

type RingProps = { share: number; over: boolean; selected: boolean }

function Ring({ share, over, selected }: RingProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      aria-hidden="true"
      className="absolute inset-0 -rotate-90"
      fill="none"
      strokeWidth="3"
    >
      <circle
        cx="20"
        cy="20"
        r="17"
        className={selected ? 'fill-soft stroke-soft' : 'stroke-soft'}
      />
      {share > 0 && (
        <circle
          cx="20"
          cy="20"
          r="17"
          strokeDasharray={`${Math.min(1, share) * ROUND} ${ROUND}`}
          className={over ? 'stroke-error' : 'stroke-kcal'}
        />
      )}
    </svg>
  )
}

type MonthLinkProps = { href: string; label: string; path: string }

function MonthLink({ href, label, path }: MonthLinkProps) {
  return (
    <Link
      prefetch={false}
      scroll={false}
      href={href}
      aria-label={label}
      className="flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-soft"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={path} />
      </svg>
    </Link>
  )
}
