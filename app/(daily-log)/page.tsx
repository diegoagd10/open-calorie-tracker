import { AppBar } from '../_shared/_components/app-bar'
import { Heading } from '../_shared/_components/heading'
import { NavigationLink } from '../_shared/_components/navigation-link'
import { PageFrame } from '../_shared/_components/page-frame'
import { Note } from '../_shared/_components/note'
import { currentDay } from '../_shared/_lib/current-day'
import { ownerId } from '../_shared/_lib/owner-id'
import { WaterLog } from './_components/water-log'
import { dayRange } from './_lib/day-range'
import { formatDate } from './_lib/format'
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
          <>
            <Note date={day.date}>{formatDate(day.date)}</Note>
            <WaterLog
              entries={await findWaterEntries(userId, dayRange(day))}
              timeZone={day.timeZone}
            />
          </>
        ) : (
          <Note>Loading…</Note>
        )}
      </PageFrame>
    </>
  )
}
