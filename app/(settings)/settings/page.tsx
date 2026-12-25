import { Heading } from '../../_shared/_components/heading'
import { NavigationLink } from '../../_shared/_components/navigation-link'
import { PageFrame } from '../../_shared/_components/page-frame'
import { AppBar } from '../../_shared/_components/app-bar'
import { Appearance } from '../_components/appearance'
import { AccountLinks } from '../_components/account-links'
import { LogOutButton } from '../_components/log-out-button'
import { Shortcuts } from '../_components/shortcuts'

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
        <AccountLinks />
        <Appearance />
        <LogOutButton />
      </PageFrame>
    </>
  )
}
