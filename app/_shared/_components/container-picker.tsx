import { useId } from 'react'
import { ContainerArt } from './container-art'

type ContainerPickerProps = {
  label: string
  options: { value: string; label: string; shape: string; size: number }[]
  value: string | undefined
  disabled: boolean
  onChange: (value: string) => void
}

export function ContainerPicker({
  label,
  options,
  value,
  disabled,
  onChange,
}: ContainerPickerProps) {
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="-mx-6 flex gap-2 overflow-x-auto px-6 py-1 [scrollbar-width:none]"
    >
      {options.map((option) => (
        <label
          key={option.value}
          className="relative flex min-w-15 flex-1 flex-col items-center justify-end gap-2 rounded-2xl border-2 border-transparent bg-drink/12 px-1 pt-3 pb-2 text-sm font-semibold transition-colors has-checked:border-action has-focus-visible:outline-3 has-focus-visible:outline-accent"
        >
          <input
            type="radio"
            name={name}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            value={option.value}
            checked={option.value === value}
            disabled={disabled}
            onChange={() => onChange(option.value)}
          />
          <ContainerArt shape={option.shape} size={option.size} scale={0.7} />
          <span className="line-clamp-1 break-all">{option.label}</span>
        </label>
      ))}
    </div>
  )
}

type PortionPickerProps = {
  label: string
  options: { label: string; value: string }[]
  value: string
  disabled: boolean
  onChange: (value: string) => void
}

export function PortionPicker({ label, options, value, disabled, onChange }: PortionPickerProps) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-2">
      {options.map((option) => (
        <label
          key={option.label}
          className="relative flex min-h-11 items-center justify-center rounded-full bg-soft text-[15px] font-semibold transition-colors has-checked:bg-action has-checked:text-on-action has-focus-visible:outline-3 has-focus-visible:outline-accent"
        >
          <input
            type="radio"
            name={name}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            value={option.value}
            checked={option.value === value}
            disabled={disabled}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  )
}
