import { Platform } from 'react-native';

export class Target {
  private fns: Record<string, Set<(e?: unknown) => void>> = {};
  addEventListener = (t: string, fn: (e?: unknown) => void) => void (this.fns[t] ??= new Set()).add(fn);
  removeEventListener = (t: string, fn: (e?: unknown) => void) => void this.fns[t]?.delete(fn);
  emit(t: string, e?: unknown) {
    [...(this.fns[t] ?? [])].forEach((fn) => fn(e));
  }
}

export class FakeWorker extends Target {
  messages: unknown[] = [];
  postMessage = (m: unknown) => void this.messages.push(m);
}

export class FakeRegistration extends Target {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  checks = 0;
  update = async () => void this.checks++;
}

/** A page with just enough browser for the update code. `reloads` counts page reloads. */
export function fakeBrowser({ controlled = true } = {}) {
  jest.replaceProperty(Platform, 'OS', 'web');
  const g = globalThis as Record<string, unknown>;
  const saved = ['document', 'window', 'navigator', 'sessionStorage'].map((k) => [k, Object.getOwnPropertyDescriptor(g, k)] as const);
  const set = (k: string, value: unknown) => Object.defineProperty(g, k, { value, configurable: true, writable: true });

  const browser = {
    reloads: 0,
    document: Object.assign(new Target(), { visibilityState: 'visible' }),
    container: Object.assign(new Target(), { controller: controlled ? {} : null }),
    window: new Target(),
    navigator: { onLine: true } as Record<string, unknown>,
    show(state: 'visible' | 'hidden') {
      browser.document.visibilityState = state;
      browser.document.emit('visibilitychange');
    },
    restore() {
      saved.forEach(([k, d]) => (d ? Object.defineProperty(g, k, d) : delete g[k]));
      jest.restoreAllMocks();
    },
  };
  browser.navigator.serviceWorker = browser.container;
  const store = new Map<string, string>();
  set('document', browser.document);
  set('window', Object.assign(browser.window, { location: { reload: () => void browser.reloads++ } }));
  set('navigator', browser.navigator);
  set('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  return browser;
}
