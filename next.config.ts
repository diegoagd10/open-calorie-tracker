import { copyFile, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { NextConfig } from 'next'
import { withSentryConfig } from '@sentry/nextjs/config'

const SECURITY_HEADERS = [
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: SECURITY_HEADERS }],
  productionBrowserSourceMaps: true,
  compiler: {
    runAfterProductionCompile: async ({ distDir }) => {
      const chunks = join(distDir, 'static/chunks')
      const scripts = (await readdir(chunks)).filter((name) => name.endsWith('.js'))
      await Promise.all(
        scripts.map(async (script) => {
          const code = await readFile(join(chunks, script), 'utf8')
          const map = /sourceMappingURL=(\S+)\s*$/.exec(code)?.[1]
          if (map) await copyFile(join(chunks, map), join(chunks, `${script}.map`))
        }),
      )
    },
  },
  ...(process.env.DOCKER_BUILD === '1' ? { output: 'standalone' } : {}),
  experimental: { useOffline: true },
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'] },
    },
  },
}

export default withSentryConfig(nextConfig, { telemetry: false, sourcemaps: { disable: true } })
