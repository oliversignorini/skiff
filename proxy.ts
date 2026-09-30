import { getSessionCookie } from 'better-auth/cookies'
import { NextResponse, type NextRequest } from 'next/server'

const PROTECTED = ['/notes', '/settings']

/** Optimistic gate only: sends visitors with no session cookie to sign-in
 * before any page renders. The cookie's presence proves nothing; the real
 * check is getAuthedServerUser() in app/(app)/layout.tsx and in every
 * service call. */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isProtected = PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  if (isProtected && !getSessionCookie(request)) {
    const url = request.nextUrl.clone()
    url.pathname = '/sign-in'
    url.search = ''
    url.searchParams.set('next', pathname)
    return NextResponse.redirect(url)
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/notes/:path*', '/settings/:path*'],
}
