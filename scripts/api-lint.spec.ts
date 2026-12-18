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
 import {ZodValidationPipe} from '../common/zod-validation.pipe.js'
 import {z} from 'zod'
 const schema=z.string()
 class NamePipe extends ZodValidationPipe<typeof schema>{constructor(){super(schema)}}
 const factory=()=>validation
 @nest.Controller()
 export class Example {
 @nest.Post()
 @nest.UsePipes(factory())
 create(@nest.Body() input:string){return input}
 @nest.Post('label')
 label(@nest.Body(NamePipe) input:string, @nest.Query(new NamePipe()) query:string){return {input,query}}
 @nest.Delete(':id')
 remove(@nest.Body(validation) text:string,@nest.Query(factory()) query:string,@nest.Param('id',nest.ParseIntPipe) id:number){return {text,query,id}}
 }
 @nest.Injectable()
 export class ExampleService {
 remove(){throw new nest.NotFoundException()}
 }
 export function unrelated(){try{return 1}catch{return 2}}
 `,
      'snacks.ts': `
 import {Body as Payload, Query as Search, Controller as Routes, Delete as Drop} from '@nestjs/common'
 const Raw=Payload()
 @Routes('test')
 export class Example {
 @Drop()
 erase(@Raw text:string,@Search() query:string){const handle='catch';return Promise.resolve({text,query})[handle](()=>null)}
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
      'raw.ts': `
 import * as n from '@nestjs/common'
 class FoodStore {}
 const fail=()=>{throw new Error('internal')}
 const rescue=(task:Promise<string>)=>task.then(undefined,()=>null)
 @n.Controller()
 export class Endpoint {
 constructor(private store: FoodStore){}
 @n.Post()
 save(@n.Req() req:{body:unknown,query:unknown,params:unknown}, @n.HostParam() host:string,@n.RawBody() raw:Buffer){
 return [req.body,req.query,req.params,host,raw,rescue(Promise.resolve('ok')),Promise.allSettled([])]
 }
 }
 @n.Injectable()
 export class Handler{
 private store=new FoodStore()
 deleteEntry=()=>fail()
 open(){return Promise.reject(new AggregateError([]))}
 }`,
      'disable.ts': `/* oxlint-disable api/boundary */
 import {Body,Controller} from '@nestjs/common'
 @Controller()
 export class Example{save(@Body() raw:string){return raw}}`,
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
    const bad = lint('snacks.ts', 'qualified.ts', 'store.ts', 'raw.ts', 'disable.ts')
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
    checks('raw.ts', 'Drizzle', 4)
    checks('raw.ts', 'exceptions outside', 2)
    checks('raw.ts', 'remove', 1)
    checks('raw.ts', 'ZodValidationPipe', 5)
    assert.ok(
      bad.diagnostics.some(
        (d) => d.filename.endsWith('disable.ts') && d.code === 'local(no-comments)',
      ),
    )
    const nested = spawnSync(
      'pnpm',
      ['exec', 'vp', 'lint', 'src/food-entries/food-entries.controller.ts'],
      { cwd: 'apps/api', encoding: 'utf8' },
    )
    assert.equal(nested.status, 0, nested.stdout + nested.stderr)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
