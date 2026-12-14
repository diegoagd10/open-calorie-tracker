import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

function trial(values) {
  const [a, b, c, d, e, f] = values
  return {
    node: process.version,
    unit: 'ms',
    select: 'K',
    status: 'measured',
    errors: [],
    warmups: 5,
    samples: 50,
    concurrency: 1,
    burst: 5,
    repeats: 3,
    runs: [a, b, c, d, e, f].map((ms, index) => {
      const op = { samples: Array(50).fill(ms), burst: [20, 21, 22, 23, 24], p50: ms, p95: ms }
      return {
        round: Math.floor(index / 2) + 1,
        sha: 'ABBAAB'[index].repeat(40),
        routes: { 'K.exchange.200': op, 'K.water.200': op },
      }
    }),
  }
}
function compare(fixture) {
  const path = join(import.meta.dirname, randomUUID() + '.json')
  writeFileSync(path, JSON.stringify(fixture), { flag: 'wx' })
  try {
    return spawnSync(process.execPath, [join(import.meta.dirname, 'compare.mjs'), path], {
      encoding: 'utf8',
    })
  } finally {
    unlinkSync(path)
  }
}
test('p95 at the 10 ms allowance passes even when one repeat exceeds it', () => {
  const result = compare(trial([3, 13, 50, 4, 3, 13]))
  assert.equal(result.status, 0)
  const summary = JSON.parse(result.stdout)
  assert.equal(summary.passed, true)
  assert.equal(summary.routes['K.water.200'].limit, 13)
  assert.equal(summary.routes['K.water.200'].head.medianP95, 13)
})
test('the 20% allowance applies when it is larger than 10 ms', () => {
  const result = compare(trial([100, 120, 125, 100, 100, 123]))
  assert.equal(result.status, 1)
  const summary = JSON.parse(result.stdout)
  assert.equal(summary.passed, false)
  assert.equal(summary.routes['K.water.200'].limit, 120)
})
test('a missing sample, an inaccurate percentile or a failed request invalidates the report', () => {
  for (const invalidate of [
    (d) => d.runs[1].routes['K.water.200'].samples.pop(),
    (d) => (d.runs[1].routes['K.water.200'].p95 = 1),
    (d) => d.errors.push('unexpected error'),
  ]) {
    const data = trial([3, 13, 50, 4, 3, 13])
    invalidate(data)
    const result = compare(data)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
  }
})
