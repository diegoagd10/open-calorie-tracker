import { AppBar } from '../_shared/_components/app-bar'
import { Heading } from '../_shared/_components/heading'
import { NavigationLink } from '../_shared/_components/navigation-link'
import { PageFrame } from '../_shared/_components/page-frame'
import { ComposerSpace } from '../_shared/_components/stack'
import { Today } from '../_shared/_components/today'
import { findContainers } from '../_shared/_lib/containers'
import { currentDay } from '../_shared/_lib/current-day'
import { goalsOn } from '../_shared/_lib/goals'
import { ownerId } from '../_shared/_lib/owner-id'
import { DayLog } from './_components/day-log'
import { dayRange } from './_lib/day-range'
import { formatDate } from './_lib/format'
import { findFoodsEatenBefore, findMeals } from './_lib/meals'
import { findRecipes } from './_lib/recipes'
import { findWaterEntries } from './_lib/water-entries'

export default async function DailyLogPage() {
  const userId = await ownerId()
  const day = await currentDay()
  return (
    <>
      <AppBar>
        <NavigationLink href="/settings" icon="settings">
          Settings
        </NavigationLink>
      </AppBar>
      <PageFrame variant="detail">
        <Heading>Daily Log</Heading>
        {day ? (
          <Today date={day.date} timeZone={day.timeZone}>
            {formatDate(day.date)}
          </Today>
        ) : (
          <Today>Loading…</Today>
        )}
        {day && (
          <ComposerSpace>
            <DayLog
              meals={await findMeals(userId, dayRange(day))}
              eatenBefore={await findFoodsEatenBefore(userId)}
              water={await findWaterEntries(userId, dayRange(day))}
              containers={await findContainers(userId)}
              goals={await goalsOn(userId, day.date)}
              recipes={await findRecipes(userId)}
              day={day}
            />
          </ComposerSpace>
        )}
      </PageFrame>
    </>
  )
}
