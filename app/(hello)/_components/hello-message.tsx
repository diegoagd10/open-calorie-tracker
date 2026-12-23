'use client'

import { useEffect, useState } from 'react'
import { Heading } from '../../_shared/_components/heading'
import { MessageResponse } from '../../_shared/_lib/message-response.model'

export function HelloMessage() {
  const [message, setMessage] = useState('Loading…')

  useEffect(() => {
    fetch('/api/hello')
      .then(async (res) => MessageResponse.parse(await res.json()))
      .then((data) => setMessage(data.message))
      .catch(() => setMessage('Could not reach the API'))
  }, [])

  return <Heading live>{message}</Heading>
}
