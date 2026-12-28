import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import prisma from './prisma';

export function publicOrigin(request: Request) {
  return new URL(process.env.NEXTAUTH_URL || request.url).origin;
}
export function protectFormRequest(request: Request) {
  if (request.headers.get('origin') !== publicOrigin(request)) {
    return NextResponse.json({ error: 'Cross-origin submission denied', code: 'FORBIDDEN' }, { status: 403 });
  }
  if (Number(request.headers.get('content-length') || 0) > 16384) {
    return NextResponse.json({ error: 'Payload too large', code: 'PAYLOAD_TOO_LARGE' }, { status: 413 });
  }
  return null;
}
export async function readForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return new FormData();
  const chunks: Uint8Array[] = []; let length = 0;
  while (true) {
    const result = await reader.read(); if (result.done) break;
    length += result.value.length;
    if (length > 16384) { await reader.cancel(); throw new Error('Form payload exceeds 16 KiB'); }
    chunks.push(result.value);
  }
  const headers = new Headers(request.headers); headers.delete('content-length');
  return new Request(request.url, { method: 'POST', headers, body: Buffer.concat(chunks) }).formData();
}

// Shared atomic fixed-window counters work across Vercel function instances.
export async function rateLimit(key: string, now = Date.now(), limit = 10) {
  const hash = createHash('sha256').update(key).digest('hex');
  const timestamp = new Date(now); const expires = new Date(now + 15 * 60 * 1000);
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimitBucket" ("key", "count", "expiresAt") VALUES (${hash}, 1, ${expires})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."expiresAt" <= ${timestamp} THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimitBucket"."expiresAt" <= ${timestamp} THEN ${expires} ELSE "RateLimitBucket"."expiresAt" END
    RETURNING "count"`;
  return rows[0].count <= limit;
}
// Give back one attempt after a success, so only failures build up towards the limit.
export async function refundAttempt(key: string) {
  const hash = createHash('sha256').update(key).digest('hex');
  await prisma.$executeRaw`UPDATE "RateLimitBucket" SET "count" = GREATEST("count" - 1, 0) WHERE "key" = ${hash}`;
}
// Trust Vercel's replaced headers only on Vercel; ignore spoofed headers locally.
export const ipKey = (request: Request, scope: string) =>
  `ip:${scope}:${process.env.VERCEL === '1' ? request.headers.get('x-real-ip') || 'unknown' : 'local'}`;
export async function limitRequest(request: Request, scope: string, limit = 30) {
  return rateLimit(ipKey(request, scope), Date.now(), limit);
}
