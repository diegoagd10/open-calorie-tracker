import {
  type ApiTokenRequest,
  type ApiTokenResponse,
  type LoginInput,
  type LoginResponse,
  type RegisterInput,
  type SessionResponse,
  apiTokenRequestSchema,
  loginSchema,
  registerSchema,
} from '@open-calorie-tracker/shared'
import { Body, Controller, Get, Header, HttpCode, HttpStatus, Ip, Post, Req } from '@nestjs/common'
import type { Request } from 'express'
import { ZodValidationPipe } from '../common/zod-validation.pipe.js'
import { UsersService } from '../users/users.service.js'
import { bearerToken } from './access-token.guard.js'
import { ApiKeyAccess } from './api-keys/api-key-access.js'
import { AuthService } from './auth.service.js'

const optionalBearer = (request: Request) =>
  request.headers.authorization === undefined ? undefined : bearerToken(request)

@Controller('v1')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly apiKeys: ApiKeyAccess,
    private readonly users: UsersService,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body(new ZodValidationPipe(loginSchema)) body: LoginInput, @Ip() ip: string) {
    return this.auth.login(body, ip)
  }

  @Post('register')
  register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
  ): Promise<LoginResponse> {
    return this.auth.register(body)
  }

  @Get('session')
  @Header('Cache-Control', 'no-store')
  async session(@Req() request: Request): Promise<SessionResponse> {
    if (await this.auth.hasSession(optionalBearer(request))) return { state: 'authenticated' }
    return { state: (await this.users.hasAny()) ? 'anonymous' : 'setup' }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  logout(@Req() request: Request): Promise<void> {
    return this.auth.logout(optionalBearer(request))
  }

  @Post('token')
  @HttpCode(HttpStatus.OK)
  token(
    @Body(new ZodValidationPipe(apiTokenRequestSchema)) { apiKey }: ApiTokenRequest,
  ): Promise<ApiTokenResponse> {
    return this.apiKeys.exchange(apiKey)
  }
}
