import type { Area, AreaAccess } from '../_lib/outside-access.model'

const DRAWINGS: Record<Area, string> = {
  food: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2.500 1-4 4-4 7v4h4',
  water: 'M12 3c4 5 6.500 8 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 11 8 8 12 3z',
  weight: 'M4 7.500h16v12H4zM8.500 13a3.500 3.500 0 0 1 7 0M12 13l1.600-2',
  goals: 'M6 21V4M6 5h11l-2.500 4L17 13H6',
}

type AccessListProps = {
  label: string
  areas: AreaAccess[]
  disabled: boolean
  onChange: (area: Area, on: boolean) => void
}

export function AccessList({ label, areas, disabled, onChange }: AccessListProps) {
  return (
    <ul aria-label={label} className="grid gap-3 text-left">
      {areas.map(({ area, title, detail, on, available }) => (
        <li
          key={area}
          className={
            !on
              ? 'rounded-3xl border border-rule'
              : area === 'food'
                ? 'rounded-3xl border border-transparent bg-kcal/15'
                : area === 'water'
                  ? 'rounded-3xl border border-transparent bg-drink/15'
                  : area === 'weight'
                    ? 'rounded-3xl border border-transparent bg-accent/15'
                    : 'rounded-3xl border border-transparent bg-fat/15'
          }
        >
          <label className="flex min-h-26 items-center gap-3 px-4.5 py-4">
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2.5 text-lg font-semibold">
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
                  <path d={DRAWINGS[area]} />
                </svg>
                {title}
              </span>
              <span className="mt-1 block text-sm leading-5 text-pretty text-muted">{detail}</span>
            </span>
            {available && (
              <span className="flex shrink-0 flex-col items-center">
                <input
                  type="checkbox"
                  role="switch"
                  aria-label={title}
                  checked={on}
                  disabled={disabled}
                  onChange={(event) => onChange(area, event.target.checked)}
                  className="peer absolute size-12 cursor-pointer opacity-0"
                />
                <span
                  aria-hidden="true"
                  className="flex h-7 w-12 items-center rounded-full border border-muted bg-soft px-1 outline-accent transition-colors peer-checked:justify-end peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline-3 peer-focus-visible:outline-offset-3"
                >
                  <span
                    className={on ? 'size-5 rounded-full bg-page' : 'size-5 rounded-full bg-muted'}
                  />
                </span>
                <span aria-hidden="true" className="mt-1.5 text-[13px] font-semibold">
                  {on ? 'On' : 'Off'}
                </span>
              </span>
            )}
          </label>
        </li>
      ))}
    </ul>
  )
}
