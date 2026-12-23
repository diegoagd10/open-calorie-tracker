import { verifyOAuthQueryParams } from '@better-auth/oauth-provider'
import { NavigationLink } from '../../../_shared/_components/navigation-link'
import { RuledList } from '../../../_shared/_components/ruled-list'
import { auth } from '../../../_shared/_lib/auth'
import { appName } from '../../../_shared/_lib/outside-apps'
import { describeAccess } from '../../../_shared/_lib/outside-scopes'
import { AuthPage } from '../../_shared/_components/auth-page'
import { ConnectButtons } from '../_components/connect-buttons'

export const metadata = { title: 'Connect an app · Open Calorie Tracker' }

export default async function ConnectPage({ searchParams }: PageProps<'/connect'>) {
  const request = new URLSearchParams(
    Object.entries(await searchParams).flatMap(([name, value = '']) =>
      [value].flat().map((text) => [name, text]),
    ),
  )
  const { secret } = await (await auth()).$context
  const app = appName(request.get('client_id') ?? '')

  if (app === undefined || !(await verifyOAuthQueryParams(request.toString(), secret)))
    return (
      <AuthPage title="Connect an app" description="This request is not valid.">
        <NavigationLink href="/" icon="back">
          Back to home
        </NavigationLink>
      </AuthPage>
    )

  return (
    <AuthPage
      title={`Connect ${app}?`}
      description={`You will return to ${new URL(request.get('redirect_uri') ?? '').hostname}. You can disconnect it in Settings.`}
    >
      <RuledList items={describeAccess((request.get('scope') ?? '').split(' '))} />
      <ConnectButtons />
    </AuthPage>
  )
}
