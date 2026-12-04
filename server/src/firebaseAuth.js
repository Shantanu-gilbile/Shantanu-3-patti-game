import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'shantanu.gilbile2003@gmail.com').trim().toLowerCase();

let initialized = false;
let firestoreAvailable = false;
let initError = null;

function parseServiceAccountFromEnv() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw && raw.trim()) {
    let trimmed = raw.trim();
    if (
      (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
      trimmed = trimmed.slice(1, -1).trim();
    }

    const jsonStr = trimmed.startsWith('{')
      ? trimmed
      : Buffer.from(trimmed, 'base64').toString('utf8');

    const parsed = JSON.parse(jsonStr);
    if (parsed.private_key && typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return parsed;
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    'shantanu-3-patti';

  if (clientEmail && privateKey) {
    return {
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n')
    };
  }

  return null;
}

export function initFirebaseAdmin() {
  if (initialized) return;

  try {
    if (getApps().length > 0) {
      initialized = true;
      return;
    }

    const serviceAccount = parseServiceAccountFromEnv();
    const projectId =
      process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      'shantanu-3-patti';

    if (serviceAccount) {
      initializeApp({
        credential: cert(serviceAccount),
        projectId: serviceAccount.project_id || projectId
      });
      firestoreAvailable = true;
      initialized = true;
      initError = null;
      console.log('🔥 Firebase Admin initialized with Service Account + Firestore (Persistent DB)');
    } else if (projectId) {
      initializeApp({ projectId });
      initialized = true;
      console.warn(
        `⚠️ Firebase Admin initialized in token-verify mode ONLY (projectId: ${projectId}). ` +
        'Set FIREBASE_SERVICE_ACCOUNT (or FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY) to persist coins across redeploys!'
      );
    } else {
      console.warn('⚠️ FIREBASE_PROJECT_ID not set on server. Google token verification will fail until configured.');
    }
  } catch (err) {
    initError = err.message;
    console.error('❌ Failed to initialize Firebase Admin:', err.message);
  }
}

export function hasFirestore() {
  return firestoreAvailable && getApps().length > 0;
}

export function getPersistenceStatus() {
  const firestore = hasFirestore();
  return {
    mode: firestore ? 'firestore' : 'ephemeral-local',
    firestore,
    initError
  };
}

export function getFirestoreDb() {
  if (!hasFirestore()) return null;
  return getFirestore();
}

export function isAdminEmail(email) {
  return Boolean(email && email.trim().toLowerCase() === ADMIN_EMAIL);
}

/**
 * Verifies a Firebase ID token sent by the client.
 * Returns { uid, email, name, photoURL, isAdmin }.
 */
export async function verifyFirebaseToken(idToken) {
  if (!initialized) {
    initFirebaseAdmin();
  }

  if (getApps().length === 0) {
    throw new Error('Server Firebase Auth is not configured (missing FIREBASE_PROJECT_ID).');
  }

  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Authentication required. Please sign in with Google.');
  }

  const decoded = await getAuth().verifyIdToken(idToken);
  const email = (decoded.email || '').toLowerCase();

  return {
    uid: decoded.uid,
    email,
    name: decoded.name || (email ? email.split('@')[0] : 'Player'),
    photoURL: decoded.picture || null,
    isAdmin: isAdminEmail(email)
  };
}
