import Link from 'next/link'

const DRAWINGS = {
  weight: 'M4 7.5h16v12H4zM8.5 13a3.5 3.5 0 0 1 7 0M12 13l1.6-2',
  goals: 'M6 21V4M6 5h11l-2.5 4L17 13H6',
  recipes: 'm12 4 2.4 5 5.5.7-4 3.8 1 5.5-4.9-2.7L7.1 19l1-5.5-4-3.8 5.5-.7z',
}

type ShortcutCardsProps = {
  label: string
  cards: { href: string; icon: 'weight' | 'goals' | 'recipes'; title: string; detail: string }[]
}

export function ShortcutCards({ label, cards }: ShortcutCardsProps) {
  return (
    <ul aria-label={label} className="mb-9 grid grid-cols-3 gap-3">
      {cards.map(({ href, icon, title, detail }) => (
        <li key={href}>
          <Link
            prefetch={false}
            href={href}
            className={
              icon === 'weight'
                ? 'flex h-38 flex-col justify-between rounded-3xl bg-accent/15 p-3.5 transition-colors hover:bg-accent/25'
                : icon === 'goals'
                  ? 'flex h-38 flex-col justify-between rounded-3xl bg-kcal/15 p-3.5 transition-colors hover:bg-kcal/25'
                  : 'flex h-38 flex-col justify-between rounded-3xl bg-fat/15 p-3.5 transition-colors hover:bg-fat/25'
            }
          >
            <span
              className={
                icon === 'weight'
                  ? 'flex size-11 items-center justify-center rounded-full bg-accent text-page'
                  : icon === 'goals'
                    ? 'flex size-11 items-center justify-center rounded-full bg-kcal text-page'
                    : 'flex size-11 items-center justify-center rounded-full bg-fat text-page'
              }
            >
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
            <span>
              <span className="block font-serif text-[22px] leading-7">{title}</span>{' '}
              <span className="block text-sm whitespace-nowrap text-muted">{detail}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
