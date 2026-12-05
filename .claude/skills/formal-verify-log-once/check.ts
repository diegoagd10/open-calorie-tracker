#!/usr/bin/env -S node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON
import { verify } from '../../formal-verification/runner.ts'

await verify({
  name: 'Logging once',
  skill: import.meta.dirname,
  model: {
    module: 'LogOnce',
    replayed: 'the Food Log and the API',
    rules: ['OneEntry', 'ListIsTrue', 'ShownStays'],
    brokenDesigns: [
      { design: 'InsertEveryPress', breaks: 'OneEntry' },
      { design: 'AttemptWins', breaks: 'ShownStays' },
      { design: 'LastArrivalWins', breaks: 'ShownStays' },
      { design: 'NoReloadOnCancel', breaks: 'ListIsTrue' },
    ],
    replayBounds: { MaxPresses: 2 },
  },
})
