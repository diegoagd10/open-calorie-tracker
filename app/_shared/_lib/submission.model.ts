export type Submission = {
  pending: boolean
  failed: boolean
  submit: (request: (requestId: string) => Promise<void>) => Promise<void>
  dismiss: () => void
}
