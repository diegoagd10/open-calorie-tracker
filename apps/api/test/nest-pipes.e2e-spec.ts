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

@Controller('labels')
class Labels {
  @Get()
  @UsePipes(new ZodValidationPipe(label))
  read(@Headers('x-label') value: string) {
    return { label: value }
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
  await http.post('/labels').send({ label: ' sample ' }).expect(201, { label: 'SAMPLE' })
  await http.post('/labels').send({ label: 3 }).expect(400)
})
