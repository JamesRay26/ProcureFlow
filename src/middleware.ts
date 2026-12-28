import { NextRequest, NextResponse } from 'next/server';

// Edge guard is a navigation convenience. Every operation still authorizes
// the current database user/session; no client identity header is trusted.
async function validAccess(token?: string) {
  if (!token || token.length > 2048 || !process.env.NEXTAUTH_SECRET) return false;
  try {
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra) return false;
    const bytes = Uint8Array.from(atob(signature.replace(/-/g, '+').replace(/_/g, '/')), value => value.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(process.env.NEXTAUTH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(payload))) return false;
    const claims: unknown = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof claims === 'object' && claims !== null && 'exp' in claims && typeof claims.exp === 'number' && claims.exp > Date.now() / 1000;
  } catch { return false; }
}
export async function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  for (const name of ['x-user-id', 'x-user-role', 'x-organization-id']) headers.delete(name);
  const access = request.cookies.get('session_user')?.value;
  const refresh = request.cookies.get('session_refresh')?.value;
  if (!await validAccess(access) && refresh) {
    const url = new URL('/auth/session-refresh', process.env.NEXTAUTH_URL || request.url);
    url.search = ''; url.searchParams.set('returnTo', request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next({ request: { headers } });
}
export const config = { matcher: ['/dashboard/:path*'] };
