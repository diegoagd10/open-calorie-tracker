import { AppBar } from '../../_shared/_components/app-bar'
import { requireSession } from '../../_shared/_lib/current-session'
import { LogOutButton } from '../_components/log-out-button'

export const metadata = { title: 'Settings · Open Calorie Tracker' }

export default async function SettingsPage() {
  await requireSession()
  return (
    <>
      <AppBar>
        <LogOutButton />
      </AppBar>
      <main>
        <h1>Settings</h1>
      </main>
    </>
  )
}
