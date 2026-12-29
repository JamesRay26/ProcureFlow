import { POST as register } from '../auth/register/route';
import { readForm } from '@/lib/request-security';

// Keep the legacy endpoint without maintaining a second authentication system.
export async function POST(request: Request) {
  const form = await readForm(request);
  form.set('accountType', 'admin');
  if (!form.get('name')) form.set('name', 'System Admin');
  const headers = new Headers(request.headers);
  headers.delete('content-type');
  headers.delete('content-length');
  return register(new Request(request.url, { method: 'POST', headers, body: form }));
}
