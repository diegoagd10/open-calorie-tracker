export type OutsideAccess = { userId: string; scopes: string[] }

export type TokenClaims = { sub?: string; azp?: string; scope?: string; iat?: number }

export type ToolAnswer = { content: { type: 'text'; text: string }[]; isError: boolean }
