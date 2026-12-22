import { AppBar } from '../../_shared/_components/app-bar'
import { LogOutButton } from '../_components/log-out-button'

export const metadata = { title: 'Settings · Open Calorie Tracker' }

export default function SettingsPage() {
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
