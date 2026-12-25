import { Heading } from '../../_shared/_components/heading'
import { Note } from '../../_shared/_components/note'
import { FollowToday, Today } from '../../_shared/_components/today'
import { findContainers } from '../../_shared/_lib/containers'
import { currentDay } from '../../_shared/_lib/current-day'
import { goalsOn } from '../../_shared/_lib/goals'
import { ownerId } from '../../_shared/_lib/owner-id'
import { FoodPage } from '../_components/food-page'
import { WaterLog } from '../_components/water-log'
import { dayRange } from '../_lib/day-range'
import { formatDate } from '../_lib/format'
import { pathOnDay, shownDay } from '../_lib/shown-day'
import { waterGoal } from '../_lib/water'
import { findWaterEntries } from '../_lib/water-entries'

export const metadata = { title: 'Water · Open Calorie Tracker' }

export default async function WaterPage({ searchParams }: PageProps<'/water'>) {
  const userId = await ownerId()
  const today = await currentDay()
  const day = today && shownDay(String((await searchParams).day), today)
  return (
    <FoodPage back={day ? pathOnDay('/', day.date, today.date) : '/'}>
      <Heading>Water</Heading>
      {day ? (
        <>
          <FollowToday date={today.date} timeZone={today.timeZone} />
          <Note date={day.date}>{formatDate(day.date)}</Note>
        </>
      ) : (
        <Today>Loading…</Today>
      )}
      {day && (
        <WaterLog
          key={day.date === today.date ? 'today' : day.date}
          entries={await findWaterEntries(userId, dayRange(day))}
          containers={await findContainers(userId)}
          goal={waterGoal(await goalsOn(userId, day.date))}
          day={day}
        />
      )}
    </FoodPage>
  )
}
