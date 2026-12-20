import { AppBar } from '../../_shared/app-bar'
import { requireUser } from '../../_shared/session-cookie'
import { LogOutButton } from './_lib/log-out-button'

export const metadata = { title: 'Settings · Open Calorie Tracker' }

export default async function SettingsPage() {
  await requireUser()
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
