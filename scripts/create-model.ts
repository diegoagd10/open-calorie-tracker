import type { Field } from './model-field.model.ts'
import { mkdirSync, writeFileSync } from 'node:fs'
import { modelFolder } from './model-owner.ts'

const internal = process.argv[2] === '--internal'
const [name, ...args] = process.argv.slice(internal ? 3 : 2)
const split = args.indexOf('--for')
if (!name || !/^[A-Z][A-Za-z0-9]*$/.test(name) || split < 1)
  throw new Error('Use pnpm model HelloResponse message:string --for <consumer paths>')
const folder = modelFolder(args.slice(split + 1))
const fields: Field[] = []
for (const input of args.slice(0, split)) {
  const [path, kind, ...rest] = input.split(':')
  if (
    !path ||
    rest.length ||
    !['string', 'number', 'boolean'].includes(kind ?? '') ||
    !/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$/.test(path)
  )
    throw new Error('Expected a field path and primitive type')
  const parts = path.split('.')
  let siblings = fields
  for (const [index, key] of parts.entries()) {
    const existing = siblings.find((field) => field.name === key)
    if (index === parts.length - 1) {
      if (existing || (kind !== 'string' && kind !== 'number' && kind !== 'boolean'))
        throw new Error('Invalid or duplicate field')
      siblings.push({ name: key, kind })
    } else {
      if (existing && !('children' in existing)) throw new Error('Conflicting fields')
      const group = existing ?? { name: key, children: [] }
      if (!existing) siblings.push(group)
      siblings = group.children
    }
  }
}

function render(group: Field[], indent: string = '  '): string {
  return group
    .map((field) => {
      if (internal) {
        const fieldType =
          'children' in field
            ? `{\n${render(field.children, indent + '  ')}\n${indent}}`
            : field.kind
        return `${indent}${field.name}: ${fieldType}`
      }
      const value =
        'children' in field
          ? `z.strictObject({\n${render(field.children, indent + '  ')}\n${indent}})`
          : `z.${field.kind}()`
      return `${indent}${field.name}: ${value},`
    })
    .join('\n')
}
const file = folder + '/' + name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase() + '.model.ts'
mkdirSync(folder, { recursive: true })
writeFileSync(
  file,
  internal
    ? `export type ${name} = {\n${render(fields)}\n}\n`
    : `import { z } from 'zod'

export const ${name} = z.strictObject({
${render(fields)}
})

export type ${name} = z.infer<typeof ${name}>
`,
  { flag: 'wx' },
)
console.log(file)
