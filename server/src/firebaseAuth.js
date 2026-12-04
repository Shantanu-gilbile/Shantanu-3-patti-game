import admin from 'firebase-admin';

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'shantanu.gilbile2003@gmail.com').trim().toLowerCase();

let initialized = false;
let firestoreAvailable = false;

export function initFirebaseAdmin() {
  if (initialized) return;

  try {
    if (admin.apps.length > 0) {
      initialized = true;
      return;
    }

    const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
    const projectId =
      process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      'shantanu-3-patti';

    if (rawServiceAccount) {
      const jsonStr = rawServiceAccount.trim().startsWith('{')
        ? rawServiceAccount
        : Buffer.from(rawServiceAccount, 'base64').toString('utf8');
      const serviceAccount = JSON.parse(jsonStr);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: serviceAccount.project_id || projectId
      });
      firestoreAvailable = true;
      initialized = true;
      console.log('🔥 Firebase Admin initialized with Service Account + Firestore');
    } else if (projectId) {
      admin.initializeApp({ projectId });
      initialized = true;
      console.log(`🔥 Firebase Admin initialized in token-verify mode (projectId: ${projectId})`);
    } else {
      console.warn('⚠️ FIREBASE_PROJECT_ID not set on server. Google token verification will fail until configured.');
    }
  } catch (err) {
    console.error('❌ Failed to initialize Firebase Admin:', err.message);
  }
}

export function hasFirestore() {
  return firestoreAvailable && admin.apps.length > 0;
}

export function getFirestoreDb() {
  if (!hasFirestore()) return null;
  return admin.firestore();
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

  if (admin.apps.length === 0) {
    throw new Error('Server Firebase Auth is not configured (missing FIREBASE_PROJECT_ID).');
  }

  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Authentication required. Please sign in with Google.');
  }

  const decoded = await admin.auth().verifyIdToken(idToken);
  const email = (decoded.email || '').toLowerCase();

  return {
    uid: decoded.uid,
    email,
    name: decoded.name || (email ? email.split('@')[0] : 'Player'),
    photoURL: decoded.picture || null,
    isAdmin: isAdminEmail(email)
  };
}
