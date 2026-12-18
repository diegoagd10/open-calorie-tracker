import assert from 'node:assert/strict'
import { test } from 'node:test'
import { view } from './view.ts'
import childProcess from 'node:child_process'
import { run } from './features.ts'

await test('startup failures preserve control diagnostics and actionable recovery', (t) => {
  for (const next of [
    'Run pnpm --filter web exec playwright install chromium',
    'Read /tmp/build.log',
    'export OCT_URL=http://localhost:3100',
  ]) {
    const mock = t.mock.method(childProcess, 'spawnSync', () => ({
      status: 1,
      stdout: JSON.stringify({ error: 'startup failed', next }),
    }))
    assert.throws(
      () => run('up'),
      (error: Error) => error.message.includes('startup failed') && error.message.includes(next),
    )
    mock.mock.restore()
  }
})

await test('rejects each wrong value, absent message and enabled invalid submit independently', () => {
  const check = (aria: string[]) => {
    const page = view(aria)
    page.invalidWater()
    page.water(16)
    page.day('2026-03-09', 'Last')
    page.invalidGoal()
    page.passwordChanged()
    page.weightSaved()
    page.weight(176.4, 3.6, 11.4, 24)
  }
  const valid = `- dialog "Add water":
  - textbox "Amount (fl oz)" [invalid]: "129"
  - paragraph: Enter 0.1 to 128 fl oz with up to one decimal place.
  - button "Add" [disabled]
- group "Water":
  - paragraph: 16 fl oz / 64 fl oz
- contentinfo: Food Log date 2026-03-09 · Time zone America/New_York
- paragraph: Mar 9 – Mar 15 · Last week
- form "Daily goals":
  - textbox "Calories" [invalid]: "1850.5"
  - paragraph: Enter a whole number from 1 to 99999
  - button "Save" [disabled]
- status: Password changed.
- form "Weight goal":
  - button "Save" [disabled]
  - paragraph: Weight goal saved.
- group "Current":
  - paragraph: 176.4 lb
- group "Lost":
  - paragraph: 3.6 lb
- group "To go":
  - paragraph: 11.4 lb
- group "Progress":
  - paragraph: 24%`
  assert.throws(
    () =>
      check(valid.replace('  - button "Add"', '  - button "Add"\n  - button "Add"').split('\n')),
    /ambiguous/,
  )
  assert.throws(() => check(valid.replace('Mar 9 – Mar 15', 'Jan 1 – Jan 2').split('\n')), /Mar 9/)
  assert.throws(
    () => view(['- paragraph: cup × 20']).exact('paragraph: cup × 2'),
    assert.AssertionError,
  )
  check(valid.split('\n'))
  for (const token of [
    'Enter 0.1',
    '"Add" [disabled]',
    '16 fl oz',
    '2026-03-09',
    'Last week',
    '"Save" [disabled]',
    'Password changed',
    'Weight goal saved',
    '11.4 lb',
    '24%',
  ]) {
    assert.throws(
      () => check(valid.replace(token, 'wrong ' + token).split('\n')),
      assert.AssertionError,
      token,
    )
  }
})

await test('the final food row owns the displayed quantity and no stale entry remains', () => {
  const log = [
    '- list "Entries":',
    '  - listitem:',
    '    - button "Greek yogurt, 66.66 kcal, 9:50 PM":',
    '      - paragraph: Greek yogurt',
    '      - paragraph: cup × 2',
  ]
  const verify = (lines: string[]) => view(lines).onlyFood('Greek yogurt', 66.66, 'cup', 2)
  verify(log)
  const wrong = log.map((line) => line.replace('cup × 2', 'cup × 20'))
  assert.throws(() => verify(wrong), /cup × 2/)
  assert.throws(
    () =>
      verify([
        ...wrong,
        '  - listitem:',
        '    - button "Banana, 105 kcal":',
        '      - paragraph: cup × 2',
      ]),
    /expected one entry/,
  )
})

await test('the surviving water entry must agree with its rendered text and accessible name', () => {
  const aria = ['- list "Entries":', '  - listitem:', '    - button "Water, 16 fl oz, 9:50 PM":']
  const row = '9:50 PM\nWater\n16 fl oz'
  const check = (rows: string[], lines = aria) => view(lines).waterEntries([16], rows)
  check([row])
  assert.throws(() => check([row.replace('16', '32')]), /visible water/)
  assert.throws(() => check([row, row]), /one water entry/)
  assert.throws(
    () =>
      check(
        [row],
        aria.map((line) => line.replace('16', '32')),
      ),
    /water label/,
  )
})

await test('the two water rows must agree with the newest-first order in both representations', () => {
  const amounts = [12, 8]
  const rows = amounts.map((amount) => '9:50 PM Water ' + amount + ' fl oz')
  const check = (labels: number[], text: string[]) =>
    view([
      '- list "Entries":',
      ...labels.flatMap((amount) => [
        '  - listitem:',
        '    - button "Water, ' + amount + ' fl oz, 9:50 PM":',
      ]),
    ]).waterEntries(amounts, text)
  check(amounts, rows)
  assert.throws(() => check(amounts, rows.toReversed()), /visible water amount/)
  assert.throws(() => check([8, 12], rows), /water label/)
  assert.throws(() => check([8, 12], rows.toReversed()), /visible water amount/)
  assert.throws(() => check([12], rows), /water entries/)
  assert.throws(() => check(amounts, [...rows, ...rows]), /water entries/)
})
