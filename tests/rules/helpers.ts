import { initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve } from 'path';

export const PROJECT_ID = 'demo-acac';

export async function makeEnv(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(resolve(__dirname, '../../firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
    storage: {
      rules: readFileSync(resolve(__dirname, '../../storage.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 9199,
    },
  });
}

export const memberUser = (uid: string, extra: Record<string, unknown> = {}) => ({
  name: uid,
  searchName: uid,
  email: `${uid}@example.com`,
  role: 'member',
  photoPath: null,
  pendingPhotoPath: null,
  ...extra,
});
