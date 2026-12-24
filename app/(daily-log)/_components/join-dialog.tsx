import { useState } from 'react'
import { Button } from '../../_shared/_components/button'
import { Dialog, DialogActions } from '../../_shared/_components/dialog'
import { LunchBox } from '../../_shared/_components/lunch-box'
import type { Meal } from '../_lib/api/models'
import { groupName } from '../_lib/meal-view'
import { boxOf } from '../_lib/nutrition'
import { MealNameField } from './meal-name-field'

type JoinDialogProps = { meals: Meal[]; onClose: () => void; onJoin: (name: string) => void }

export function JoinDialog({ meals, onClose, onJoin }: JoinDialogProps) {
  const [name, setName] = useState(groupName(meals))
  const [rejected, setRejected] = useState(false)
  return (
    <Dialog
      title="Join in one meal"
      description="Give the meal a name."
      pending={false}
      onDismiss={onClose}
      onSubmit={() => {
        setRejected(true)
        if (!name.trim()) return
        onJoin(name.trim())
        onClose()
      }}
    >
      <LunchBox foods={boxOf(meals.flatMap(({ ingredients }) => ingredients))} size="day" />
      <MealNameField name={name} rejected={rejected} onChange={setName} />
      <DialogActions>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">Join</Button>
      </DialogActions>
    </Dialog>
  )
}
