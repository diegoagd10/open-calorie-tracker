import { AppBar } from '../../_shared/_components/app-bar'
import { Heading } from '../../_shared/_components/heading'
import { NavigationLink } from '../../_shared/_components/navigation-link'
import { Note } from '../../_shared/_components/note'
import { PageFrame } from '../../_shared/_components/page-frame'
import { findContainers } from '../../_shared/_lib/containers'
import { ownerId } from '../../_shared/_lib/owner-id'
import { MyContainers } from '../_components/my-containers'

export const metadata = { title: 'My containers · Open Calorie Tracker' }

export default async function ContainersPage() {
  return (
    <>
      <AppBar />
      <PageFrame variant="detail">
        <NavigationLink href="/water" icon="back">
          Back
        </NavigationLink>
        <Heading>My containers</Heading>
        <Note>What you drink from, the first one is on your day page.</Note>
        <MyContainers containers={await findContainers(await ownerId())} />
      </PageFrame>
    </>
  )
}
