import * as Sentry from '@sentry/nextjs'
import type { MessageResponse } from './app/_shared/_lib/message-response.model'
import { type NextRequest, NextResponse } from 'next/server'
import { accountExists, sessionFor } from './app/_shared/_lib/auth'

const headers = { 'Cache-Control': 'private, no-store' }
const publicPages = new Set(['/login', '/register'])

export const proxy = Sentry.wrapMiddlewareWithSentry(async function (
  request: NextRequest,
): Promise<Response> {
  const { pathname } = request.nextUrl
  const session = await sessionFor(request.headers)

  if (session !== null) {
    if (publicPages.has(pathname))
      return NextResponse.redirect(new URL('/', request.url), { headers })
    return NextResponse.next({ headers })
  }

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ message: 'Sign in first' } satisfies MessageResponse, {
      status: 401,
      headers,
    })
  }

  const target = (await accountExists()) ? '/login' : '/register'
  if (pathname === target) return NextResponse.next({ headers })
  const destination = new URL(target, request.url)
  if (target === '/login' && pathname === '/settings') {
    destination.searchParams.set('from', pathname)
  }
  return NextResponse.redirect(destination, { headers })
})

export const config = {
  matcher: ['/((?!api/auth/|_next/static/|_next/image$).*)'],
}
