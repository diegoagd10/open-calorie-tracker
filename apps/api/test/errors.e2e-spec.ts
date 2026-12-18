import { Logger } from '@nestjs/common'
import request from 'supertest'
import { expect, it, vi } from 'vite-plus/test'
import { UsersService } from '../src/users/users.service.js'
import { createTestApp } from './app.js'

it('logs an unexpected service failure once and keeps its details out of HTTP responses', async () => {
  const app = await createTestApp()
  const error = new Error('database unavailable')
  const logger = vi.spyOn(Logger.prototype, 'error')
  try {
    vi.spyOn(app.get(UsersService), 'hasAny').mockRejectedValueOnce(error)
    const response = await request(app.getHttpServer()).get('/v1/setup').expect(500)
    expect(response.body).toEqual({ statusCode: 500, message: 'Internal server error' })
    expect(logger).toHaveBeenCalledTimes(1)
    expect(logger.mock.calls[0]?.[0]).toBe(error)
  } finally {
    vi.restoreAllMocks()
    await app.close()
  }
})
