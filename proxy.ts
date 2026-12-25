import * as Sentry from '@sentry/nextjs'
import { signedOutResponse, unexpectedResponse } from './app/_shared/_lib/private-route'
import { PUBLIC_PAGES } from './app/_shared/_lib/public-pages'
import { type NextRequest, NextResponse } from 'next/server'
import { accountExists, sessionFor } from './app/_shared/_lib/auth'

const headers = { 'Cache-Control': 'private, no-store' }

export const proxy = Sentry.wrapMiddlewareWithSentry(async function (
  request: NextRequest,
): Promise<Response> {
  const { pathname } = request.nextUrl
  const forApi = pathname.startsWith('/api/')
  let session: Awaited<ReturnType<typeof sessionFor>>
  try {
    session = await sessionFor(request.headers)
  } catch (error) {
    if (forApi) return unexpectedResponse(error)
    throw error
  }

  if (session !== null) {
    if (PUBLIC_PAGES.includes(pathname))
      return NextResponse.redirect(new URL('/', request.url), { headers })
    return NextResponse.next({ headers })
  }

  if (forApi) {
    const answer = signedOutResponse()
    answer.headers.set('Cache-Control', headers['Cache-Control'])
    return answer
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
  matcher: [
    '/((?!api/auth/|mcp$|\\.well-known/|_next/static/|_next/image$|icon\\.svg$|apple-icon\\.png$).*)',
  ],
}
