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
  const opened = today()
  const [date = '', timeZone] = opened.split(' ')
  const [lastDate = '', lastTimeZone] = remembered().split(' ')
  const outdated = lastTimeZone !== timeZone || lastDate > date
  if (remember() && outdated && !PUBLIC_PAGES.includes(window.location.pathname)) {
    window.location.reload()
  }

  const reloadOnNewDay = (): void => {
    if (today() !== opened && remember()) window.location.reload()
  }
  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  window.setTimeout(reloadOnNewDay, midnight.getTime() - now.getTime())
  window.addEventListener('focus', reloadOnNewDay)
  window.addEventListener('pageshow', reloadOnNewDay)
  document.addEventListener('visibilitychange', reloadOnNewDay)
}
