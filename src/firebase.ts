import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import { connectStorageEmulator, getStorage } from 'firebase/storage';

const useEmulators = process.env.EXPO_PUBLIC_USE_EMULATORS === '1';
const FUNCTIONS_REGION = 'northamerica-northeast2';

const env = process.env;
const config = useEmulators
  ? {
      // Emulators ignore these, but the SDK needs non-empty values to initialise.
      apiKey: env.EXPO_PUBLIC_FIREBASE_API_KEY || 'demo-key',
      authDomain: env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'demo-acac.firebaseapp.com',
      projectId: 'demo-acac',
      storageBucket: env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'demo-acac.appspot.com',
      messagingSenderId: env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '000000000000',
      appId: env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:000000000000:web:demo',
    }
  : {
      apiKey: env.EXPO_PUBLIC_FIREBASE_API_KEY,
      authDomain: env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
      storageBucket: env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.EXPO_PUBLIC_FIREBASE_APP_ID,
    };

const isNew = getApps().length === 0;
const app = isNew ? initializeApp(config) : getApp();

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, FUNCTIONS_REGION);

if (useEmulators && isNew) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}
