import { PUBLIC_PAGES } from './public-pages'
import { TODAY_COOKIE } from './today-cookie'

const today = (): string =>
  `${new Intl.DateTimeFormat('en-CA').format()} ${Intl.DateTimeFormat().resolvedOptions().timeZone}`

const remembered = (): string => {
  const cookie = document.cookie.split('; ').find((item) => item.startsWith(`${TODAY_COOKIE}=`))
  return decodeURIComponent(cookie?.slice(TODAY_COOKIE.length + 1) ?? '')
}

const remember = (): boolean => {
  document.cookie = `${TODAY_COOKIE}=${encodeURIComponent(today())}; path=/; max-age=31536000; samesite=lax`
  return remembered() === today()
}

export const followToday = (): void => {
  const [date = '', timeZone] = today().split(' ')
  const [lastDate = '', lastTimeZone] = remembered().split(' ')
  const outdated = lastTimeZone !== timeZone || lastDate > date
  if (remember() && outdated && !PUBLIC_PAGES.includes(window.location.pathname)) {
    window.location.reload()
    return
  }

  let reloading = false
  const reloadOldDay = (): void => {
    const [now = '', zone] = today().split(' ')
    const shown = document.querySelector('time')?.dateTime ?? now
    if (reloading || !remember() || (shown >= now && zone === timeZone)) return
    reloading = true
    window.location.reload()
  }
  const waitForMidnight = (): void => {
    const now = new Date()
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    window.setTimeout(() => {
      reloadOldDay()
      waitForMidnight()
    }, midnight.getTime() - now.getTime())
  }
  waitForMidnight()
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', reloadOldDay, { once: true })
  else reloadOldDay()
  window.addEventListener('focus', reloadOldDay)
  window.addEventListener('pageshow', reloadOldDay)
  document.addEventListener('visibilitychange', reloadOldDay)
}
