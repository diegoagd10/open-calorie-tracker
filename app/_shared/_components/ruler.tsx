import { useLayoutEffect, useRef } from 'react'
import { LEAST, MOST } from '../_lib/pounds'

const TENTH_PX = 12
const POUNDS = [...Array(MOST - LEAST + 1).keys()].map((index) => LEAST + index)

type RulerProps = { label: string; hint: string; value: number; onChange: (value: number) => void }

export function Ruler({ label, hint, value, onChange }: RulerProps) {
  const track = useRef<HTMLDivElement>(null)
  const start = useRef(value)

  useLayoutEffect(() => {
    if (track.current)
      track.current.scrollLeft = Math.round((start.current - LEAST) * 10) * TENTH_PX
  }, [])

  return (
    <div className="mt-4">
      <p className="text-center">
        <span className="font-serif text-[76px] leading-none tracking-[-0.045em]">
          {value.toFixed(1)}
        </span>{' '}
        <span className="text-lg text-muted">lb</span>
      </p>
      <div className="relative -mx-5 mt-4 sm:mx-0">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 z-1 h-15 w-1 -translate-x-1/2 rounded-full bg-kcal"
        />
        <div
          ref={track}
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuenow={value}
          aria-valuemin={LEAST}
          aria-valuemax={MOST}
          aria-valuetext={`${value.toFixed(1)} pounds`}
          onKeyDown={(event) => {
            const tenths =
              event.key === 'ArrowLeft' || event.key === 'ArrowDown'
                ? -1
                : event.key === 'ArrowRight' || event.key === 'ArrowUp'
                  ? 1
                  : event.key === 'PageDown'
                    ? -10
                    : event.key === 'PageUp'
                      ? 10
                      : 0
            if (!tenths) return
            event.preventDefault()
            event.currentTarget.scrollLeft += tenths * TENTH_PX
          }}
          onScroll={(event) => {
            const tenths = Math.round(event.currentTarget.scrollLeft / TENTH_PX)
            onChange((LEAST * 10 + tenths) / 10)
          }}
          className="overflow-x-auto border-y border-rule [scrollbar-width:none]"
        >
          <div className="w-max px-[50%]">
            <div className="flex h-20 w-[113880px] bg-[linear-gradient(90deg,var(--color-ink)_2px,transparent_2px),linear-gradient(90deg,var(--color-muted)_1px,transparent_1px)] bg-[length:120px_34px,12px_20px] bg-repeat-x">
              {POUNDS.map((pound) => (
                <span
                  key={pound}
                  className="flex w-30 shrink-0 -translate-x-1/2 items-end justify-center pb-2 text-[15px] text-muted"
                >
                  {pound}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="my-2 text-center text-sm text-muted">{hint}</p>
    </div>
  )
}
