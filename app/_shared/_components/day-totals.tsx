type Tone = 'protein' | 'carbs' | 'fat' | 'fiber' | 'sugar' | 'sodium' | 'kcal'
type DayTotalsProps = {
  label: string
  calories: string
  goal: { text: string; note: string; share: number; over: boolean } | undefined
  nutrients: {
    label: string
    value: string
    unit: string
    tone: Tone
    goal: { note: string; share: number; over: boolean } | undefined
  }[]
}

const ARC = Math.PI * 88

export function DayTotals({ label, calories, goal, nutrients }: DayTotalsProps) {
  return (
    <section aria-label={label} className="mt-8">
      {goal ? (
        <div className="relative mx-auto max-w-66">
          <svg
            viewBox="0 0 200 108"
            aria-hidden="true"
            className="w-full"
            fill="none"
            strokeWidth="15"
            strokeLinecap="round"
          >
            <path d="M12 100a88 88 0 0 1 176 0" className="stroke-soft" />
            {goal.share > 0 && (
              <path
                d="M12 100a88 88 0 0 1 176 0"
                strokeDasharray={`${Math.min(1, goal.share) * ARC} ${ARC * 2}`}
                className={
                  goal.over
                    ? 'stroke-error transition-[stroke-dasharray] duration-500'
                    : 'stroke-kcal transition-[stroke-dasharray] duration-500'
                }
              />
            )}
          </svg>
          <p className="absolute inset-x-0 bottom-1 text-center">
            <span className="block font-serif text-[46px] leading-none tracking-[-0.04em]">
              {goal.text}
            </span>
            <span className="mt-1 block text-[15px] text-muted">{goal.note}</span>
          </p>
        </div>
      ) : (
        <p className="text-center text-[17px] text-muted">
          <span className="font-serif text-[64px] leading-none tracking-[-0.035em] text-ink">
            {calories}
          </span>{' '}
          kcal
        </p>
      )}
      {goal && <p className="mt-2 text-center text-sm text-muted">{calories} kcal eaten</p>}
      <ul className="mt-6 grid grid-cols-3 gap-2.5">
        {nutrients.map(({ label: name, value, unit, tone, goal: aim }) => (
          <li
            key={name}
            className={[
              'relative overflow-hidden rounded-2xl px-3.5 py-3 text-[13px]',
              aim?.over
                ? 'bg-error/13'
                : tone === 'protein'
                  ? 'bg-protein/13'
                  : tone === 'carbs'
                    ? 'bg-carbs/13'
                    : tone === 'fat'
                      ? 'bg-fat/13'
                      : tone === 'fiber'
                        ? 'bg-fiber/13'
                        : tone === 'sugar'
                          ? 'bg-sugar/13'
                          : 'bg-sodium/13',
            ].join(' ')}
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <Dot tone={tone} />
              {name}
            </span>{' '}
            <span className="mt-1 block font-serif text-2xl leading-7">
              {value} <span className="font-sans text-[13px] text-muted">{unit}</span>
            </span>
            {aim && (
              <>
                {' '}
                <span className={aim.over ? 'font-semibold text-error' : 'text-muted'}>
                  {aim.note}
                </span>
                <svg
                  viewBox="0 0 100 4"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-1 w-full"
                >
                  <rect
                    width={Math.min(1, aim.share) * 100}
                    height="4"
                    className={
                      aim.over
                        ? 'fill-error'
                        : tone === 'protein'
                          ? 'fill-protein'
                          : tone === 'carbs'
                            ? 'fill-carbs'
                            : tone === 'fat'
                              ? 'fill-fat'
                              : tone === 'fiber'
                                ? 'fill-fiber'
                                : tone === 'sugar'
                                  ? 'fill-sugar'
                                  : 'fill-sodium'
                    }
                  />
                </svg>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

type DotProps = { tone: Tone }

export function Dot({ tone }: DotProps) {
  return (
    <span
      className={
        tone === 'kcal'
          ? 'size-2 shrink-0 rounded-full bg-kcal'
          : tone === 'protein'
            ? 'size-2 shrink-0 rounded-full bg-protein'
            : tone === 'carbs'
              ? 'size-2 shrink-0 rounded-full bg-carbs'
              : tone === 'fat'
                ? 'size-2 shrink-0 rounded-full bg-fat'
                : tone === 'fiber'
                  ? 'size-2 shrink-0 rounded-full bg-fiber'
                  : tone === 'sugar'
                    ? 'size-2 shrink-0 rounded-full bg-sugar'
                    : 'size-2 shrink-0 rounded-full bg-sodium'
      }
    />
  )
}
