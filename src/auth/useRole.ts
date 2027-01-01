import { useState } from 'react';
import type { Role } from '@/types';
import { useSession } from './useSession';

/**
 * The signed-in person's role, or undefined until it is known. It stays as it was while the profile drops out for a
 * moment, so a half-filled form isn't taken away.
 */
export function useRole(): Role | undefined {
  const { user } = useSession();
  const [last, setLast] = useState(user?.role);
  if (user && user.role !== last) setLast(user.role);
  return user?.role ?? last;
}
