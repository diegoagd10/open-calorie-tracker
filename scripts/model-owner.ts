import { existsSync, statSync } from 'node:fs'
import { relative, resolve } from 'node:path'

export function modelFolder(consumers: string[]): string {
  const owners = consumers.map((file) => {
    const path = relative(process.cwd(), resolve(file))
    if (existsSync(path) && /^(proxy|instrumentation)\.ts$/.test(path)) return 'app/_shared/_lib'
    if (existsSync(path) && /^[\w-]+\.config\.ts$/.test(path)) return 'scripts'
    if (
      !existsSync(path) ||
      !statSync(path).isFile() ||
      !/^(app|e2e|exploration|scripts)\/.*\.tsx?$/.test(path)
    ) {
      throw new Error('Expected a TypeScript consumer in app, scripts, exploration or e2e')
    }
    const [root, domain, feature] = path.split('/')
    if (root === 'scripts' || root === 'exploration' || root === 'e2e') return root
    if (!domain?.startsWith('(')) return 'app/_shared/_lib'
    if (feature === '_shared' || feature?.startsWith('(')) return `app/${domain}/${feature}/_lib`
    return `app/${domain}/_lib`
  })
  const [first] = owners
  if (!first) throw new Error('Provide at least one consumer')
  if (owners.every((owner) => owner === first)) return first
  if (!owners.every((owner) => owner.startsWith('app/')))
    throw new Error('Keep tests, scripts and app models separate')
  const domain = first.split('/')[1]
  return owners.every(
    (owner) => owner.startsWith(`app/${domain}/`) && owner.split('/').length === 4,
  )
    ? `app/${domain}/_shared/_lib`
    : 'app/_shared/_lib'
}
