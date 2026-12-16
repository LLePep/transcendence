import type { SyntheticEvent } from 'react';

export const DEFAULT_AVATAR_URL = '/uploads/default-avatar.svg';

/**
 * Falls back to the bundled default avatar if an image fails to load
 * (e.g. third-party Google avatar blocked by strict browser tracking protection).
 * Checks the resolved URL instead of a sticky DOM flag so subsequent `src` updates
 * on the same `<img>` element can still fall back if they also fail.
 */
export function handleAvatarError(event: SyntheticEvent<HTMLImageElement>): void {
  const img = event.currentTarget;
  const failedSrc = img.currentSrc || img.getAttribute('src') || '';

  try {
    const resolvedPath = new URL(failedSrc, window.location.origin).pathname;
    if (resolvedPath === DEFAULT_AVATAR_URL) return;
  } catch {
    if (failedSrc === DEFAULT_AVATAR_URL) return;
  }

  img.src = DEFAULT_AVATAR_URL;
}
