'use client'

import { useState } from 'react'
import { TextButton } from '../../../_shared/_components/button'
import { EntryCodeDialog } from './entry-code-dialog'

type EntryCodeButtonProps = { destination: '/' | '/settings' }

export function EntryCodeButton({ destination }: EntryCodeButtonProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <TextButton tone="muted" onClick={() => setOpen(true)}>
        Use an entry code
      </TextButton>
      {open && <EntryCodeDialog destination={destination} onClose={() => setOpen(false)} />}
    </>
  )
}
