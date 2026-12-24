import { useId } from 'react'

type TextFieldProps = {
  label: string
  inputMode: 'decimal' | 'text'
  maxLength?: number | undefined
  value: string
  error?: string | undefined
  disabled?: boolean
  onChange: (value: string) => void
}

export function TextField({
  label,
  inputMode,
  maxLength,
  value,
  error,
  disabled = false,
  onChange,
}: TextFieldProps) {
  const errorId = useId()
  return (
    <div>
      <label className="block text-[15px] font-medium">
        {label}
        <input
          type="text"
          inputMode={inputMode}
          maxLength={maxLength}
          autoCapitalize="none"
          spellCheck={false}
          autoComplete="off"
          value={value}
          disabled={disabled}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : errorId}
          onChange={(event) => onChange(event.target.value)}
          className="mt-2 block h-13 w-full rounded-xl border border-muted bg-page px-4 text-lg aria-invalid:border-error disabled:text-muted"
        />
      </label>
      {error !== undefined && (
        <p id={errorId} role="status" className="mt-2 text-sm font-medium text-error">
          {error}
        </p>
      )}
    </div>
  )
}
