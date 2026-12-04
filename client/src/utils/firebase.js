import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  onAuthStateChanged
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCGmWz0c98PdifDwKrpkqyLqzkil6LGtWk',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'shantanu-3-patti.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'shantanu-3-patti',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'shantanu-3-patti.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '517003764253',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:517003764253:web:e37fc99b241d6f2cdb9cf4',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-CB4C0N1E83'
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

let app = null;
let auth = null;
let analytics = null;
let googleProvider = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });

  if (typeof window !== 'undefined') {
    isSupported()
      .then((supported) => {
        if (supported) {
          analytics = getAnalytics(app);
        }
      })
      .catch(() => {});
  }
}

export { app, auth, analytics, onAuthStateChanged };

export async function signInWithGoogle() {
  if (!auth || !googleProvider) {
    throw new Error('Firebase is not configured yet.');
  }
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    if (err.code === 'auth/popup-blocked') {
      return await signInWithRedirect(auth, googleProvider);
    }
    throw err;
  }
}

export async function signOutUser() {
  if (!auth) return;
  await signOut(auth);
}
