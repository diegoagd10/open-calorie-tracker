'use client'

import { useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { Dialog, DialogActions } from '../../_shared/_components/dialog'
import { Note } from '../../_shared/_components/note'
import { PasskeyList } from '../../_shared/_components/settings-links'
import { ApiFailure } from '../../_shared/_lib/api-failure'
import { useSubmission } from '../../_shared/_lib/use-submission'
import { deletePasskey } from '../_lib/passkeys-actions'
import type { ListedPasskey } from '../_lib/saved-passkey.model'

type MyPasskeysProps = { passkeys: ListedPasskey[] }

export function MyPasskeys({ passkeys }: MyPasskeysProps) {
  const [deleting, setDeleting] = useState<ListedPasskey>()
  const { pending, error, submit, dismiss } = useSubmission(() => setDeleting(undefined))

  return (
    <>
      <PasskeyList
        label="Your passkeys"
        passkeys={passkeys.map((passkey) => ({
          key: passkey.id,
          name: passkey.name,
          detail: passkey.detail,
          onDelete: passkeys.length > 1 ? (): void => setDeleting(passkey) : undefined,
        }))}
      />
      {deleting && (
        <Dialog
          title="Delete this passkey?"
          description={[deleting.name, deleting.detail].filter(Boolean).join(' · ')}
          pending={pending}
          onDismiss={dismiss}
          onSubmit={() =>
            void submit(async () => {
              if ((await deletePasskey(deleting.id)) === 'only passkey')
                throw new ApiFailure(
                  'This is your only passkey. Add another one before you delete it.',
                )
            })
          }
        >
          <Note>
            It won’t sign you in anymore. Keep the one you created at this address. Your device may
            still show the deleted one until you remove it there too.
          </Note>
          {error && <Alert>{error}</Alert>}
          <DialogActions>
            <Button variant="secondary" disabled={pending} onClick={dismiss}>
              Cancel
            </Button>
            <Button type="submit" pending={pending}>
              Delete
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  )
}
