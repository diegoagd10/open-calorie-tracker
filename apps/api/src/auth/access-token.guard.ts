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
import { type Access, JwtAccess } from './jwt-access.js'
import { allowsRoute } from './policy/actors.js'
import { WebProvider, WEB_PREFIX, type WebSession } from './web/web-provider.js'

type AuthenticatedRequest = Request & { auth?: Access }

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
    private readonly jwt: JwtAccess,
    private readonly web: WebProvider,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const credential = bearerToken(request)
    const access = await (credential.startsWith(WEB_PREFIX)
      ? this.web.resolve(credential)
      : this.jwt.resolve(credential))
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
    if (auth?.actor.kind !== 'web') throw new UnauthorizedException()
    return { ...auth, actor: auth.actor }
  },
)
