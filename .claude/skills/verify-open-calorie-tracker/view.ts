import assert from 'node:assert/strict'

export function view(aria: string[]) {
  const within = (parent: string, ...expected: string[]) => {
    const nodes = aria.filter((line) => line.trim() === '- ' + parent + ':')
    assert.equal(nodes.length, 1, parent)
    const node = nodes[0]
    assert.ok(node)
    const children: string[] = []
    for (const line of aria.slice(aria.indexOf(node) + 1)) {
      if (line.indexOf('-') <= node.indexOf('-')) break
      children.push(line.trim())
    }
    for (const child of expected) {
      assert.ok(children.includes('- ' + child), parent + ' needs ' + child)
      const control = /^(button|textbox) "[^"]+"/.exec(child)?.[0]
      if (control)
        assert.equal(
          children.filter((line) => line.startsWith('- ' + control)).length,
          1,
          'ambiguous ' + control,
        )
    }
  }
  const exact = (text: string) =>
    assert.ok(
      aria.some((line) => line.trim() === '- ' + text),
      text,
    )
  const tile = (name: string, value: string) =>
    within('group "' + name + '"', 'paragraph: ' + value)
  return {
    within,
    exact,
    tile,
    water: (amount: number, goal = 64) => tile('Water', amount + ' fl oz / ' + goal + ' fl oz'),
    invalidWater: () =>
      within(
        'dialog "Add water"',
        'textbox "Amount (fl oz)" [invalid]: "129"',
        'paragraph: Enter 0.1 to 128 fl oz with up to one decimal place.',
        'button "Add" [disabled]',
      ),
    invalidGoal: () =>
      within(
        'form "Daily goals"',
        'textbox "Calories" [invalid]: "1850.5"',
        'paragraph: Enter a whole number from 1 to 99999',
        'button "Save" [disabled]',
      ),
    day(date: string, week: 'Last' | 'This' | 'Next') {
      exact('contentinfo: Food Log date ' + date + ' · Time zone America/New_York')
      const selected = Temporal.PlainDate.from(date)
      const monday = selected.subtract({ days: selected.dayOfWeek - 1 })
      const short = (day: Temporal.PlainDate) =>
        day.toLocaleString('en-US', { month: 'short', day: 'numeric' })
      exact(
        'paragraph: ' +
          short(monday) +
          ' – ' +
          short(monday.add({ days: 6 })) +
          ' · ' +
          week +
          ' week',
      )
    },
    passwordChanged: () => exact('status: Password changed.'),
    weightSaved: () => within('form "Weight goal"', 'paragraph: Weight goal saved.'),
    weight(current: number, lost: number, remaining: number, progress: number) {
      tile('Current', current + ' lb')
      tile('Lost', lost + ' lb')
      tile('To go', remaining + ' lb')
      tile('Progress', progress + '%')
    },
  }
}
