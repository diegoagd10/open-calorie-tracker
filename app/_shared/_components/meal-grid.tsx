import Link from 'next/link'
import { useState } from 'react'
import type { MealCard } from '../_lib/meal-card.model'
import { TextButton } from './button'
import { LunchBox } from './lunch-box'

type MealGridProps = {
  title: string
  hint: string
  label: string
  empty: string
  meals: MealCard[]
  onJoin: (dragged: string, target: string) => void
}

export function MealGrid({ title: heading, hint, label, empty, meals, onJoin }: MealGridProps) {
  const [dragged, setDragged] = useState<string>()
  const [over, setOver] = useState<string>()
  const alone = new Set<string>()
  let half: string | undefined
  for (const { key, foods } of meals) {
    if (foods.length > 1) {
      if (half) alone.add(half)
      half = undefined
    } else half = half ? undefined : key
  }
  if (half) alone.add(half)

  return (
    <section aria-label={heading} className="mt-9">
      <h2 className="font-serif text-3xl tracking-[-0.03em]">{heading}</h2>
      {meals.length > 1 && <p className="mt-1 text-sm text-muted">{hint}</p>}
      {meals.length === 0 ? (
        <p className="py-10 text-center text-muted">{empty}</p>
      ) : (
        <ul aria-label={label} className="mt-4 grid grid-cols-2 gap-x-4 gap-y-6">
          {meals.map(
            ({ key, href, title, calories, time, foods, note, isNew, onRetry, onDismiss }) => {
              const beside = alone.has(key)
              const target = over === key && dragged !== undefined && dragged !== key
              const card = (
                <>
                  {isNew && (
                    <span className="absolute -top-2.5 left-4 z-1 rounded-full bg-ink px-2.5 py-1 text-[13px] font-semibold text-page">
                      New
                    </span>
                  )}
                  <span
                    className={
                      target
                        ? 'block rounded-[26px] outline-3 outline-offset-4 outline-accent'
                        : 'block'
                    }
                  >
                    <LunchBox foods={foods} size="day" />
                  </span>
                  <span className={beside ? 'block' : 'mt-2.5 block px-1'}>
                    <span className="block text-lg leading-6 font-semibold text-balance">
                      {target ? 'Drop to join' : title}
                    </span>
                    <span className="block text-sm leading-5 text-muted">
                      <strong className="font-semibold text-ink">{calories} kcal</strong> · {time}
                    </span>
                  </span>
                </>
              )
              return (
                <li
                  key={key}
                  draggable={href !== undefined}
                  onDragStart={(event) => {
                    event.dataTransfer.setData('text/plain', title)
                    event.dataTransfer.effectAllowed = 'move'
                    setDragged(key)
                  }}
                  onDragOver={(event) => {
                    if (dragged === undefined || dragged === key || href === undefined) return
                    event.preventDefault()
                    setOver(key)
                  }}
                  onDragLeave={() => setOver(undefined)}
                  onDragEnd={() => {
                    setDragged(undefined)
                    setOver(undefined)
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    if (dragged !== undefined && dragged !== key) onJoin(dragged, key)
                    setDragged(undefined)
                    setOver(undefined)
                  }}
                  className={
                    foods.length > 1 || beside
                      ? 'col-span-2 min-w-0 motion-safe:animate-reveal'
                      : 'min-w-0 motion-safe:animate-reveal'
                  }
                >
                  {href === undefined ? (
                    <div className={beside ? 'grid grid-cols-2 items-center gap-4' : 'block'}>
                      {card}
                    </div>
                  ) : (
                    <Link
                      prefetch={false}
                      href={href}
                      aria-label={`${title}, ${calories} kcal, ${time}${isNew ? ', new' : ''}`}
                      className={
                        beside
                          ? 'relative grid grid-cols-2 items-center gap-4 rounded-[26px] select-none [-webkit-touch-callout:none]'
                          : 'relative block rounded-[26px] select-none [-webkit-touch-callout:none]'
                      }
                    >
                      {card}
                    </Link>
                  )}
                  {onRetry ? (
                    <div className="flex flex-wrap items-center px-1">
                      <p role="alert" className="text-sm font-semibold text-error">
                        {note}
                      </p>
                      <TextButton tone="error" onClick={onRetry}>
                        Retry
                      </TextButton>
                      {onDismiss && (
                        <TextButton tone="muted" onClick={onDismiss}>
                          Dismiss
                        </TextButton>
                      )}
                    </div>
                  ) : (
                    note && <p className="px-1 text-sm text-muted">{note}</p>
                  )}
                </li>
              )
            },
          )}
        </ul>
      )}
    </section>
  )
}
