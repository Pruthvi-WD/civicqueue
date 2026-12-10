import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

interface ServiceAccountConfig {
  project_id?: string;
  client_email?: string;
  private_key?: string;
}

function getServiceAccount(raw: string): {
  projectId: string;
  clientEmail: string;
  privateKey: string;
} {
  const parsed = JSON.parse(raw) as ServiceAccountConfig;
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is missing required service-account fields.');
  }
  return {
    projectId: parsed.project_id,
    clientEmail: parsed.client_email,
    privateKey: parsed.private_key,
  };
}

export function getFirebaseAdminAuth() {
  const appName = 'civicqueue-admin';
  const existing = getApps().find((app) => app.name === appName);
  if (existing) return getAuth(existing);

  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const serviceAccount = rawServiceAccount
    ? getServiceAccount(rawServiceAccount)
    : null;

  const credential = serviceAccount
    ? cert(serviceAccount)
    : applicationDefault();

  const app = initializeApp(
    {
      credential,
      ...(process.env.FIREBASE_PROJECT_ID
        ? { projectId: process.env.FIREBASE_PROJECT_ID }
        : serviceAccount?.projectId
          ? { projectId: serviceAccount.projectId }
          : {}),
    },
    appName
  );
  return getAuth(app);
}
