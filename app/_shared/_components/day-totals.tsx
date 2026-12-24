type Tone = 'protein' | 'carbs' | 'fat' | 'fiber' | 'sugar' | 'sodium' | 'kcal'
type DayTotalsProps = {
  label: string
  calories: string
  nutrients: { label: string; value: string; unit: string; tone: Tone }[]
}

export function DayTotals({ label, calories, nutrients }: DayTotalsProps) {
  return (
    <section aria-label={label} className="mt-8">
      <p className="text-center text-[17px] text-muted">
        <span className="font-serif text-[64px] leading-none tracking-[-0.035em] text-ink">
          {calories}
        </span>{' '}
        kcal
      </p>
      <ul className="mt-6 grid grid-cols-3 gap-2.5">
        {nutrients.map(({ label: name, value, unit, tone }) => (
          <li
            key={name}
            className={
              tone === 'protein'
                ? 'rounded-2xl bg-protein/13 px-3.5 py-3 text-[13px]'
                : tone === 'carbs'
                  ? 'rounded-2xl bg-carbs/13 px-3.5 py-3 text-[13px]'
                  : tone === 'fat'
                    ? 'rounded-2xl bg-fat/13 px-3.5 py-3 text-[13px]'
                    : tone === 'fiber'
                      ? 'rounded-2xl bg-fiber/13 px-3.5 py-3 text-[13px]'
                      : tone === 'sugar'
                        ? 'rounded-2xl bg-sugar/13 px-3.5 py-3 text-[13px]'
                        : 'rounded-2xl bg-sodium/13 px-3.5 py-3 text-[13px]'
            }
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <Dot tone={tone} />
              {name}
            </span>{' '}
            <span className="mt-1 block font-serif text-2xl leading-7">
              {value} <span className="font-sans text-[13px] text-muted">{unit}</span>
            </span>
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
