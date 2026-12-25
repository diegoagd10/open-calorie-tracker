import { AppBar } from '../_shared/_components/app-bar'
import { DayTabs } from '../_shared/_components/day-tabs'
import { Heading } from '../_shared/_components/heading'
import { MonthCalendar } from '../_shared/_components/month-calendar'
import { NavigationLink } from '../_shared/_components/navigation-link'
import { PageFrame } from '../_shared/_components/page-frame'
import { ComposerSpace } from '../_shared/_components/stack'
import { FollowToday, Today } from '../_shared/_components/today'
import { findContainers } from '../_shared/_lib/containers'
import { currentDay } from '../_shared/_lib/current-day'
import { goalsOn } from '../_shared/_lib/goals'
import { ownerId } from '../_shared/_lib/owner-id'
import { DayLog } from './_components/day-log'
import { dayRange } from './_lib/day-range'
import { dayTabs } from './_lib/day-tabs'
import { findFoodsEatenBefore, findMeals } from './_lib/meals'
import { findMonth } from './_lib/month'
import { findRecipes } from './_lib/recipes'
import { shownDay } from './_lib/shown-day'
import { findWaterEntries } from './_lib/water-entries'

export default async function DailyLogPage({ searchParams }: PageProps<'/'>) {
  const userId = await ownerId()
  const { day: asked, month } = await searchParams
  const today = await currentDay()
  const day = today && shownDay(String(asked), today)
  return (
    <>
      <AppBar>
        <NavigationLink href="/settings" icon="settings">
          Settings
        </NavigationLink>
      </AppBar>
      <PageFrame variant="detail">
        <Heading variant="hidden">Daily Log</Heading>
        {today && day ? (
          <>
            <FollowToday date={today.date} timeZone={today.timeZone} />
            <DayTabs tabs={dayTabs(day.date, today.date, month !== undefined)} />
            {month !== undefined && (
              <MonthCalendar
                label="Choose a day"
                month={await findMonth(userId, String(month), day.date, today)}
              />
            )}
            <ComposerSpace>
              <DayLog
                key={day.date === today.date ? 'today' : day.date}
                meals={await findMeals(userId, dayRange(day))}
                eatenBefore={await findFoodsEatenBefore(userId)}
                water={await findWaterEntries(userId, dayRange(day))}
                containers={await findContainers(userId)}
                goals={await goalsOn(userId, day.date)}
                recipes={await findRecipes(userId)}
                day={day}
                today={today.date}
              />
            </ComposerSpace>
          </>
        ) : (
          <Today>Loading…</Today>
        )}
      </PageFrame>
    </>
  )
}
