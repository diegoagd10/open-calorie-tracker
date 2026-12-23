export type Submission = {
  pending: boolean
  error: string | undefined
  submit: (request: (requestId: string) => Promise<void>) => Promise<void>
  dismiss: () => void
}
