import { isDeepStrictEqual } from 'node:util'

const imageInputs = new Set([
  'mise.toml',
  'scripts/temps-start.ts',
  'packages/shared/vite.config.ts',
  'apps/api/nest-cli.json',
  'apps/api/drizzle.config.ts',
  'apps/api/src/main.ts',
  'apps/api/src/app.ts',
  'apps/api/src/db/database.ts',
  'apps/api/src/db/schema.ts',
  'apps/api/src/db/web-cutover.ts',
  'apps/api/src/db/backfill-serving-size-keys.ts',
])

const packageFields = new Set([
  'name',
  'version',
  'type',
  'main',
  'module',
  'exports',
  'imports',
  'types',
  'files',
  'bin',
  'engines',
  'packageManager',
  'overrides',
  'pnpm',
  'resolutions',
  'os',
  'cpu',
  'libc',
  'publishConfig',
  'sideEffects',
])

function imageManifest(source: string) {
  const manifest = JSON.parse(source) as Record<string, unknown>
  const scripts = manifest['scripts'] as Record<string, string> | undefined
  return {
    scripts: Object.fromEntries(
      Object.entries(scripts ?? {}).filter(([name]) =>
        /^(pre|post)?(build|install|prepare|pack|deploy)$/.test(name),
      ),
    ),
    fields: Object.fromEntries(
      Object.entries(manifest).filter(
        ([key]) => /dependencies$/i.test(key) || packageFields.has(key),
      ),
    ),
  }
}

export function needsDocker(changed: string[], versions: (path: string) => [string, string]) {
  return changed.some((file) => {
    if (
      imageInputs.has(file) ||
      file.startsWith('apps/api/drizzle/') ||
      file.startsWith('patches/') ||
      file.endsWith('.dockerignore') ||
      /^apps\/web\/(next|postcss)\.config\./.test(file) ||
      /^(apps\/(api|web)\/|packages\/shared\/)?tsconfig(\.[^/]+)?\.json$/.test(file) ||
      /(^|\/)(\.npmrc|\.npmignore|\.pnpmfile\.cjs|Dockerfile(\..+)?|(?:docker-)?compose(?:\..+)?\.ya?ml|pnpm-(lock|workspace)\.yaml)$/.test(
        file,
      )
    )
      return true
    if (!/(^|\/)package\.json$/.test(file)) return false
    const [before, after] = versions(file)
    return !isDeepStrictEqual(imageManifest(before), imageManifest(after))
  })
}
