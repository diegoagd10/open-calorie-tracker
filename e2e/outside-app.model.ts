export type OutsideApp = { id: string; redirect: string }

export type AccessRequest = { url: string; verifier: string }

export type TokenRequest = {
  grant_type: 'authorization_code' | 'refresh_token'
  client_id: string
  redirect_uri?: string
  code?: string
  code_verifier?: string
  refresh_token?: string
}

export type Reply = { status: number; challenge: string; body: string }

export type ToolInput = {
  id?: number
  amount?: number
  requestId?: string
  date?: string
  timeZone?: string
}

export type ToolCall = { name: string; arguments: ToolInput }

export type ToolResult = { failed: boolean; text: string }
