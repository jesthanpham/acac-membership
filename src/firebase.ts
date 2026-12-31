import { getApp, getApps, initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { browserLocalPersistence, connectAuthEmulator, getAuth, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import { connectStorageEmulator, getStorage } from 'firebase/storage';
import { Platform } from 'react-native';

const useEmulators = process.env.EXPO_PUBLIC_USE_EMULATORS === '1';
const FUNCTIONS_REGION = 'northamerica-northeast2';

const config = useEmulators
  ? {
      // Emulators ignore these, but the SDK needs non-empty values to initialise.
      apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'demo-key',
      authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'demo-acac.firebaseapp.com',
      projectId: 'demo-acac',
      storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'demo-acac.appspot.com',
      messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '000000000000',
      appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:000000000000:web:demo',
    }
  : {
      apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
      storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
    };

const isNew = getApps().length === 0;
const app = isNew ? initializeApp(config) : getApp();

// Sends proof with every request that it comes from this app (App Check, docs/LAUNCH.md step 3). It has to start before
// anything else uses Firebase. Without a key nothing is loaded or sent, and the emulators don't check.
const recaptchaKey = process.env.EXPO_PUBLIC_RECAPTCHA_SITE_KEY;
export const usesRecaptcha = !useEmulators && Platform.OS === 'web' && !!recaptchaKey;
if (usesRecaptcha && isNew) {
  initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(recaptchaKey!), isTokenAutoRefreshEnabled: true });
}

// getAuth would also set up popup sign-in, which loads a Google script that our Content-Security-Policy blocks.
// Sign-in is by email and password only, so that part is left out. A native build has no browser storage.
export const auth = isNew
  ? initializeAuth(app, Platform.OS === 'web' ? { persistence: [indexedDBLocalPersistence, browserLocalPersistence] } : undefined)
  : getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
// The SDK retries a failed upload for up to 10 minutes and a download for 2; at a booth that just looks frozen.
storage.maxUploadRetryTime = 30_000;
storage.maxOperationRetryTime = 30_000;
export const functions = getFunctions(app, FUNCTIONS_REGION);

if (useEmulators && isNew) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}
