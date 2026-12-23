import type { ExhaustiveDataCollection } from '@sentry/nextjs'

export const REPORTED_DATA = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { allow: ['content-type', 'user-agent'] }, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 5,
} satisfies ExhaustiveDataCollection
