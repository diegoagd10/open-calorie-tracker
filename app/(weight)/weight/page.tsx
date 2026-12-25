import { AppBar } from '../../_shared/_components/app-bar'
import { Heading } from '../../_shared/_components/heading'
import { NavigationLink } from '../../_shared/_components/navigation-link'
import { PageFrame } from '../../_shared/_components/page-frame'
import { Today } from '../../_shared/_components/today'
import { currentDay } from '../../_shared/_lib/current-day'
import { ownerId } from '../../_shared/_lib/owner-id'
import { WeightLog } from '../_components/weight-log'
import { findWeight } from '../_lib/weight'

export const metadata = { title: 'Weight · Open Calorie Tracker' }

export default async function WeightPage() {
  const userId = await ownerId()
  const day = await currentDay()
  return (
    <>
      <AppBar />
      <PageFrame variant="detail">
        <NavigationLink href="/settings" icon="back">
          Back
        </NavigationLink>
        <Heading>Weight</Heading>
        <Today date={day?.date} timeZone={day?.timeZone}>
          One weight for each day.
        </Today>
        {day && <WeightLog key={day.date} weight={await findWeight(userId)} today={day.date} />}
      </PageFrame>
    </>
  )
}
