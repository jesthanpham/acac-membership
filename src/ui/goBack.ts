import type { Href } from 'expo-router';

type BackRouter = { canGoBack(): boolean; back(): void; replace(href: Href): void };

/**
 * "Back to …" buttons: go back if there is somewhere to go, otherwise (the screen was opened directly,
 * e.g. from a reload or a tab) replace it with `fallback` so the button never does nothing.
 */
export function goBack(router: BackRouter, fallback: Href = '/members'): void {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
