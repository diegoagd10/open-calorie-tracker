import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common'
import { AccessTokenGuard, CurrentWebSession } from '../../access-token.guard.js'
import type { WebSession } from '../../web/web-provider.js'
import { OAuthAccess } from '../access.js'

@Controller()
@UseGuards(AccessTokenGuard)
export class ConnectionsController {
  constructor(private readonly access: OAuthAccess) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentWebSession() session: WebSession) {
    return this.access.list(session.actor)
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  disconnect(
    @CurrentWebSession() session: WebSession,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.access.disconnect(session.actor, id)
  }
}
