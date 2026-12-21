import { AppBar } from '../../_shared/app-bar'
import { requireSession } from '../../_shared/current-session'
import { LogOutButton } from './_lib/log-out-button'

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
