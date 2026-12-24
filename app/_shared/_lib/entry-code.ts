import { createHash, randomInt } from 'node:crypto'

const CHARACTERS = '23456789ABCDEFGHJKMNPQRSTVWXYZ'

export const createEntryCode = (): string =>
  Array.from({ length: 3 }, () =>
    Array.from({ length: 4 }, () => CHARACTERS[randomInt(CHARACTERS.length)]).join(''),
  ).join('-')

export const hashEntryCode = async (code: string): Promise<string> =>
  createHash('sha256')
    .update(code.toUpperCase().replace(/[^A-Z0-9]/g, ''))
    .digest('base64url')
