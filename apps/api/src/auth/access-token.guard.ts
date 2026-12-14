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
import { ApiKeyAccess } from './api-keys/api-key-access.js'
import { allowsRoute, type ApiKeyActor } from './policy/actors.js'
import { WebProvider, WEB_PREFIX, type WebSession } from './web/web-provider.js'

type AuthenticatedRequest = Request & { auth?: WebSession | { actor: ApiKeyActor } }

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
    private readonly apiKeys: ApiKeyAccess,
    private readonly web: WebProvider,
    private readonly reflector: Reflector,
  ) {}

  private async resolve(credential: string) {
    if (credential.startsWith(WEB_PREFIX)) return this.web.resolve(credential)
    const actor = await this.apiKeys.resolveJwt(credential)
    return actor && { actor }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const access = await this.resolve(bearerToken(request))
    if (!access) throw new UnauthorizedException()

    const required = this.reflector.getAllAndOverride(RequiresScope, [
      context.getHandler(),
      context.getClass(),
    ])
    if (!allowsRoute(access.actor, required))
      throw new ForbiddenException(INSUFFICIENT_SCOPE_MESSAGE)

    request.auth = access
    return true
  }
}

export const UserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().auth?.actor.userId,
)

export const CurrentWebSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext): WebSession => {
    const auth = context.switchToHttp().getRequest<AuthenticatedRequest>().auth
    if (auth?.actor.kind !== 'web' || !('credential' in auth)) throw new UnauthorizedException()
    return auth
  },
)
