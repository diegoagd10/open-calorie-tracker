import { deletePasskey } from '../app/(settings)/_lib/passkeys-actions.ts'
import { findPasskeys } from '../app/(settings)/_lib/passkeys.ts'
import { database } from '../app/_shared/_lib/database.ts'
import { passkey } from '../app/_shared/_lib/schema.ts'
import { succeeds } from './network.ts'
import type { Scenario } from './scenario.model.ts'
import { owner } from './stand-ins.ts'

const PASSKEYS = ['old', 'new'] as const

export const scenarios: Scenario[] = [
  {
    name: 'Delete passkeys and its retries',
    rule: 'when the dialog closes, that passkey is gone, and one always stays',
    run: async (choose, presses) => {
      const db = await database()
      await db.insert(passkey).values(
        PASSKEYS.map((id) => ({
          id,
          userId: owner.id,
          credentialID: id,
          publicKey: '',
          counter: 0,
          deviceType: 'multiDevice',
          backedUp: true,
        })),
      )
      for (let press = 1; press <= presses; press++) {
        const id = choose('delete', PASSKEYS)
        let closed = false
        await succeeds(
          deletePasskey(id).then((answer) => {
            closed = answer === 'deleted'
          }),
        )
        const left = (await findPasskeys(owner.id)).map((one) => one.id)
        if (!left.length) return 'No passkey is left to sign in with'
        if (closed && left.includes(id))
          return `The dialog closed, and the list keeps the ${id} one`
      }
      return undefined
    },
  },
]
