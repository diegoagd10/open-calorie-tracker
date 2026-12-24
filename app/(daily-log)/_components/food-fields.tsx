import { TextField } from '../../_shared/_components/decimal-field'
import { FieldGrid } from '../../_shared/_components/form'
import type { FoodField } from '../_lib/food-draft.model'

type FoodFieldsProps = { fields: FoodField[]; disabled: boolean }

export function FoodFields({ fields, disabled }: FoodFieldsProps) {
  return (
    <FieldGrid>
      {fields.map(({ key, label, inputMode, maxLength, value, error, onChange }) => (
        <TextField
          key={key}
          label={label}
          inputMode={inputMode}
          maxLength={maxLength}
          value={value}
          error={error}
          disabled={disabled}
          onChange={onChange}
        />
      ))}
    </FieldGrid>
  )
}
