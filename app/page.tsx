'use client'

import { useEffect, useState } from 'react'

export default function Home() {
  const [message, setMessage] = useState('Loading…')

  useEffect(() => {
    fetch('/api/hello')
      .then((res) => res.json() as Promise<{ message: string }>)
      .then((data) => setMessage(data.message))
      .catch(() => setMessage('Could not reach the API'))
  }, [])

  return (
    <main>
      <h1>{message}</h1>
    </main>
  )
}
