import type { NextRequest } from 'next/server'
import { changeTools, disconnect } from '@/clients/connections'
import { jsonBody, relayWithSession } from '../../relay'

type Context = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, { params }: Context) {
  const { id } = await params
  const body = await jsonBody(request)
  return relayWithSession((token) => changeTools(token, id, body), [409])
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  const { id } = await params
  return relayWithSession((token) => disconnect(token, id))
}
