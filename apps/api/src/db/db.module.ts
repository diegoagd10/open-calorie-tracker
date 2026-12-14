import { Global, Module } from '@nestjs/common'
import { AppConfig } from '../config/config.js'
import { Database } from './database.js'

@Global()
@Module({
  providers: [
    {
      provide: Database,
      inject: [AppConfig],
      useFactory: (config: AppConfig) => Database.connect(config.databaseUrl, config.webSecret),
    },
  ],
  exports: [Database],
})
export class DbModule {}
