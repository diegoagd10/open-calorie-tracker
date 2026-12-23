import { once } from 'node:events'
import { createServer } from 'node:http'
import { buffer } from 'node:stream/consumers'
import { gunzipSync } from 'node:zlib'
import type { Temps } from './temps.model'

const TEMPS_PORT = 3201
const PROJECT_PATH = '/api/1/envelope/'

export const startTemps = async (): Promise<Temps> => {
  const envelopes: string[] = []
  const server = createServer(async (request, response) => {
    const body = await buffer(request)
    const envelope = request.headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body
    if (request.method === 'POST' && request.url?.startsWith(PROJECT_PATH)) {
      envelopes.push(envelope.toString('utf8'))
    }
    response.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Content-Type': 'application/json',
    })
    response.end('{}')
  })
  server.listen(TEMPS_PORT, '127.0.0.1')
  await once(server, 'listening')

  return {
    received: () => envelopes.join('\n'),
    [Symbol.asyncDispose]: async () => {
      server.closeAllConnections()
      server.close()
      await once(server, 'close')
    },
  }
}
