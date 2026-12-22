'use client'

import { useEffect, useState } from 'react'
import { MessageResponse } from '../../_shared/_lib/message-response.model'

export function HelloMessage() {
  const [message, setMessage] = useState('Loading…')

  useEffect(() => {
    fetch('/api/hello')
      .then(async (res) => MessageResponse.parse(await res.json()))
      .then((data) => setMessage(data.message))
      .catch(() => setMessage('Could not reach the API'))
  }, [])

  return <h1>{message}</h1>
}
