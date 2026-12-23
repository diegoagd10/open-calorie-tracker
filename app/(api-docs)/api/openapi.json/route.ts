import { readFileSync } from 'node:fs'
import { parse } from 'yaml'

export const dynamic = 'force-static'

export function GET(): Response {
  return new Response(JSON.stringify(parse(readFileSync('openapi.yaml', 'utf8'))), {
    headers: { 'Content-Type': 'application/json' },
  })
}
