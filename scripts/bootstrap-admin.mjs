import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';

// Set these privately in the calling shell or an ignored env file.
// No seed, default password, credential printout, or existing-user modification.
const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const name = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
const organization = process.env.BOOTSTRAP_ORGANIZATION_NAME?.trim();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name || !organization) throw new Error('Set BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME, and BOOTSTRAP_ORGANIZATION_NAME privately');
const prisma = new PrismaClient();
try {
  if (await prisma.user.count() || await prisma.organization.count()) {
    // During a deployment this simply means it already ran.
    if (process.env.VERCEL_ENV) { console.log('Workspace already initialised; administrator bootstrap skipped.'); process.exit(0); }
    throw new Error('Bootstrap requires an empty database; existing accounts will not be changed');
  }
  const passwordHash = await bcrypt.hash(randomBytes(48).toString('base64url'), 12);
  await prisma.organization.create({ data: { name: organization, members: { create: { email, name, role: 'ADMIN', passwordHash } } } });
  console.log('Initial administrator created. Sign in with verified Google OAuth or use the password-recovery flow. No default password exists.');
} finally { await prisma.$disconnect(); }
