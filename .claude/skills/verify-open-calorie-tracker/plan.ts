import { isDeepStrictEqual } from 'node:util'

function dependencies(source: string) {
  const manifest = JSON.parse(source) as Record<string, unknown>
  const scripts = manifest['scripts'] as Record<string, string> | undefined
  const imageScripts = Object.fromEntries(
    Object.entries(scripts ?? {}).filter(([name]) =>
      /^(pre|post)?(build|install|prepare)$/.test(name),
    ),
  )
  return {
    imageScripts,
    dependencies: Object.fromEntries(
      Object.entries(manifest).filter(([key]) =>
        /dependencies$|^(packageManager|overrides|pnpm|resolutions)$/i.test(key),
      ),
    ),
  }
}

export function needsDocker(changed: string[], versions: (path: string) => [string, string]) {
  return changed.some((file) => {
    if (
      file === 'scripts/temps-start.ts' ||
      file === 'mise.toml' ||
      file.endsWith('.dockerignore') ||
      /(^|\/)(Dockerfile(\..+)?|(?:docker-)?compose(?:\..+)?\.ya?ml|pnpm-(lock|workspace)\.yaml)$/.test(
        file,
      )
    )
      return true
    if (!/(^|\/)package\.json$/.test(file)) return false
    const [before, after] = versions(file)
    return !isDeepStrictEqual(dependencies(before), dependencies(after))
  })
}
