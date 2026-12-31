describe('App Check', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    jest.dontMock('firebase/app-check');
    jest.dontMock('react-native');
  });

  /** Loads ../firebase with these settings and says whether App Check started, and with which key. */
  const load = (env: { emulators: string; key?: string }, os = 'web') => {
    process.env.EXPO_PUBLIC_USE_EMULATORS = env.emulators;
    process.env.EXPO_PUBLIC_RECAPTCHA_SITE_KEY = env.key ?? '';
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'k';
    process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID = 'p';
    process.env.EXPO_PUBLIC_FIREBASE_APP_ID = 'a';
    process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET = 'b';
    const start = jest.fn();
    jest.doMock('react-native', () => ({ Platform: { OS: os } }));
    jest.doMock('firebase/app-check', () => ({
      initializeAppCheck: (_app: unknown, options: unknown) => start(options),
      ReCaptchaEnterpriseProvider: class {
        constructor(readonly key: string) {}
      },
    }));
    let usesRecaptcha: boolean | undefined;
    jest.isolateModules(() => {
      usesRecaptcha = (require('../firebase') as typeof import('../firebase')).usesRecaptcha;
    });
    expect(usesRecaptcha).toBe(start.mock.calls.length === 1);
    return start.mock.calls.map(([o]) => [o.provider.key, o.isTokenAutoRefreshEnabled]);
  };

  it('starts on the website once there is a key', () => {
    expect(load({ emulators: '0', key: 'site-key' })).toEqual([['site-key', true]]);
  });
  it('stays off without a key, on the emulators and outside a browser', () => {
    expect(load({ emulators: '0' })).toEqual([]);
    expect(load({ emulators: '1', key: 'site-key' })).toEqual([]);
    expect(load({ emulators: '0', key: 'site-key' }, 'ios')).toEqual([]);
  });
});

describe('firebase in emulator mode with no other env vars', () => {
  const saved = { ...process.env };

  beforeEach(() => {
    for (const k of Object.keys(process.env)) {
      if (k.startsWith('EXPO_PUBLIC_FIREBASE_')) delete process.env[k];
    }
    process.env.EXPO_PUBLIC_USE_EMULATORS = '1';
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it('imports without throwing and exposes usable clients', () => {
    jest.isolateModules(() => {
      // Same module registry as ../firebase, so storage's instance matches.
       
      const { ref } = require('firebase/storage') as typeof import('firebase/storage');
       
      const fb = require('../firebase') as typeof import('../firebase');
      expect(fb.auth).toBeDefined();
      expect(fb.db).toBeDefined();
      expect(fb.storage).toBeDefined();
      expect(fb.functions).toBeDefined();
      expect(() => ref(fb.storage, 'x')).not.toThrow();
      // Bad booth Wi-Fi: give up on an upload after 30 s instead of the SDK's default 10 minutes.
      expect(fb.storage.maxUploadRetryTime).toBe(30_000);
    });
  });
});
