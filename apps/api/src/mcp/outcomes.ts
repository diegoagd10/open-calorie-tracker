import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  GoneException,
  NotFoundException,
} from '@nestjs/common'
import {
  type McpOperation,
  ENTRY_DELETED_MESSAGE,
  ENTRY_NOT_FOUND_MESSAGE,
  GENERIC_ERROR_MESSAGE,
  INSUFFICIENT_SCOPE_MESSAGE,
} from '@open-calorie-tracker/shared'
import { z } from 'zod'
import type { McpActor } from '../auth/policy/actors.js'
import { isLegacyOAuth } from '../auth/policy/delegated.js'
import { legacyOAuth } from './legacy.js'

export const OUTCOME_KINDS = [
  'denied',
  'deleted',
  'not_found',
  'invalid_args',
  'upstream',
  'unexpected',
] as const
export type OutcomeKind = (typeof OUTCOME_KINDS)[number]

export const classify = (error: unknown): OutcomeKind => {
  if (error instanceof z.ZodError || error instanceof BadRequestException) return 'invalid_args'
  if (error instanceof GoneException) return 'deleted'
  if (error instanceof NotFoundException) return 'not_found'
  if (error instanceof ForbiddenException) return 'denied'
  if (error instanceof BadGatewayException) return 'upstream'
  return 'unexpected'
}

export type Failure = { error: unknown; notFound?: string | undefined }
export type Reply = (failure: Failure) => string
export type Replies = Record<OutcomeKind, Reply>
export type Contract = {
  replies: Replies
  descriptions: Partial<Record<McpOperation, string>>
}

const invalidArgs = ({ error }: Failure) =>
  error instanceof z.ZodError
    ? error.issues.map((issue) => issue.message).join('\n')
    : (error as Error).message
const notFound = ({ notFound }: Failure) => notFound ?? ENTRY_NOT_FOUND_MESSAGE

const current: Contract = {
  replies: {
    denied: () => INSUFFICIENT_SCOPE_MESSAGE,
    deleted: () => ENTRY_DELETED_MESSAGE,
    not_found: notFound,
    invalid_args: invalidArgs,
    upstream: () => GENERIC_ERROR_MESSAGE,
    unexpected: () => GENERIC_ERROR_MESSAGE,
  } satisfies Replies,
  descriptions: {},
}

export const contractFor = (actor: McpActor): Contract =>
  isLegacyOAuth(actor) ? legacyOAuth : current

export const replyTo = (contract: Contract, error: unknown, notFound?: string) =>
  contract.replies[classify(error)]({ error, notFound })
