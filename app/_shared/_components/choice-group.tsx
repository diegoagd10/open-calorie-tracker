import type { ReactNode } from 'react'

type ChoiceGroupProps = {
  name: string
  title: string
  description: string
  options: readonly { label: string; value: string; preview: ReactNode }[]
  value: string | undefined
  onChange: (value: string) => void
  children?: ReactNode
}

export function ChoiceGroup({
  name,
  title,
  description,
  options,
  value,
  onChange,
  children,
}: ChoiceGroupProps) {
  return (
    <fieldset>
      <legend className="text-xl font-semibold tracking-[-0.035em]">{title}</legend>
      <p className="mt-1.5 text-[15px] text-muted sm:text-base">{description}</p>
      <div className="mt-6 grid grid-cols-3 gap-2.5 sm:gap-5">
        {options.map(({ label, value: optionValue, preview }) => (
          <label key={optionValue} className="group relative min-w-0">
            <input
              type="radio"
              name={name}
              className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
              value={optionValue}
              checked={value === optionValue}
              onChange={(event) => onChange(event.target.value)}
            />
            <span
              aria-hidden="true"
              className="relative block aspect-[1.42] overflow-hidden rounded-xl border border-rule outline-accent transition-shadow group-hover:shadow-md peer-checked:outline-2 peer-checked:outline-offset-2 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-[6px]"
            >
              {preview}
            </span>
            <span className="mt-3 flex min-h-9 items-center justify-center gap-1.5 text-sm font-medium sm:gap-2 sm:text-base">
              <span
                aria-hidden="true"
                className="size-4 rounded-full border border-muted group-has-checked:border-[5px] group-has-checked:border-accent"
              />
              {label}
            </span>
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  )
}
