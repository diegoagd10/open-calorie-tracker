import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import type { ModelRun, Rule, TlcOutput, World } from '../save-once.model.ts'

const MODEL = '.agents/skills/formal-verify-save-once/SaveOnce.tla'
const TLC_URL = 'https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar'
const TLC_SHA256 = '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88'
const jar = join(homedir(), '.cache/open-calorie-tracker/tla2tools-1.7.4.jar')

export const installTlc = async (): Promise<void> => {
  if (spawnSync('java', ['-version']).status !== 0) throw new Error('Install Java 11 or later')
  if (!existsSync(jar)) {
    const response = await fetch(TLC_URL)
    if (!response.ok) throw new Error(`${TLC_URL} answered ${response.status}`)
    mkdirSync(dirname(jar), { recursive: true })
    const partial = `${jar}.${process.pid}`
    writeFileSync(partial, Buffer.from(await response.arrayBuffer()))
    renameSync(partial, jar)
  }
  const sha256 = createHash('sha256').update(readFileSync(jar)).digest('hex')
  if (sha256 !== TLC_SHA256) throw new Error(`${jar} has the wrong checksum. Delete it.`)
}

export const checkModel = async (
  folder: string,
  { design, requests, restarts }: World,
  rules: Rule[],
  graph?: string,
): Promise<ModelRun> => {
  const work = mkdtempSync(join(folder, 'model-'))
  const model = join(work, 'SaveOnce.tla')
  const config = join(work, 'SaveOnce.cfg')
  copyFileSync(MODEL, model)
  writeFileSync(
    config,
    [
      'SPECIFICATION Spec',
      'CONSTANTS',
      `  Design = "${design}"`,
      `  MaxRequests = ${requests}`,
      `  MaxRestarts = ${restarts}`,
      ...rules.map((rule) => `INVARIANT ${rule}`),
    ].join('\n'),
  )
  const args = [
    '-Xmx512m',
    '-XX:+UseParallelGC',
    `-Djava.io.tmpdir=${work}`,
    '-cp',
    jar,
    'tlc2.TLC',
    '-workers',
    '1',
    '-deadlock',
  ]
  const dump = graph ? ['-dump', 'dot,actionlabels', graph] : []
  const { stdout, stderr } = await promisify(execFile)(
    'java',
    [...args, '-metadir', join(work, 'states'), '-config', config, ...dump, model],
    { maxBuffer: 1 << 28 },
  ).catch((error: TlcOutput) => error)
  const broken = /Invariant (\w+) is violated/.exec(stdout)?.[1]
  if (!broken && !stdout.includes('No error has been found'))
    throw new Error(`TLC did not finish:\n${stdout}${stderr}`)
  return {
    broken,
    steps: [...stdout.matchAll(/^State \d+: <(\w+)/gm)].map(([, action = '']) => action).slice(1),
    states: /(\d+) distinct states found/.exec(stdout)?.[1] ?? '?',
  }
}
