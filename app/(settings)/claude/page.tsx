import { redirect } from 'next/navigation'
import { AppBar } from '../../_shared/_components/app-bar'
import { Heading } from '../../_shared/_components/heading'
import { NavigationLink } from '../../_shared/_components/navigation-link'
import { Note } from '../../_shared/_components/note'
import { PageFrame } from '../../_shared/_components/page-frame'
import { mcpUrl } from '../../_shared/_lib/outside-apps'
import { ownerId } from '../../_shared/_lib/owner-id'
import { ConnectedApps } from '../_components/connected-apps'

export const metadata = { title: 'Claude · Open Calorie Tracker' }

export default async function ClaudePage() {
  const userId = await ownerId()
  const url = mcpUrl()
  if (url === undefined) redirect('/settings')
  return (
    <>
      <AppBar />
      <PageFrame variant="detail">
        <NavigationLink href="/settings" icon="back">
          Back
        </NavigationLink>
        <Heading>Claude</Heading>
        <Note>
          You say yes in the chat with Claude, never here. Here you choose what it can reach.
        </Note>
        <ConnectedApps userId={userId} url={url} />
      </PageFrame>
    </>
  )
}
