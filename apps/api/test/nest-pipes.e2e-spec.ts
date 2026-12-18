import { Body, Controller, Get, Headers, Post, UsePipes, applyDecorators } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import request from 'supertest'
import { it, onTestFinished } from 'vite-plus/test'
import { z } from 'zod'
import { ZodValidationPipe } from '../src/common/zod-validation.pipe.js'

const label = z.string().trim().toUpperCase()
const LabelRoute = () =>
  applyDecorators(Post(), UsePipes(new ZodValidationPipe(z.object({ label }))))

const routes = {
  validated(schema: z.ZodType) {
    return applyDecorators(Post('method'), UsePipes(new ZodValidationPipe(schema)))
  },
}
const pipe = new ZodValidationPipe(z.object({ label }))
const Using = (validation: typeof pipe) => applyDecorators(Post('parameter'), UsePipes(validation))

@Controller('labels')
class Labels {
  @Get()
  @UsePipes(new ZodValidationPipe(label))
  read(@Headers('x-label') value: string) {
    return { label: value }
  }

  @routes.validated(z.object({ label }))
  method(@Body() input: { label: string }) {
    return input
  }

  @Using(pipe)
  parameter(@Body() input: { label: string }) {
    return input
  }

  @LabelRoute()
  create(@Body() input: { label: string }) {
    return input
  }
}

it('Nest skips Headers but applies a composed route pipe to Body', async () => {
  const module = await Test.createTestingModule({ controllers: [Labels] }).compile()
  const app = module.createNestApplication<NestExpressApplication>()
  onTestFinished(() => app.close())
  await app.init()
  const http = request(app.getHttpServer())
  await http.get('/labels').set('X-Label', 'sample').expect(200, { label: 'sample' })
  for (const path of ['/labels', '/labels/method', '/labels/parameter']) {
    await http.post(path).send({ label: ' sample ' }).expect(201, { label: 'SAMPLE' })
    await http.post(path).send({ label: 3 }).expect(400)
  }
})
