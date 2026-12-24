import { TextField } from '../../_shared/_components/decimal-field'
import { MealNameMax } from '../_lib/api/models'

type MealNameFieldProps = { name: string; rejected: boolean; onChange: (name: string) => void }

export function MealNameField({ name, rejected, onChange }: MealNameFieldProps) {
  return (
    <TextField
      label="Meal name"
      inputMode="text"
      maxLength={MealNameMax}
      value={name}
      error={rejected && !name.trim() ? 'Type a name for the meal.' : undefined}
      onChange={onChange}
    />
  )
}
