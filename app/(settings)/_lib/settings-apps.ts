import { listedOutsideAppNames } from '../../_shared/_lib/outside-apps'
import type { ConnectedApp } from './connected-app.model'
import type { SettingsApp } from './settings-app.model'

const PAGES: Record<string, SettingsApp> = {
  Claude: { path: '/claude', title: 'Claude', clientName: 'Claude' },
  'Claude Code': { path: '/claude-code', title: 'Claude Code', clientName: 'Claude Code' },
  'Hermes Agent': { path: '/hermes-agent', title: 'Hermes Agent', clientName: 'Hermes Agent' },
  Cursor: { path: '/grok-bot', title: 'Grok Bot', clientName: 'Cursor' },
}

export const settingsApps = (connected: ConnectedApp[]): SettingsApp[] => {
  const names = new Set([
    ...listedOutsideAppNames(),
    ...connected.map(({ name }) => name),
  ])
  return [...names].flatMap((name) => {
    const page = PAGES[name]
    return page ? [page] : []
  })
}

export const settingsApp = (path: string, connected: ConnectedApp[]): SettingsApp | undefined =>
  settingsApps(connected).find((app) => app.path === path)
