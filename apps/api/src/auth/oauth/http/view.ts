import type { OAuthConsent } from '../consent/consent.js'

export type Intent = Awaited<ReturnType<OAuthConsent['inspect']>>
const escape = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

export const consentView = ({ client, scopes }: Intent, csrf: string, status: number) => {
  const name = escape(client.name)
  const append = scopes.includes('meals:append')
  const offline = scopes.includes('offline_access')
  const message =
    status === 401
      ? 'Check your username and password.'
      : status === 423
        ? 'Too many failed attempts. Try again in 15 minutes.'
        : status === 429
          ? 'Please wait and try again.'
          : ''
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect ${name} to Open Calorie Tracker</title></head><body><main>
<h1>Connect ${name}</h1>
<p>${name} can read your meals and individual food entries.</p>
<p>After your first successful connection, ${name} will replace any previous connection to this account. You can disconnect it in Settings.</p>
<p>You will return to ${escape(client.redirectUri)}.</p>
${message ? '<p role="alert">' + message + '</p>' : ''}
<form action="/connect" method="post">
<input type="hidden" name="csrf" value="${escape(csrf)}">
${append ? '<p><label><input type="checkbox" name="append" value="yes"> Allow logging new food entries. This can also create serving sizes.</label></p>' : ''}
${offline ? '<p><label><input type="checkbox" name="offline" value="yes" checked> Allow access while you are away for up to 30 days.</label></p>' : ''}
<p><label>Username <input name="username" autocomplete="username" required></label></p>
<p><label>Password <input type="password" name="password" autocomplete="current-password" required></label></p>
<button type="submit" name="decision" value="allow">Connect ${name}</button>
<button type="submit" name="decision" value="deny" formnovalidate>Cancel</button>
</form>
<p>New approvals expire after 30 days. This request expires in five minutes.</p>
</main></body></html>`
}
