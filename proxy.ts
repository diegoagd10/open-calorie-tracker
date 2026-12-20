import { type NextRequest, NextResponse } from 'next/server'
import { SESSION_COOKIE, appState } from './app/_shared/sessions'

const headers = { 'Cache-Control': 'private, no-store' }
const publicPages = new Set(['/login', '/register'])
const homes = { setup: '/register', anonymous: '/login', authenticated: '/' } as const

const isServerAction = (request: NextRequest) =>
  request.method === 'POST' && request.headers.has('next-action')

export function proxy(request: NextRequest) {
  if (isServerAction(request)) return NextResponse.next({ headers })
  const state = appState(request.cookies.get(SESSION_COOKIE)?.value)
  const target = homes[state]
  const { pathname } = request.nextUrl
  if (pathname === target || (state === 'authenticated' && !publicPages.has(pathname))) {
    return NextResponse.next({ headers })
  }
  return NextResponse.redirect(new URL(target, request.url), { headers })
}

export const config = {
  matcher: ['/((?!api/|_next/|.*\\..*).*)'],
}
