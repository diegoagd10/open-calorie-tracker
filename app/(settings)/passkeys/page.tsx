import { AppBar } from '../../_shared/_components/app-bar'
import { Heading } from '../../_shared/_components/heading'
import { NavigationLink } from '../../_shared/_components/navigation-link'
import { Note } from '../../_shared/_components/note'
import { PageFrame } from '../../_shared/_components/page-frame'
import { currentDay } from '../../_shared/_lib/current-day'
import { formatInstant } from '../../_shared/_lib/formatters'
import { ownerId } from '../../_shared/_lib/owner-id'
import { AddPasskey } from '../_components/add-passkey'
import { EntryCodeSection } from '../_components/entry-code-section'
import { MyPasskeys } from '../_components/my-passkeys'
import { findPasskeys } from '../_lib/passkeys'

export const metadata = { title: 'Passkeys · Open Calorie Tracker' }

export default async function PasskeysPage() {
  const passkeys = await findPasskeys(await ownerId())
  const timeZone = (await currentDay())?.timeZone ?? 'UTC'
  return (
    <>
      <AppBar />
      <PageFrame variant="detail">
        <NavigationLink href="/settings" icon="back">
          Back
        </NavigationLink>
        <Heading>Passkeys</Heading>
        <Note>Each one signs you in, only at the address where you created it.</Note>
        <MyPasskeys
          passkeys={passkeys.map(({ id, name, createdAt }) => ({
            id,
            name,
            detail: createdAt ? `Added ${formatInstant(createdAt, timeZone, 'medium')}` : '',
          }))}
        />
        <AddPasskey />
        <EntryCodeSection />
      </PageFrame>
    </>
  )
}
