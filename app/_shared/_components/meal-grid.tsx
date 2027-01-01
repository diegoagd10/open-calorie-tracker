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

  return (
    <section aria-label={heading} className="mt-9">
      <h2 className="font-serif text-3xl tracking-[-0.03em]">{heading}</h2>
      {meals.length > 1 && <p className="mt-1 text-sm text-muted">{hint}</p>}
      {meals.length === 0 ? (
        <p className="py-10 text-center text-muted">{empty}</p>
      ) : (
        <ul aria-label={label} className="mt-4">
          {meals.map(
            (
              { key, href, title, calories, time, foods, note, isNew, onRetry, onDismiss },
              index,
            ) => {
              const target = over === key && dragged !== undefined && dragged !== key
              const card = (
                <>
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold tracking-[0.08em] text-muted uppercase">
                        Meal {index + 1} of {meals.length}
                      </span>
                      <h3 className="mt-1 text-xl leading-7 font-semibold text-balance">
                        {target ? 'Drop to join' : title}
                      </h3>
                      <span className="mt-0.5 block text-sm leading-5 text-muted">
                        <strong className="font-semibold text-ink">{calories} kcal</strong> · {time}
                      </span>
                    </span>
                    {isNew && (
                      <span className="shrink-0 rounded-full bg-ink px-2.5 py-1 text-[13px] font-semibold text-page">
                        New
                      </span>
                    )}
                  </span>
                  <span
                    className={
                      target
                        ? 'mt-3 block rounded-[26px] outline-3 outline-offset-4 outline-accent'
                        : 'mt-3 block'
                    }
                  >
                    <LunchBox foods={foods} size="day" />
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
                  className="min-w-0 border-t border-rule py-5 first:border-t-0 first:pt-0 motion-safe:animate-reveal"
                >
                  {href === undefined ? (
                    <div>{card}</div>
                  ) : (
                    <Link
                      prefetch={false}
                      href={href}
                      aria-label={`${title}, ${calories} kcal, ${time}${isNew ? ', new' : ''}`}
                      className="relative block rounded-[26px] select-none [-webkit-touch-callout:none]"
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
