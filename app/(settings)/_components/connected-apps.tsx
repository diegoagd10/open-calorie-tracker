import { Note } from '../../_shared/_components/note'
import { Section } from '../../_shared/_components/section'
import { AREAS, describeArea } from '../../_shared/_lib/outside-scopes'
import { findConnectedApps } from '../_lib/connected-apps'
import { ConnectedAppSection } from './connected-app-section'

type ConnectedAppsProps = { userId: string; url: string; title: string; clientName: string }

export async function ConnectedApps({ userId, url, title, clientName }: ConnectedAppsProps) {
  const app = (await findConnectedApps(userId)).find(({ name }) => name === clientName)

  return (
    <>
      {app && (
        <ConnectedAppSection
          id={app.id}
          name={title}
          areas={AREAS.map((area) => describeArea(area, title, app.scopes, app.granted))}
        />
      )}
      <Section
        title={`Connect ${title}`}
        description={`Add this address as a connector in ${title} to log food, water and weight from there.`}
        action={null}
      >
        <Note>{url}</Note>
      </Section>
    </>
  )
}
