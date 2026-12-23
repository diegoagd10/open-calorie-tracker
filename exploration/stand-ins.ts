import type { user } from '../app/_shared/_lib/schema'

export const owner: typeof user.$inferInsert = {
  id: 'owner',
  name: '',
  email: '',
  createdAt: new Date(0),
  updatedAt: new Date(0),
}

let received = new Headers()

export const receive = (sent: Headers): void => {
  received = sent
}

export const headers = async (): Promise<Headers> => received

export const currentSession = async (): Promise<{ user: { id: string } }> => ({
  user: { id: owner.id },
})

export const captureException = (error: unknown): never => {
  throw error
}

export const refresh = (): void => undefined
export const revalidatePath = (): void => undefined
export const redirect = (path: string): never => {
  throw new Error(`The app sent the owner to ${path}`)
}
