type WeightPathProps = {
  title: string
  start: number
  now: number
  goal: number
  facts: { label: string; value: string }[]
}

const acrossAt = (part: number): number => 60 + Math.sin(part * Math.PI * 2.5) * 34
const downAt = (part: number): number => 22 + part * 236
const pathTo = (part: number): string =>
  [...Array(61).keys()]
    .map((index) => (index / 60) * part)
    .map((at, index) => `${index ? 'L' : 'M'}${acrossAt(at).toFixed(1)} ${downAt(at).toFixed(1)}`)
    .join('')

const STEPS = [1, 2, 5, 10, 25, 50, 100, 250]
const MOST_MARKS = 5

export function WeightPath({ title, start, now, goal, facts }: WeightPathProps) {
  const span = start - goal
  const share = Math.min(Math.max((start - now) / span, 0), 1)
  const step = STEPS.find((size) => span / size <= MOST_MARKS) ?? span
  const marks = [...Array(Math.floor(span / step) + 1).keys()]
    .map((index) => Number((start - index * step).toFixed(1)))
    .filter((mark) => mark - goal > span * 0.12)

  return (
    <section aria-label={title} className="mt-10">
      <h2 className="text-xl font-semibold tracking-[-0.03em]">{title}</h2>
      <div className="mt-3 grid grid-cols-[1fr_auto] items-center gap-4 sm:mx-auto sm:max-w-md">
        <svg viewBox="0 0 200 286" aria-hidden="true" className="w-full" fill="none">
          <path d={pathTo(1)} className="stroke-soft" strokeWidth="13" strokeLinecap="round" />
          <path
            d={pathTo(share)}
            className="stroke-accent"
            strokeWidth="13"
            strokeLinecap="round"
          />
          {marks.map((mark) => {
            const part = (start - mark) / span
            return (
              <g key={mark}>
                <circle cx={acrossAt(part)} cy={downAt(part)} r="4" className="fill-page" />
                <text
                  x={acrossAt(part) + 15}
                  y={downAt(part) + 4.5}
                  fontSize="13"
                  className="fill-muted"
                >
                  {mark}
                  {mark === start ? ' start' : now <= mark ? ' done' : ''}
                </text>
              </g>
            )
          })}
          <circle
            cx={acrossAt(share)}
            cy={downAt(share)}
            r="11"
            className="fill-kcal stroke-page"
            strokeWidth="3"
          />
          <g transform={`translate(${acrossAt(1)} ${downAt(1)})`}>
            <path
              d="M0 0v-34M0-34l24 8-24 8"
              className="fill-gold stroke-ink"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <text x="30" y="-20" fontSize="17" fontWeight="600" className="fill-ink">
              {goal} goal
            </text>
          </g>
        </svg>
        <dl className="grid gap-5 pr-2 text-right">
          {facts.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="font-serif text-3xl leading-8">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
