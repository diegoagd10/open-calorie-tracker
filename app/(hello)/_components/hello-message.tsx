'use client'

import { useEffect, useState } from 'react'

export function HelloMessage() {
  const [message, setMessage] = useState('Loading…')

  useEffect(() => {
    fetch('/api/hello')
      .then((res) => res.json() as Promise<{ message: string }>)
      .then((data) => setMessage(data.message))
      .catch(() => setMessage('Could not reach the API'))
  }, [])

  return <h1>{message}</h1>
}
