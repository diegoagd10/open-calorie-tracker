import { type NextRequest, NextResponse } from 'next/server'
import { fetchSession } from '@/clients/auth'
import { ACCESS_TOKEN_COOKIE } from '@/lib/session'
import { SESSION_UNAVAILABLE } from '@/lib/session-unavailable'

const headers = { 'Cache-Control': 'private, no-store' }

const isServerAction = (request: NextRequest) =>
  request.method === 'POST' && request.headers.has('next-action')

export async function proxy(request: NextRequest) {
  if (isServerAction(request)) return NextResponse.next({ headers })
  const { pathname } = request.nextUrl
  const session = await fetchSession(request.cookies.get(ACCESS_TOKEN_COOKIE)?.value)

  if (session === undefined) {
    return new NextResponse(SESSION_UNAVAILABLE, {
      status: 503,
      headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' },
    })
  }

  const target = session === 'setup' ? '/register' : session === 'anonymous' ? '/login' : '/'
  const publicPage = pathname === '/login' || pathname === '/register'
  if (pathname === target || (session === 'authenticated' && !publicPage)) {
    return NextResponse.next({ headers })
  }
  return NextResponse.redirect(new URL(target, request.url), { headers })
}

export const config = {
  matcher: ['/((?!api/|_next/|.*\\..*).*)'],
}
