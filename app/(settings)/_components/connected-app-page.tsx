import { redirect } from 'next/navigation'
import { AppBar } from '../../_shared/_components/app-bar'
import { Heading } from '../../_shared/_components/heading'
import { NavigationLink } from '../../_shared/_components/navigation-link'
import { Note } from '../../_shared/_components/note'
import { PageFrame } from '../../_shared/_components/page-frame'
import { mcpUrl } from '../../_shared/_lib/outside-apps'
import { ownerId } from '../../_shared/_lib/owner-id'
import { findConnectedApps } from '../_lib/connected-apps'
import { settingsApp } from '../_lib/settings-apps'
import { ConnectedApps } from './connected-apps'

type ConnectedAppPageProps = { path: string }

export async function ConnectedAppPage({ path }: ConnectedAppPageProps) {
  const userId = await ownerId()
  const url = mcpUrl()
  const app = settingsApp(path, await findConnectedApps(userId))
  if (url === undefined || app === undefined) redirect('/settings')
  return (
    <>
      <AppBar />
      <PageFrame variant="detail">
        <NavigationLink href="/settings" icon="back">
          Back
        </NavigationLink>
        <Heading>{app.title}</Heading>
        <Note>{`You say yes in the chat with ${app.title}, never here. Here you choose what it can reach.`}</Note>
        <ConnectedApps userId={userId} url={url} title={app.title} clientName={app.clientName} />
      </PageFrame>
    </>
  )
}
