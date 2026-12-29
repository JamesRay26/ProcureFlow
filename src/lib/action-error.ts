import { Prisma } from '@prisma/client';

/** An expected problem whose message is safe and useful to show to the user. */
export class ActionError extends Error {
  constructor(message: string) { super(message); this.name = 'ActionError'; }
}

const GENERIC = 'Something went wrong and nothing was saved. Please refresh the page and try again.';

/** Converts any failure into a message for the interface without leaking internals. */
export function describeError(error: unknown) {
  if (error instanceof ActionError) {
    if (error.message === 'Unauthorized') return 'Your session has ended. Please sign in again.';
    return error.message.replace(/^(Forbidden|Validation Error): /, '');
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') return 'A record with the same unique details already exists. Nothing was saved.';
    if (error.code === 'P2025') return 'This record was changed by someone else. Refresh the page and try again.';
  }
  return GENERIC;
}
