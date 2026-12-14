import {
  All,
  Controller,
  HttpException,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Request, Response } from 'express'
import { bearerToken } from '../auth/access-token.guard.js'
import { ApiKeyAccess } from '../auth/api-keys/api-key-access.js'
import { API_KEY_PREFIX } from '../auth/api-keys/api-keys.service.js'
import { McpService } from './mcp.service.js'

@Controller('v1/mcp')
export class McpController {
  constructor(
    private readonly apiKeys: ApiKeyAccess,
    private readonly mcp: McpService,
  ) {}

  @Post()
  async handle(@Req() request: Request, @Res() response: Response): Promise<void> {
    const credential = bearerToken(request)
    const actor = credential.startsWith(API_KEY_PREFIX)
      ? await this.apiKeys.resolveKey(credential)
      : await this.apiKeys.resolveJwt(credential)
    if (actor === null) throw new UnauthorizedException()
    const server = this.mcp.serverFor(actor)
    // oxlint-disable-next-line local/no-comments
    // Without a sessionIdGenerator, the transport is stateless.
    const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true })
    response.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(request, response, request.body)
  }

  // oxlint-disable-next-line local/no-comments
  // Without sessions there is no stream to open with GET, nor a session to end with DELETE.
  @All()
  methodNotAllowed(): never {
    throw new HttpException('Method Not Allowed', HttpStatus.METHOD_NOT_ALLOWED)
  }
}
