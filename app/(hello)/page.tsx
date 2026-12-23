import { NavigationLink } from '../_shared/_components/navigation-link'
import { PageFrame } from '../_shared/_components/page-frame'
import { AppBar } from '../_shared/_components/app-bar'
import { HelloMessage } from './_components/hello-message'

export default function Home() {
  return (
    <>
      <AppBar>
        <NavigationLink href="/settings" icon="settings">
          Settings
        </NavigationLink>
      </AppBar>
      <PageFrame>
        <HelloMessage />
      </PageFrame>
    </>
  )
}
