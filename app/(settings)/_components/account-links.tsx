import { SettingsLinks } from '../../_shared/_components/settings-links'
import { mcpUrl } from '../../_shared/_lib/outside-apps'
import { AREAS, isAreaOf } from '../../_shared/_lib/outside-scopes'
import { ownerId } from '../../_shared/_lib/owner-id'
import { findConnectedApps } from '../_lib/connected-apps'
import { findPasskeys } from '../_lib/passkeys'

export async function AccountLinks() {
  const userId = await ownerId()
  const passkeys = await findPasskeys(userId)
  const apps = mcpUrl() === undefined ? undefined : await findConnectedApps(userId)
  const areas = AREAS.filter((area) =>
    apps?.some(({ scopes }) => scopes.some((scope) => isAreaOf(area, scope))),
  ).join(', ')
  return (
    <SettingsLinks
      label="Your account"
      links={[
        ...(apps
          ? [
              {
                href: '/claude',
                icon: 'claude' as const,
                title: 'Claude',
                detail: areas
                  ? `${areas.charAt(0).toUpperCase()}${areas.slice(1)}: on`
                  : 'Not connected',
              },
            ]
          : []),
        {
          href: '/passkeys',
          icon: 'passkeys',
          title: 'Passkeys',
          detail: `${passkeys.length} ${passkeys.length === 1 ? 'passkey' : 'passkeys'}`,
        },
      ]}
    />
  )
}
