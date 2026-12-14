import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'

const paths = process.argv.slice(2)
assert(
  paths.length === 1 || paths.length === 2,
  'Usage: node compare.mjs paired.json OR node compare.mjs before.json after.json',
)
const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1]
const routes = {
  L: ['L.login.200', 'L.login.401'],
  K: ['K.exchange.200', 'K.water.200'],
  M: ['M.initialize.200', 'M.list.200', 'M.read.200'],
  S: ['S.diary.200', 'S.expired.307.200'],
}
const reports = paths.map((path) => JSON.parse(readFileSync(path, 'utf8')))
const [first, last = first] = reports
assert.equal(first.node, last.node)
assert.equal(first.unit, 'ms')
assert.equal(last.unit, 'ms')
assert.equal(first.endpoint, last.endpoint)
const names = [...new Set([...last.select].flatMap((x) => routes[x]))]
for (const d of reports) {
  assert.equal(d.status, 'measured')
  assert.equal(d.errors.length, 0)
  assert.equal(d.warmups, 5)
  assert.equal(d.samples, 50)
  assert.equal(d.concurrency, 1)
  assert.equal(d.burst, 5)
  assert.equal(d.repeats, 3)
  assert.equal(d.runs.length, paths.length === 1 ? 6 : 3)
  for (const r of d.runs) {
    for (const name of names) {
      const op = r.routes[name]
      assert(op, 'Missing ' + name)
      assert.equal(op.samples.length, d.samples)
      assert.equal(op.burst.length, d.burst)
      assert([...op.samples, ...op.burst].every((value) => Number.isFinite(value) && value > 0))
      assert.equal(quantile(op.samples, 0.95), op.p95)
      assert.equal(quantile(op.samples, 0.5), op.p50)
    }
  }
}
const before = first.runs[0].sha
const after = paths.length === 1 ? first.runs[1].sha : last.runs[0].sha
assert.notEqual(before, after)
if (paths.length === 1)
  assert.deepEqual(
    first.runs.map((r) => r.sha),
    [before, after, after, before, before, after],
  )
function result(data, sha, name) {
  const runs = data.runs.filter((r) => r.sha === sha)
  assert.deepEqual(
    runs.map((r) => r.round),
    [1, 2, 3],
  )
  const ops = runs.map((r) => r.routes[name])
  const values = ops.map((o) => o.p95)
  return {
    medianP50: quantile(
      ops.map((o) => o.p50),
      0.5,
    ),
    medianP95: quantile(values, 0.5),
    rangeP95: [Math.min(...values), Math.max(...values)],
    maxBurst: Math.max(...ops.flatMap((o) => o.burst)),
  }
}
const comparison = {
  before,
  after,
  interleaved: paths.length === 1,
  unit: 'ms',
  errors: 0,
  method:
    '3 rounds, 5 warmups, 50 sequential requests per route and a separate burst of 5. Compare the median of three p95s. This is a budget check only.',
  limit: 'before plus the greater of 10ms and 20% of before for existing routes',
  routes: {},
  passed: true,
}
for (const name of names) {
  const base = result(first, before, name)
  const head = result(last, after, name)
  const limit = base.medianP95 + Math.max(10, base.medianP95 * 0.2)
  const passed = head.medianP95 <= limit
  comparison.routes[name] = { base, head, limit, passed }
  comparison.passed &&= passed
}
console.log(JSON.stringify(comparison, null, 2))
if (!comparison.passed) process.exitCode = 1
