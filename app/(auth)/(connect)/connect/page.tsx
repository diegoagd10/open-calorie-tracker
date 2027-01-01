import { verifyOAuthQueryParams } from '@better-auth/oauth-provider'
import { headers } from 'next/headers'
import { NavigationLink } from '../../../_shared/_components/navigation-link'
import { auth } from '../../../_shared/_lib/auth'
import { appName } from '../../../_shared/_lib/outside-apps'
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
  const clientId = request.get('client_id') ?? ''
  let app = appName(clientId)
  if (app === undefined)
    try {
      app =
        (
          await (
            await auth()
          ).api.getOAuthClientPublic({
            headers: await headers(),
            query: { client_id: clientId },
          })
        ).client_name ?? clientId
    } catch {
      app = undefined
    }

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
      description={`You will return to ${new URL(request.get('redirect_uri') ?? '').hostname}. You can change this in Settings.`}
    >
      <ConnectButtons app={app} scopes={(request.get('scope') ?? '').split(' ')} />
    </AuthPage>
  )
}
