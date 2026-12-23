import * as Sentry from '@sentry/nextjs'
import { useState } from 'react'
import { Alert } from '../../../_shared/_components/alert'
import { Button } from '../../../_shared/_components/button'
import { Dialog, DialogActions } from '../../../_shared/_components/dialog'
import { TextField } from '../../../_shared/_components/decimal-field'
import { authClient } from '../../../_shared/_lib/auth-client'
import { GENERIC_ERROR_MESSAGE, PASSKEY_FAILED_MESSAGE } from '../../../_shared/_lib/messages'

type EntryCodeDialogProps = { destination: '/' | '/settings'; onClose: () => void }

export function EntryCodeDialog({ destination, onClose }: EntryCodeDialogProps) {
  const [code, setCode] = useState('')
  const [signedIn, setSignedIn] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()

  const leave = (): void => window.location.replace(destination)

  const attempt = async (
    request: () => Promise<string | undefined>,
    unanswered: string,
  ): Promise<void> => {
    setPending(true)
    setError(undefined)
    try {
      setError(await request())
    } catch (failure) {
      Sentry.captureException(failure)
      setError(unanswered)
    }
    setPending(false)
  }

  const enter = async (): Promise<string | undefined> => {
    const { error: refusal } = await authClient.oneTimeToken.verify({ token: code })
    if (refusal === null) setSignedIn(true)
    else
      return refusal.status === 400
        ? 'That code doesn’t work. Create a new one in Settings.'
        : GENERIC_ERROR_MESSAGE
  }

  const createPasskey = async (): Promise<string | undefined> => {
    const { error: refusal } = await authClient.passkey.addPasskey()
    if (refusal === null) leave()
    else return PASSKEY_FAILED_MESSAGE
  }

  if (signedIn)
    return (
      <Dialog
        key="passkey"
        title="Create a passkey"
        description="You’re signed in. With a passkey you won’t need a code here again."
        pending={pending}
        onDismiss={leave}
        onSubmit={() => void attempt(createPasskey, PASSKEY_FAILED_MESSAGE)}
      >
        {error && <Alert>{error}</Alert>}
        <DialogActions>
          <Button variant="secondary" disabled={pending} onClick={leave}>
            Not now
          </Button>
          <Button type="submit" pending={pending}>
            Create passkey
          </Button>
        </DialogActions>
      </Dialog>
    )

  return (
    <Dialog
      key="code"
      title="Use an entry code"
      description="Create it in Settings, where you’re already signed in."
      pending={pending}
      onDismiss={onClose}
      onSubmit={() => void attempt(enter, GENERIC_ERROR_MESSAGE)}
    >
      <TextField
        inputMode="text"
        label="Entry code"
        value={code}
        disabled={pending}
        onChange={setCode}
      />
      {error && <Alert>{error}</Alert>}
      <DialogActions>
        <Button variant="secondary" disabled={pending} onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" pending={pending}>
          Continue
        </Button>
      </DialogActions>
    </Dialog>
  )
}
