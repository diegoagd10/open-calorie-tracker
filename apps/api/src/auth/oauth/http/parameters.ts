import {
  BadRequestException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common'
import type { Request } from 'express'

const MAX_BYTES = 16 * 1024
const invalid = (): never => {
  throw new BadRequestException()
}

export const parameters = (raw: string) => {
  const params = new URLSearchParams()
  if (raw.length === 0) return params
  if (Buffer.byteLength(raw) > MAX_BYTES) throw new PayloadTooLargeException()
  const decode = (text: string) => {
    try {
      return decodeURIComponent(text.replaceAll('+', ' '))
    } catch {
      return invalid()
    }
  }
  for (const pair of raw.split('&')) {
    const index = pair.indexOf('=')
    if (index <= 0) return invalid()
    const name = decode(pair.slice(0, index))
    if (params.has(name)) return invalid()
    params.set(name, decode(pair.slice(index + 1)))
  }
  return params
}

export const form = async (req: Request) => {
  const type = req.headers['content-type'] ?? ''
  if (
    !/^application\/x-www-form-urlencoded(?:\s*;\s*charset=utf-8)?$/i.test(type) ||
    req.headers['content-encoding']
  )
    throw new UnsupportedMediaTypeException()
  if (Number(req.headers['content-length']) > MAX_BYTES) throw new PayloadTooLargeException()
  const parts: Buffer[] = []
  let size = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    if (!Buffer.isBuffer(chunk)) return invalid()
    size += chunk.length
    if (size > MAX_BYTES) throw new PayloadTooLargeException()
    parts.push(chunk)
  }
  const text = new TextDecoder('utf-8', { fatal: true })
  try {
    return parameters(text.decode(Buffer.concat(parts)))
  } catch {
    return invalid()
  }
}
