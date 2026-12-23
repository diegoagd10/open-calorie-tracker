export type Submission = {
  pending: boolean
  failed: boolean
  submit: (request: () => Promise<void>) => Promise<void>
}
