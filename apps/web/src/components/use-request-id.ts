import { useState } from 'react'

export const useRequestId = () => useState(() => crypto.randomUUID())[0]
