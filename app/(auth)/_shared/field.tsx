type FieldProps<Name extends string> = {
  label: string
  name: Name
  type: 'text' | 'password'
  autoComplete: string
  maxLength: number
  value: string
  error: string | undefined
  onChange: (name: Name, value: string) => void
}

export function Field<Name extends string>({
  label,
  name,
  type,
  autoComplete,
  maxLength,
  value,
  error,
  onChange,
}: FieldProps<Name>) {
  const errorId = `${name}-error`
  return (
    <div>
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        maxLength={maxLength}
        required
        value={value}
        onChange={(event) => onChange(name, event.target.value)}
        aria-invalid={error !== undefined}
        aria-describedby={error !== undefined ? errorId : undefined}
      />
      {error !== undefined && <p id={errorId}>{error}</p>}
    </div>
  )
}
