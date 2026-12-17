import {
  API_KEY_EXPIRES_IN,
  type ApiKeyExpiresIn,
  MCP_OPERATIONS,
  MCP_PERMISSIONS,
  mcpScope,
  type McpScope,
} from '@open-calorie-tracker/shared'
import type { OAuthConsent } from '../consent/consent.js'
import { consentStyle } from './style.js'
export type Intent = Awaited<ReturnType<OAuthConsent['inspect']>>
const escape = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

const LIFETIME_LABEL: Record<ApiKeyExpiresIn, string> = {
  '30d': '30 days',
  '90d': '90 days',
  '1y': '1 year',
  never: 'Never',
}

const lifetimeChoice = (value: ApiKeyExpiresIn, label: string, selected: ApiKeyExpiresIn) =>
  `<label class="choice"><input type="radio" name="lifetime" value="${value}"${
    value === selected ? ' checked' : ''
  }><span>${label}</span></label>`

const option = (
  field: 'append' | 'offline' | McpScope,
  title: string,
  detail: string,
  checked: boolean,
) => `<label class="permission">
<span><strong>${escape(title)}</strong><small>${detail}</small></span>
<input type="checkbox" name="${field}" value="yes"${checked ? ' checked' : ''}>
</label>`

const operationGroups = (scopes: readonly string[], selected: readonly string[]) => {
  const groups = new Map<string, string>()
  for (const operation of MCP_OPERATIONS) {
    const scope = mcpScope(operation)
    if (!scopes.includes(scope)) continue
    const { group, label, action } = MCP_PERMISSIONS[operation]
    const row = option(scope, label, action === 'view' ? 'Read' : 'Write', selected.includes(scope))
    groups.set(group, (groups.get(group) ?? '') + row)
  }
  return [...groups]
    .map(([group, rows]) => `<fieldset><legend>${escape(group)}</legend>${rows}</fieldset>`)
    .join('')
}

export const handoffView = (client: { name: string }, redirect: string) => {
  const name = escape(client.name)
  const target = escape(redirect)
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0;url=${target}">
<title>Returning to ${name}</title><style>${consentStyle}</style></head>
<body><main>
<header><span aria-hidden="true">OC</span>Open Calorie Tracker</header>
<h1>Returning to ${name}…</h1>
<p><a href="${target}">Continue to ${name}</a></p>
</main></body></html>`
}

export const consentView = (
  { client, scopes }: Intent,
  csrf: string,
  status: number,
  selected: readonly string[] = ['offline_access'],
  lifetime: ApiKeyExpiresIn = '30d',
) => {
  const name = escape(client.name)
  const message =
    status === 401
      ? 'Check your username and password.'
      : status === 423
        ? 'Too many failed attempts. Try again in 15 minutes.'
        : status === 429
          ? 'Please wait and try again.'
          : ''
  const legacy = scopes.includes('meals:read')
  const append = scopes.includes('meals:append')
    ? option(
        'append',
        'Log food',
        'Add food entries and create serving sizes. Existing entries cannot be edited or deleted.',
        selected.includes('meals:append'),
      )
    : ''
  const offline = scopes.includes('offline_access')
    ? option(
        'offline',
        'Stay connected',
        'Allow access while you’re away.',
        selected.includes('offline_access'),
      )
    : ''
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect ${name} to Open Calorie Tracker</title><style>${consentStyle}</style></head>
<body><main>
<header><span aria-hidden="true">OC</span>Open Calorie Tracker</header>
<form action="/connect" method="post" aria-labelledby="title">
<h1 id="title">Connect ${name}</h1>
<p>Choose what ${name} can do.</p>
${legacy ? '' : '<p' + (status === 400 ? ' role="alert"' : '') + '>Select at least one permission to continue.</p>'}
<input type="hidden" name="csrf" value="${escape(csrf)}">
${
  legacy
    ? `<fieldset><legend>Permissions</legend>
<div class="permission"><span><strong>Read meals</strong><small>View your meals and individual food entries.</small></span><span class="required">Required</span></div>
${append}</fieldset>`
    : operationGroups(scopes, selected)
}
${offline ? `<fieldset><legend>Offline access</legend>${offline}</fieldset>` : ''}
<fieldset><legend>Connection length</legend>
${API_KEY_EXPIRES_IN.map((value) => lifetimeChoice(value, LIFETIME_LABEL[value], lifetime)).join('')}
</fieldset>
<p class="note">Connecting replaces any previous ${name} connection. You can disconnect anytime in Settings.</p>
<details${message ? ' open' : ''}>
<summary><span class="start">Continue to sign in</span><span class="edit">Review permissions</span></summary>
${message ? '<p role="alert">' + message + '</p>' : ''}
<label>Username<input name="username" autocapitalize="none" autocomplete="username" required></label>
<label>Password<input type="password" name="password" autocomplete="current-password" required></label>
<button type="submit" name="decision" value="allow">Connect ${name}</button>
</details>
<button type="submit" form="cancel" name="decision" value="deny">Cancel</button>
</form>
<form id="cancel" hidden action="/connect" method="post"><input type="hidden" name="csrf" value="${escape(csrf)}"></form>
<footer><span>You’ll return to ${escape(client.redirectUri)}</span>
This request is valid for five minutes.</footer>
</main></body></html>`
}
