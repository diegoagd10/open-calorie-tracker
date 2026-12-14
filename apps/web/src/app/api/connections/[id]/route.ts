import type { NextRequest } from 'next/server'
import { disconnect } from '@/clients/connections'
import { relayWithSession } from '../../relay'

type Context = { params: Promise<{ id: string }> }

export async function DELETE(_request: NextRequest, { params }: Context) {
  const { id } = await params
  return relayWithSession((token) => disconnect(token, id))
}
