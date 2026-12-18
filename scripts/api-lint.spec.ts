import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

await test('real lint rejects unvalidated inputs, local catches, new layers and glossary aliases', () => {
  const dir = mkdtempSync('apps/api/src/lint-fixture-')
  try {
    const file = join(dir, 'sample.controller.ts')
    writeFileSync(
      file,
      `
      import { Body, Delete, Query } from '@nestjs/common'
      class FoodRepository {}
      class FoodMapper {}
      class FoodError extends Error {}
      export class Sample {
        @Delete()
        erase(@Body() meal: unknown, @Query() filter: unknown) {
          try { return [meal, filter] } catch { return [] }
        }
      }
    `,
    )
    const { status, stdout, stderr } = spawnSync(
      'pnpm',
      ['exec', 'vp', 'lint', '--format', 'json', file],
      { encoding: 'utf8' },
    )
    assert.equal(status, 1, stderr)
    const report = JSON.parse(stdout) as { diagnostics: { code: string; message: string }[] }
    const errors = report.diagnostics.filter((d) => d.code === 'api(boundary)')
    assert.equal(errors.filter((d) => d.message.includes('ZodValidationPipe')).length, 2, stdout)
    assert.equal(errors.filter((d) => d.message.includes('Drizzle')).length, 3, stdout)
    assert.ok(
      errors.some((d) => d.message.includes('remove')),
      stdout,
    )
    assert.ok(
      errors.some((d) => d.message.includes('exceptions outside')),
      stdout,
    )
    assert.ok(
      report.diagnostics.some(
        (d) => d.code === 'glossary(no-avoided-terms)' && d.message.includes('Food entry'),
      ),
      stdout,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

await test('pnpm lint follows Nest bindings and imported pipes independent of file names', () => {
  const dir = mkdtempSync('apps/api/src/boundary-')
  try {
    const files: Record<string, string> = {
      'pipes.ts': `
 import {ZodValidationPipe as Pipe} from '../common/zod-validation.pipe.js'
 import {z} from 'zod'
 export const input = new Pipe(z.string())
 `,
      'valid.ts': `
 import * as nest from '@nestjs/common'
 import {input as validation} from './pipes.js'
 @nest.Controller()
 export class Example {
 @nest.Delete(':id')
 remove(@nest.Body(validation) text:string,@nest.Query(validation) query:string,@nest.Param('id',nest.ParseIntPipe) id:number){return {text,query,id}}
 }
 @nest.Injectable()
 export class ExampleService {
 remove(){throw new nest.NotFoundException()}
 }
 export function unrelated(){try{return 1}catch{return 2}}
 `,
      'snacks.ts': `
 import {Body as Payload, Query as Search, Controller as Routes, Delete as Drop} from '@nestjs/common'
 @Routes('test')
 export class Example {
 @Drop()
 erase(@Payload() text:string,@Search() query:string){try{return {text,query}}catch{return null}}
 }
 `,
      'qualified.ts': `
 import * as n from '@nestjs/common'
 class ZodValidationPipe { transform(value:unknown){return value} }
 @n.Controller()
 export class Example {
 @n.Delete()
 destroy(@n.Body(new ZodValidationPipe()) body:string,@n.Query() query:string,@n.Param('id') id:string){
 return Promise.resolve([body,query,id]).catch(()=>[])
 }
 }
 `,
      'store.ts': `
 import * as n from '@nestjs/common'
 @n.Injectable()
 export class ExampleService {
 deleteEntry(){throw new TypeError('missing')}
 remove(){throw new Error('missing')}
 }
 export class Missing extends n.NotFoundException {}
 @n.Catch()
 export class ExtraFilter {}
 `,
    }
    for (const [name, source] of Object.entries(files)) writeFileSync(join(dir, name), source)
    const lint = (...names: string[]) => {
      const result = spawnSync(
        'pnpm',
        ['lint', '--format', 'json', ...names.map((name) => join(dir, name))],
        { encoding: 'utf8' },
      )
      const { diagnostics } = JSON.parse(result.stdout) as {
        diagnostics: { filename: string; code: string; message: string }[]
      }
      return { status: result.status, diagnostics }
    }
    const valid = lint('valid.ts', 'pipes.ts')
    assert.equal(valid.status, 0, JSON.stringify(valid))
    const bad = lint('snacks.ts', 'qualified.ts', 'store.ts')
    assert.equal(bad.status, 1)
    const checks = (name: string, match: string, count: number) => {
      const actual = bad.diagnostics.filter(
        (d) => d.filename.endsWith(name) && d.code === 'api(boundary)' && d.message.includes(match),
      )
      assert.equal(actual.length, count, name + ' ' + match + ' ' + JSON.stringify(bad))
    }
    for (const name of ['snacks.ts', 'qualified.ts']) {
      checks(name, 'ZodValidationPipe', name === 'snacks.ts' ? 2 : 3)
      checks(name, 'remove', 1)
      checks(name, 'exceptions outside', 1)
    }
    checks('store.ts', 'Drizzle', 3)
    checks('store.ts', 'remove', 1)
    checks('store.ts', 'Logger', 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
