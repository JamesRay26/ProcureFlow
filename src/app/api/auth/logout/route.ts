import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { protectFormRequest } from '@/lib/request-security';
import { revokeCredentialSession, clearCredentialCookies } from '@/lib/credential-sessions';

export async function POST(request: Request) {
  const denied = protectFormRequest(request);
  if (denied) return denied;
  const response = NextResponse.redirect(new URL('/', process.env.NEXTAUTH_URL || request.url), 303);
  const store = await cookies();
  await revokeCredentialSession(store.get('session_user')?.value, store.get('session_refresh')?.value);
  clearCredentialCookies(response);
  response.cookies.set('session_user', '', { path: '/', maxAge: 0 });
  response.cookies.set('session_org', '', { path: '/', maxAge: 0 });
  response.cookies.set('next-auth.session-token', '', { path: '/', maxAge: 0 });
  response.cookies.set('next-auth.csrf-token', '', { path: '/', maxAge: 0 });
  response.cookies.set('next-auth.callback-url', '', { path: '/', maxAge: 0 });
  for (const cookie of (await cookies()).getAll()) {
    if (/^(?:__Secure-|__Host-)?next-auth\./.test(cookie.name)) response.cookies.set(cookie.name, '', { path: '/', maxAge: 0 });
  }
  return response;
}
