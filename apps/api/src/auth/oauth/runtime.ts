import { Injectable, type OnModuleInit } from '@nestjs/common'
import { AppConfig } from '../../config/config.js'
import type { OAuthConfig } from '../../config/oauth.js'
import { Database } from '../../db/database.js'
import type { Issuer } from './issuer.js'
import type { issuerReader } from './reader.js'

type ActiveIssuer = { config: OAuthConfig; issuer: Issuer; reader: ReturnType<typeof issuerReader> }

@Injectable()
export class OAuthRuntime implements OnModuleInit {
  private current?: ActiveIssuer

  constructor(
    private readonly config: AppConfig,
    private readonly database: Database,
  ) {}

  get active() {
    return this.current
  }

  async onModuleInit() {
    const { oauth } = this.config
    if (!oauth) return
    const { createIssuer, ensureGrokBot } = await import('./issuer.js')
    const { issuerReader } = await import('./reader.js')
    const issuer = createIssuer(this.database, oauth)
    await ensureGrokBot(issuer, oauth.origin + '/mcp')
    const reader = issuerReader(issuer, oauth)
    await reader.verify(this.database)
    this.current = { config: oauth, issuer, reader }
  }
}
