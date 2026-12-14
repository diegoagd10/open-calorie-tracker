import { oauthConfig, type OAuthConfig } from './oauth.js'
import { z } from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  JWT_ISSUER: z.string().min(1),
  JWT_AUDIENCE: z.string().min(1),
  TRUST_PROXY: z.string().optional(),
  API_KEY_SECRET: z.string().min(32),
  OCT_WEB_SECRET: z.string().min(32),
  // oxlint-disable-next-line local/no-comments
  // Open Food Facts asks every app to name itself and a contact, e.g. "App/1.0 (https://…)".
  OPEN_FOOD_FACTS_USER_AGENT: z.string().min(1),
  OPEN_FOOD_FACTS_URL: z.url().default('https://world.openfoodfacts.org'),
})

// oxlint-disable-next-line local/no-comments
// Express "trust proxy" setting: a hop count, a boolean or a list of trusted addresses.
const parseTrustProxy = (value: string | undefined): boolean | number | string => {
  if (value === undefined || value === 'false') return false
  if (value === 'true') return true
  if (/^\d+$/.test(value)) return Number(value)
  return value
}

export class AppConfig {
  constructor(
    readonly databaseUrl: string,
    readonly jwt: { secret: Uint8Array; issuer: string; audience: string },
    readonly trustProxy: boolean | number | string,
    readonly apiKeySecret: string,
    readonly webSecret: string,
    readonly openFoodFacts: { url: string; userAgent: string },
    readonly oauth: OAuthConfig | undefined,
  ) {}

  static fromEnv(env: NodeJS.ProcessEnv = process.env): AppConfig {
    const parsed = envSchema.parse(env)
    if (
      parsed.OCT_WEB_SECRET === parsed.JWT_SECRET ||
      parsed.OCT_WEB_SECRET === parsed.API_KEY_SECRET
    ) {
      throw new Error('OCT_WEB_SECRET must be independent of JWT_SECRET and API_KEY_SECRET')
    }

    return new AppConfig(
      parsed.DATABASE_URL,
      {
        secret: new TextEncoder().encode(parsed.JWT_SECRET),
        issuer: parsed.JWT_ISSUER,
        audience: parsed.JWT_AUDIENCE,
      },
      parseTrustProxy(parsed.TRUST_PROXY),
      parsed.API_KEY_SECRET,
      parsed.OCT_WEB_SECRET,
      { url: parsed.OPEN_FOOD_FACTS_URL, userAgent: parsed.OPEN_FOOD_FACTS_USER_AGENT },
      oauthConfig(env),
    )
  }
}
