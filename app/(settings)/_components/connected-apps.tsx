import { Note } from '../../_shared/_components/note'
import { Section } from '../../_shared/_components/section'
import { AREAS, describeArea } from '../../_shared/_lib/outside-scopes'
import { findConnectedApps } from '../_lib/connected-apps'
import { ConnectedAppSection } from './connected-app-section'

type ConnectedAppsProps = { userId: string; url: string }

export async function ConnectedApps({ userId, url }: ConnectedAppsProps) {
  const apps = await findConnectedApps(userId)

  return (
    <>
      {apps.map(({ id, name, scopes, granted }) => (
        <ConnectedAppSection
          key={id}
          id={id}
          name={name}
          areas={AREAS.map((area) => describeArea(area, name, scopes, granted))}
        />
      ))}
      <Section
        title="Connect Claude"
        description="Add this address as a connector in Claude to log food, water and weight from there."
        action={null}
      >
        <Note>{url}</Note>
      </Section>
    </>
  )
}
