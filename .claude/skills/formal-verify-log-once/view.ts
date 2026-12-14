type Variables = {
  revoked: boolean
  deleted: boolean
  dialog: 'delegated' | 'form' | 'sending' | 'error' | 'closed'
  answering: boolean
  rows: Record<string, number>
  list: Record<string, number>
  listIsTrue: boolean
}

export const title = 'Adding one entry'

const DIALOGS = {
  delegated: 'Delegated requests',
  form: 'Filling the form',
  sending: 'Sending',
  error: 'Error shown',
  closed: 'Dialog closed',
}

const logOf = ({ dialog, rows, list }: Variables) => {
  const entries = Object.values(rows)
  if (entries.length === 0) return 'not in the log'
  if (entries.length > 1) return 'in the log more than once'
  const shown = Object.values(list)
  const changed = dialog === 'closed' && shown.length > 0 && shown[0] !== entries[0]
  return changed ? 'in the log with other values than the page shows' : 'in the log once'
}

export const state = (variables: Variables) => {
  const { dialog, answering, listIsTrue } = variables
  if (dialog === 'delegated') {
    const access = variables.revoked ? 'Disconnected' : DIALOGS.delegated
    return access + ', ' + (variables.deleted ? 'protected deletion' : logOf(variables))
  }
  const shown = answering ? 'Saved, answer on its way' : DIALOGS[dialog]
  return `${shown}, ${logOf(variables)}${listIsTrue ? '' : ' but not on the page'}`
}

const LABELS: Record<string, string> = {
  Delegate: 'the calls start',
  Append1: 'a call arrives',
  Append2: 'a call arrives',
  Append3: 'a call arrives',
  RemoveEntry: 'you delete the food entry',
  Disconnect: 'you disconnect',
  PressAdd: 'you press Add',
  Arrive1: 'the API saves the entry',
  Arrive2: 'the API saves the entry',
  Arrive3: 'the API saves the entry',
  AnswerArrives: 'the answer arrives',
  AnswerLost: 'the answer is lost',
  RequestLost: 'the request is lost or late',
  RequestLate: 'the request is lost or late',
  Cancel: 'you press Cancel',
}

export const step = (action: string) => LABELS[action] ?? null
