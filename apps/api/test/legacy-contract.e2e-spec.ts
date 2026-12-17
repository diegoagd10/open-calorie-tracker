import { readFile, writeFile } from 'node:fs/promises'
import { expect, it } from 'vite-plus/test'
import { observeLegacyContract } from './legacy-contract.js'

const LAST_MEALS_SERVER_RELEASE = '1f40b52'
const golden = new URL('./legacy-contract.json', import.meta.url)
const recordingFrom = process.env['OCT_RECORD_LEGACY_CONTRACT_FROM_RELEASE']

it('meals:* OAuth clients observe the contract of the last release with the meals server', async () => {
  const observed = await observeLegacyContract()
  if (recordingFrom) {
    const recording = { recordedFrom: recordingFrom, ...observed }
    await writeFile(golden, JSON.stringify(recording, null, 2) + '\n')
    return
  }
  const { recordedFrom, ...contract } = JSON.parse(await readFile(golden, 'utf8')) as {
    recordedFrom: string
  }
  expect(recordedFrom).toBe(LAST_MEALS_SERVER_RELEASE)
  expect(observed).toEqual(contract)
}, 30_000)
