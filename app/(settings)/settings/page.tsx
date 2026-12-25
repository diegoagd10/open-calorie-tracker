import { Heading } from '../../_shared/_components/heading'
import { NavigationLink } from '../../_shared/_components/navigation-link'
import { PageFrame } from '../../_shared/_components/page-frame'
import { AppBar } from '../../_shared/_components/app-bar'
import { Appearance } from '../_components/appearance'
import { ConnectedApps } from '../_components/connected-apps'
import { EntryCodeSection } from '../_components/entry-code-section'
import { LogOutButton } from '../_components/log-out-button'
import { Shortcuts } from '../_components/shortcuts'
import { PasskeySection } from '../_components/passkey-section'

export const metadata = { title: 'Settings · Open Calorie Tracker' }

export default function SettingsPage() {
  return (
    <>
      <AppBar />
      <PageFrame variant="detail">
        <NavigationLink href="/" icon="back">
          Back to home
        </NavigationLink>
        <Heading variant="divided">Settings</Heading>
        <Shortcuts />
        <Appearance />
        <ConnectedApps />
        <PasskeySection />
        <EntryCodeSection />
        <LogOutButton />
      </PageFrame>
    </>
  )
}
