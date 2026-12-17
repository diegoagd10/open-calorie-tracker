import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { expect, it } from 'vite-plus/test'

const src = join(import.meta.dirname, '..')
const sources = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
  .map((file) => ({
    file: relative('.', join('src', file)).replaceAll('\\', '/'),
    text: readFileSync(join(src, file), 'utf8'),
  }))

const filesWith = (pattern: RegExp, allowed: (file: string) => boolean) =>
  sources.filter(({ file, text }) => !allowed(file) && pattern.test(text)).map(({ file }) => file)

it('scans the source tree', () => {
  expect(sources.map(({ file }) => file)).toContain('src/mcp/mcp.service.ts')
})

it('only authorization code throws ForbiddenException, which MCP clients read as a scope problem', () => {
  expect(filesWith(/new ForbiddenException\(/, (file) => file.startsWith('src/auth/'))).toEqual([])
})

it('only authorization and the MCP client contracts read the legacy meals scopes', () => {
  expect(
    filesWith(
      /meals:(read|append)/,
      (file) =>
        file.startsWith('src/auth/') ||
        file === 'src/mcp/outcomes.ts' ||
        file === 'src/mcp/legacy.ts',
    ),
  ).toEqual([])
})

it('only the outcome classifier inspects exception classes in MCP code', () => {
  expect(
    filesWith(
      /instanceof \w+Exception/,
      (file) => !file.startsWith('src/mcp/') || file === 'src/mcp/outcomes.ts',
    ),
  ).toEqual([])
})
