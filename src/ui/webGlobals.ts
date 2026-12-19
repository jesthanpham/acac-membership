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
  el.textContent = `
    html, body { background: ${color.paper}; }
    body { -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
    :focus { outline: none; }
    :focus-visible { outline: 3px solid ${color.focus} !important; outline-offset: 2px !important; }
    input:focus-visible, textarea:focus-visible { outline-offset: 0 !important; outline-width: 2px !important; }
    ::selection { background: ${color.mint}; color: ${color.forest}; }
    a { text-underline-offset: 3px; }
  `;
  document.head.appendChild(el);
}
