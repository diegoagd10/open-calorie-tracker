import { Heading } from '../../_shared/_components/heading'
import { Today } from '../../_shared/_components/today'
import { findContainers } from '../../_shared/_lib/containers'
import { currentDay } from '../../_shared/_lib/current-day'
import { goalsOn } from '../../_shared/_lib/goals'
import { ownerId } from '../../_shared/_lib/owner-id'
import { FoodPage } from '../_components/food-page'
import { WaterLog } from '../_components/water-log'
import { dayRange } from '../_lib/day-range'
import { formatDate } from '../_lib/format'
import { waterGoal } from '../_lib/water'
import { findWaterEntries } from '../_lib/water-entries'

export const metadata = { title: 'Water · Open Calorie Tracker' }

export default async function WaterPage() {
  const userId = await ownerId()
  const day = await currentDay()
  return (
    <FoodPage back="/">
      <Heading>Water</Heading>
      {day ? (
        <Today date={day.date} timeZone={day.timeZone}>
          {formatDate(day.date)}
        </Today>
      ) : (
        <Today>Loading…</Today>
      )}
      {day && (
        <WaterLog
          entries={await findWaterEntries(userId, dayRange(day))}
          containers={await findContainers(userId)}
          goal={waterGoal(await goalsOn(userId, day.date))}
          day={day}
        />
      )}
    </FoodPage>
  )
}
