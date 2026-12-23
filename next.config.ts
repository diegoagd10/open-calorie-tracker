import { copyFile, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { NextConfig } from 'next'
import { withSentryConfig } from '@sentry/nextjs/config'

const nextConfig: NextConfig = {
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
