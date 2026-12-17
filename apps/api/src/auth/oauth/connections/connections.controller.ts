import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  UseGuards,
} from '@nestjs/common'
import { connectionChangesSchema, type ConnectionChanges } from '@open-calorie-tracker/shared'
import { ZodValidationPipe } from '../../../common/zod-validation.pipe.js'
import { AccessTokenGuard, CurrentWebSession } from '../../access-token.guard.js'
import type { WebSession } from '../../web/web-provider.js'
import { OAuthAccess } from '../access.js'

const grantId = new ParseUUIDPipe({ version: '4' })

@Controller()
@UseGuards(AccessTokenGuard)
export class ConnectionsController {
  constructor(private readonly access: OAuthAccess) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentWebSession() session: WebSession) {
    return this.access.list(session.actor)
  }

  @Get('tools')
  @Header('Cache-Control', 'no-store')
  tools(@CurrentWebSession() session: WebSession) {
    return this.access.access(session.actor)
  }

  @Patch(':id')
  change(
    @CurrentWebSession() session: WebSession,
    @Param('id', grantId) id: string,
    @Body(new ZodValidationPipe(connectionChangesSchema)) body: { changes: ConnectionChanges },
  ) {
    return this.access.change(session.actor, id, body.changes)
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  disconnect(@CurrentWebSession() session: WebSession, @Param('id', grantId) id: string) {
    return this.access.disconnect(session.actor, id)
  }
}
