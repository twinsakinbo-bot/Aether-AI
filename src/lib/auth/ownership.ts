import { Session, ownerKeysFor } from './session';

/**
 * Single source of truth for "who owns this row".
 *
 * Ownership is an owner *key*, not a user id. Two kinds of caller exist:
 *   - account  -> the key is the user id
 *   - guest    -> the key is the signed `guest_*` id from the cookie
 *
 * Both are plain strings stored in `ownerId`, which has no foreign key. The
 * previous design used `userId` (FK to `User`), so guests had no valid value to
 * write and every guest conversation save failed. Keeping the key opaque and
 * FK-free is what makes anonymous-but-persistent workable at scale.
 */

export const OWNER_KIND_USER = 'user';
export const OWNER_KIND_GUEST = 'guest';

/** The owner key for a session, or null when the caller owns nothing. */
export function ownerKeyFor(session: Session): string | null {
  return session.userId || session.guestId || null;
}

/** True when the key belongs to an authenticated account. */
export function isGuestOwner(ownerId: string | null | undefined): boolean {
  return Boolean(ownerId && ownerId.startsWith('guest_'));
}

/**
 * The real user id to persist, or null for a guest.
 *
 * Deliberately not the same value as `ownerKeyFor`: a guest has no User row, so
 * writing one would be a foreign-key violation. Accounts that do have a row keep
 * the relational link for reporting and account deletion.
 */
export function relationalUserIdFor(session: Session): string | null {
  return session.userId || null;
}

/**
 * Prisma `where` clause matching rows the session may read.
 *
 * Returns `null` when the session owns nothing, which callers must treat as
 * "match no rows" rather than as "no filter" — an empty `in: []` is the safe
 * representation, so this always returns a usable clause.
 */
export function ownedByWhere(session: Session): { ownerId: { in: string[] } } {
  return { ownerId: { in: ownerKeysFor(session) } };
}

/** False when the session owns nothing at all (no user id, no guest cookie). */
export function hasOwnerKeys(session: Session): boolean {
  return ownerKeysFor(session).length > 0;
}
