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
 const pipes={body:validation}
 class Schemas{static readonly query=new ZodValidationPipe(schema)}
 @nest.Controller()
 export class Example {
 @nest.Post()
 @nest.UsePipes(factory())
 create(@nest.Body() input:string){return input}
 @nest.Post('members')
 members(@nest.Body(pipes.body) input:string,@nest.Query(Schemas.query) query:string){return {input,query}}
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
      'wrappers.ts': `
 import * as n from '@nestjs/common'
 const {Body:Payload}=n
 const Input=()=>n.Body()
 const Drop=()=>n.Delete()
 const raw=n.createParamDecorator((_:unknown,ctx:n.ExecutionContext)=>ctx.switchToHttp().getRequest<{body:string}>().body)
 const read=(request:{body:string})=>request.body
 const rescue=(task:Promise<string>)=>task.then(undefined,()=>null)
 const fail=()=>{throw new Error('bad')}
 @n.Injectable()
 export class Worker {
  safe(){return rescue(Promise.resolve('ok'))}
  reject(){return new Promise((_,reject)=>reject(new Error('broken')))}
  missing(){throw 'missing'}
  issue(){throw {code:1}}
 }
 @n.Controller()
 export class Endpoint {
  @Drop()
  destroy(@Payload() value:string,@Input() input:string,@raw() text:string,@n.Req() req:{body:string,query:string}){
   const {query}=req
   const all=Promise
   return [value,input,text,query,read(req),rescue(Promise.resolve('ok')),all['allSettled']([]),fail()]
  }
  @n.Post()
  save(@n.Req() {body}:{body:string},@n.Res() res:{req:{body:unknown}}){return [body,res.req.body]}
 }
 class EntryStore {}
 @n.Injectable()
 export class Other {
  @n.Inject(EntryStore) private readonly store!:EntryStore
  run(){return fail()}
 }
 export class Quiet implements n.ExceptionFilter {catch(){return null}}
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
    const bad = lint('snacks.ts', 'qualified.ts', 'store.ts', 'raw.ts', 'wrappers.ts')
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
    checks('raw.ts', 'ZodValidationPipe', 4)
    checks('raw.ts', 'Nest skips pipes', 1)
    checks('wrappers.ts', 'ZodValidationPipe', 7)
    checks('wrappers.ts', 'exceptions outside', 2)
    checks('wrappers.ts', 'remove', 1)
    checks('wrappers.ts', 'Logger', 1)
    checks('wrappers.ts', 'Drizzle', 5)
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

await test('directives cannot silence the API boundary or its independent guard', () => {
  const dir = mkdtempSync('apps/api/src/directives-')
  const path = join(dir, 'controller.ts')
  try {
    const example = `import {Body,Controller,Post} from '@nestjs/common'
     @Controller()
     export class Example{
     @Post()
     save(@Body() raw:string){return raw}
     }`
    writeFileSync(path, '/* oxlint-disable api/boundary */\n' + example)
    const raw = spawnSync('pnpm', ['exec', 'vp', 'lint', '--format', 'json', path], {
      encoding: 'utf8',
    })
    assert.equal(raw.status, 1)
    assert.match(raw.stdout, /local\(no-comments\)/)
    for (const directive of [
      '/* oxlint-disable */',
      '/* oxlint-disable api/boundary */',
      '/* oxlint-disable local/no-comments, api/boundary */',
      '/* oxlint-disable local/no-comments,\napi/boundary */',
      '// oxlint-disable-next-line',
    ]) {
      writeFileSync(path, example.replace('save(', directive + '\nsave('))
      const run = spawnSync('pnpm', ['lint', path], { encoding: 'utf8' })
      assert.equal(run.status, 1)
      assert.match(run.stderr, /Do not disable api\/boundary/)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

await test('lint and check inspect comments between tokens without treating strings as directives', () => {
  const dir = mkdtempSync('apps/api/src/directive-position-')
  const file = join(dir, 'example.ts')
  try {
    const source = `export const settings = {
  /* oxlint-disable local/no-comments, api/boundary */
  /* eslint-disable */
}
export function save(
  // eslint-disable-next-line api/boundary
  // oxlint-disable-next-line
  // oxlint-disable-next-line --why
  /* eslint-disable local/no-comments, api/boundary--why */
) { return settings }`
    writeFileSync(file, source)
    for (const command of ['lint', 'check']) {
      const run = spawnSync('pnpm', [command], { encoding: 'utf8' })
      assert.equal(run.status, 1, command)
      assert.equal(run.stderr.match(/Do not disable api\/boundary/g)?.length, 6, run.stderr)
    }
    writeFileSync(
      file,
      `export const labels = ["/* oxlint-disable */","// eslint-disable-next-line api/boundary"]`,
    )
    const run = spawnSync('pnpm', ['lint', file], { encoding: 'utf8' })
    assert.equal(run.status, 0, run.stdout + run.stderr)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

await test('Nest aliases, request locals and composed validators follow parameter semantics', async (t) => {
  const dir = mkdtempSync('apps/api/src/parameters-')
  try {
    writeFileSync(
      join(dir, 'bindings.ts'),
      `
import {Body as Payload, Post, UsePipes, applyDecorators} from '@nestjs/common'
import {ZodValidationPipe} from '../common/zod-validation.pipe.js'
import {z} from 'zod'
export const pipe = new ZodValidationPipe(z.string())
export const Validated = () => applyDecorators(Post(), UsePipes(pipe))
export const Bare = () => applyDecorators(Post())
export const routes = {
 validated(schema: z.ZodString) { return applyDecorators(Post(), UsePipes(new ZodValidationPipe(schema))) },
 bare() { return applyDecorators(Post()) }
}
export const Using = (p: import('@nestjs/common').PipeTransform) => applyDecorators(Post(), UsePipes(p))
export const [Input] = [Payload] as const
`,
    )
    const cases = [
      [
        'aliases',
        5,
        `
import {Input} from './bindings.js'
let Payload = nest.Body
const [Search,Data] = [nest.Query,nest.Body]
@nest.Controller()
export class Example {
 @nest.Post()
 save(@Payload() a:string, @Search() b:string, @Input() c:string, @Data() d:string, @nest.Req() req:{body:string}) {
 const {...rest} = req
 return [a,b,c,d,rest.body]
 }
}`,
      ],
      [
        'static-bindings',
        7,
        `
const {Headers, Req} = nest
let Label = nest.Headers
const [Field] = [nest.Headers]
const {Request: Incoming, Response: Outgoing} = nest
const [Reply] = [nest.Res]
type Raw = {body:string}
@nest.Controller()
export class Example {
 @nest.Post()
 save(@Headers() h:unknown,@Label() l:unknown,@Field() f:unknown,@Req() a:Raw,@Incoming() b:Raw,@Outgoing() c:{req:Raw},@Reply() d:{req:Raw}){
 return [h,l,f,a.body,b.body,c.req.body,d.req.body]
 }
}`,
      ],
      [
        'unvalidated-composition',
        2,
        `
import {routes,Using} from './bindings.js'
@nest.Controller()
export class Example {
 @Using({transform: (value: unknown) => value})
 save(@nest.Body() input:unknown){return input}
 @routes.bare()
 other(@nest.Body() input:unknown){return input}
}`,
      ],
      [
        'locals',
        3,
        `
const input = nest.createParamDecorator((_:unknown, ctx:nest.ExecutionContext)=>{
 const req=ctx.switchToHttp().getRequest<{body:string}>()
 return req.body
})
const search = nest.createParamDecorator((_:unknown, ctx:nest.ExecutionContext)=>{
 const req=ctx.switchToHttp().getRequest<{query:string}>()
 return req.query
})
const params = nest.createParamDecorator((_:unknown, ctx:nest.ExecutionContext)=>{
 const req=ctx.switchToHttp().getRequest<{params:string}>()
 return req.params
})
@nest.Controller()
export class Example {
 @nest.Post()
 save(@input() a:string,@search() b:string,@params() c:string){return [a,b,c]}
}`,
      ],
      [
        'headers',
        2,
        `
import {Validated,pipe} from './bindings.js'
@nest.Controller()
@nest.UsePipes(pipe)
export class Example {
 @nest.Get()
 @nest.UsePipes(pipe)
 get(@nest.Headers('x-label') label:string){return label}
 @Validated()
 save(@nest.Headers() headers:unknown){return headers}
}`,
      ],
      [
        'bare',
        1,
        `
import {Bare} from './bindings.js'
@nest.Controller()
export class Example {
 @Bare()
 save(@nest.Body() a:string){return a}
}`,
      ],
      [
        'validated',
        0,
        `
import {Input,Validated,pipe,routes,Using} from './bindings.js'
import {z} from 'zod'
@nest.Controller()
export class Example {
 @Validated()
 save(@nest.Body() a:string){return a}
 @nest.Post('other')
 other(@Input(pipe) a:string){return a}
 @routes.validated(z.string())
 object(@nest.Body() a:string){return a}
 @Using(pipe)
 parameter(@nest.Body() a:string){return a}
}`,
      ],
    ] as const
    for (const [name, , code] of cases)
      writeFileSync(join(dir, name + '.ts'), "import * as nest from '@nestjs/common'\n" + code)
    const result = spawnSync('pnpm', ['lint', '--format', 'json', dir], { encoding: 'utf8' })
    const report = JSON.parse(result.stdout) as {
      diagnostics: { filename: string; code: string; message: string }[]
    }
    assert.equal(result.status, 1)
    for (const [name, count] of cases)
      await t.test(name, () => {
        const errors = report.diagnostics.filter((d) => d.filename.endsWith('/' + name + '.ts'))
        assert.equal(
          errors.filter((d) => d.code === 'api(boundary)').length,
          count,
          JSON.stringify(errors),
        )
        if (!count) assert.deepEqual(errors, [])
      })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
