import { Body, Controller, HttpCode, HttpStatus, Ip, Put, UseGuards } from '@nestjs/common'
import { type ChangePasswordInput, changePasswordSchema } from '@open-calorie-tracker/shared'
import { AccessTokenGuard, CurrentWebSession } from '../../auth/access-token.guard.js'
import { AuthService } from '../../auth/auth.service.js'
import type { WebSession } from '../../auth/web/web-provider.js'
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js'

@Controller()
@UseGuards(AccessTokenGuard)
export class PasswordController {
  constructor(private readonly auth: AuthService) {}

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  async change(
    @Ip() ip: string,
    @CurrentWebSession() session: WebSession,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
  ): Promise<void> {
    await this.auth.changePassword(session, body, ip)
  }
}
