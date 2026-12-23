import { Note } from '../../_shared/_components/note'
import { Section } from '../../_shared/_components/section'
import { ownerId } from '../../_shared/_lib/owner-id'
import { mcpUrl } from '../../_shared/_lib/outside-apps'
import { describeAccess } from '../../_shared/_lib/outside-scopes'
import { findConnectedApps } from '../_lib/connected-apps'
import { ConnectedAppSection } from './connected-app-section'

export async function ConnectedApps() {
  const userId = await ownerId()
  const url = mcpUrl()
  if (url === undefined) return null
  const apps = await findConnectedApps(userId)

  return (
    <>
      <Section
        title="Connected apps"
        description="Add this address as a connector in Claude to log water from there."
        action={null}
      >
        <Note>{url}</Note>
      </Section>
      {apps.map(({ id, name, scopes }) => (
        <ConnectedAppSection
          key={id}
          id={id}
          name={name}
          access={describeAccess(scopes).join(' ')}
        />
      ))}
    </>
  )
}
