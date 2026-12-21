import { type NextRequest, NextResponse } from 'next/server'
import { accountExists, sessionFor } from './app/_shared/_lib/auth'

const headers = { 'Cache-Control': 'private, no-store' }
const publicPages = new Set(['/login', '/register'])

const destination = async (request: NextRequest) => {
  if (!(await accountExists())) return '/register'
  return (await sessionFor(request.headers)) === null ? '/login' : '/'
}

export async function proxy(request: NextRequest) {
  const target = await destination(request)
  const { pathname } = request.nextUrl
  if (pathname === target || (target === '/' && !publicPages.has(pathname))) {
    return NextResponse.next({ headers })
  }
  return NextResponse.redirect(new URL(target, request.url), { headers })
}

export const config = {
  matcher: ['/((?!api/|_next/|.*\\..*).*)'],
}
