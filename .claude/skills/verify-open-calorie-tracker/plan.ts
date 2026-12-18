import { execFileSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'

const imageInputs = new Set([
  'mise.toml',
  'scripts/temps-start.ts',
  'packages/shared/vite.config.ts',
  'apps/api/nest-cli.json',
  'apps/api/drizzle.config.ts',
])

const startupDirectories = [
  'apps/api/src/config/',
  'apps/api/src/db/',
  'apps/api/src/health/',
  'apps/api/src/auth/web/better-auth/',
  'apps/web/src/clients/',
  'apps/web/src/config/',
]
const startupInput = (file: string) =>
  !file.endsWith('.spec.ts') &&
  (/^apps\/api\/src\/[^/]+\.ts$/.test(file) ||
    startupDirectories.some((dir) => file.startsWith(dir)))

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
      startupInput(file) ||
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

export function requiresDocker(repo: string) {
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
  const base = git('merge-base', 'origin/main', 'HEAD')
  const changed = git('diff', '--name-only', '--no-renames', base, 'HEAD').split('\n')
  const manifest = (ref: string, path: string) =>
    git('ls-tree', '--name-only', ref, '--', path) ? git('show', ref + ':' + path) : '{}'
  return needsDocker(changed, (path) => [manifest(base, path), manifest('HEAD', path)])
}
