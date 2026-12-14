import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { type ApiScope, INSUFFICIENT_SCOPE_MESSAGE } from '@open-calorie-tracker/shared'
import type { Request } from 'express'
import { AuthService } from './auth.service.js'
import type { RestActor } from './policy/actors.js'

type AuthenticatedRequest = Request & { actor?: RestActor }

export const bearerToken = (request: Request): string => {
  const fields = request.headersDistinct['authorization']
  const token =
    fields?.length === 1 ? /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(fields[0] ?? '')?.[1] : undefined
  if (token === undefined) throw new UnauthorizedException()
  return token
}

export const RequiresScope = Reflector.createDecorator<ApiScope>()

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const actor = await this.auth.verifyAccessToken(bearerToken(request))
    if (actor === null) throw new UnauthorizedException()

    if (actor.kind === 'api-key') {
      const required = this.reflector.getAllAndOverride(RequiresScope, [
        context.getHandler(),
        context.getClass(),
      ])
      if (required === undefined || !actor.scopes.includes(required)) {
        throw new ForbiddenException(INSUFFICIENT_SCOPE_MESSAGE)
      }
    }

    request.actor = actor
    return true
  }
}

export const UserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().actor?.userId,
)
