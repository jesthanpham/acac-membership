import { Platform } from 'react-native';
import { color } from './theme';

/**
 * Page-level rules React Native cannot express: the background behind the app (overscroll, wide windows),
 * a keyboard focus ring on everything focusable, and a calm selection colour. Web only; safe to call twice.
 */
export function installWebGlobals() {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || document.getElementById('acac-globals')) return;
  const el = document.createElement('style');
  el.id = 'acac-globals';
  // The ring is brand on a white gap, so it shows on paper, on forest and on photos. Inputs get it on their border.
  el.textContent = `
    html, body { background: ${color.paper}; }
    body { -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
    :focus { outline: none; }
    :focus-visible { outline: 2px solid ${color.focus} !important; outline-offset: 2px !important; box-shadow: 0 0 0 2px ${color.white} !important; }
    input:focus-visible, textarea:focus-visible { outline-offset: -1px !important; box-shadow: none !important; }
    input[aria-invalid="true"]:focus-visible, textarea[aria-invalid="true"]:focus-visible { outline-color: ${color.error} !important; }
    ::selection { background: ${color.successBg}; color: ${color.ink}; }
    a { text-underline-offset: 3px; }
  `;
  document.head.appendChild(el);
}
