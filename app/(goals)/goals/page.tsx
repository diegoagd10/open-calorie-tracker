import { AppBar } from '../../_shared/_components/app-bar'
import { GoalGroup } from '../../_shared/_components/goal-group'
import { Heading } from '../../_shared/_components/heading'
import { NavigationLink } from '../../_shared/_components/navigation-link'
import { Note } from '../../_shared/_components/note'
import { PageFrame } from '../../_shared/_components/page-frame'
import { Today } from '../../_shared/_components/today'
import { currentDay } from '../../_shared/_lib/current-day'
import { goalsOn } from '../../_shared/_lib/goals'
import { ownerId } from '../../_shared/_lib/owner-id'
import { GoalSetting } from '../_components/goal-setting'
import { EVERY_DAY, MACROS, OTHERS } from '../_lib/goal-choices'

export const metadata = { title: 'Goals · Open Calorie Tracker' }

const GROUPS = [
  { title: 'Every day', note: 'What your day shows first.', choices: EVERY_DAY },
  { title: 'Macros', note: 'Aim for at least, or stay under.', choices: MACROS },
  { title: 'Also counted', note: 'Turn off what you don’t follow.', choices: OTHERS },
]

export default async function GoalsPage() {
  const userId = await ownerId()
  const day = await currentDay()
  const goals = day ? await goalsOn(userId, day.date) : []
  return (
    <>
      <AppBar />
      <PageFrame variant="detail">
        <NavigationLink href="/settings" icon="back">
          Back
        </NavigationLink>
        <Heading>Goals</Heading>
        <Note>Each change is saved as you make it, and counts from today.</Note>
        {day ? (
          GROUPS.map(({ title, note, choices }) => (
            <GoalGroup key={title} title={title} note={note}>
              {choices.map((choice) => (
                <GoalSetting
                  key={`${choice.measure} ${day.date}`}
                  choice={choice}
                  saved={goals.find(({ measure }) => measure === choice.measure)}
                  date={day.date}
                />
              ))}
            </GoalGroup>
          ))
        ) : (
          <Today>Loading…</Today>
        )}
      </PageFrame>
    </>
  )
}
