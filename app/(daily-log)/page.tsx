import { AppBar } from '../_shared/_components/app-bar'
import { Heading } from '../_shared/_components/heading'
import { NavigationLink } from '../_shared/_components/navigation-link'
import { PageFrame } from '../_shared/_components/page-frame'
import { DailyLog } from './_components/daily-log'

export default function DailyLogPage() {
  return (
    <>
      <AppBar>
        <NavigationLink href="/settings" icon="settings">
          Settings
        </NavigationLink>
      </AppBar>
      <PageFrame variant="detail">
        <Heading>Daily Log</Heading>
        <DailyLog />
      </PageFrame>
    </>
  )
}
