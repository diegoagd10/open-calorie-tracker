import type { OutsideAccess } from '../../_shared/_lib/outside-access.model'

export type PreviewOwner = Pick<OutsideAccess, 'userId' | 'clientId'>

export type PreviewFacts = {
  id: string
  expiresAt: string
  mealIds: string[]
  before: string
  after: string
}

export type Preview = PreviewFacts & { signature: string }
