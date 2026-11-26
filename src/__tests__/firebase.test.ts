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
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { ref } = require('firebase/storage') as typeof import('firebase/storage');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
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
