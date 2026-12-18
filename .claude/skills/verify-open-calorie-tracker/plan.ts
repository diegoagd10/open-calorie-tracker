import { isDeepStrictEqual } from 'node:util'

function dependencies(source: string) {
  const manifest = JSON.parse(source) as Record<string, unknown>
  return Object.fromEntries(
    Object.entries(manifest).filter(([key]) =>
      /dependencies$|^(packageManager|overrides|pnpm|resolutions)$/i.test(key),
    ),
  )
}

export function needsDocker(changed: string[], versions: (path: string) => [string, string]) {
  return changed.some((file) => {
    if (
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
