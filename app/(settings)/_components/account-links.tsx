import { SettingsLinks } from '../../_shared/_components/settings-links'
import { mcpUrl } from '../../_shared/_lib/outside-apps'
import { AREAS, isAreaOf } from '../../_shared/_lib/outside-scopes'
import { ownerId } from '../../_shared/_lib/owner-id'
import { findConnectedApps } from '../_lib/connected-apps'
import { findPasskeys } from '../_lib/passkeys'
import { settingsApps } from '../_lib/settings-apps'

export async function AccountLinks() {
  const userId = await ownerId()
  const passkeys = await findPasskeys(userId)
  const connected = mcpUrl() === undefined ? undefined : await findConnectedApps(userId)
  const apps = connected
    ? settingsApps(connected).map((app) => {
        const grant = connected.find(({ name }) => name === app.clientName)
        const areas = AREAS.filter((area) =>
          grant?.scopes.some((scope) => isAreaOf(area, scope)),
        ).join(', ')
        const reach = areas
          ? `${areas.charAt(0).toUpperCase()}${areas.slice(1)}: on`
          : 'Not connected'
        return {
          href: app.path,
          icon: 'claude' as const,
          title: app.title,
          detail: app.clientName === app.title || !grant ? reach : `${app.clientName} · ${reach}`,
        }
      })
    : []
  return (
    <>
      {apps.length > 0 && <SettingsLinks label="Apps" title="Apps" links={apps} />}
      <SettingsLinks
        label="Passkeys"
        title="Passkeys"
        links={[
          {
            href: '/passkeys',
            icon: 'passkeys',
            title: 'Passkeys',
            detail: `${passkeys.length} ${passkeys.length === 1 ? 'passkey' : 'passkeys'}`,
          },
        ]}
      />
    </>
  )
}
