import { initializeApp, getApps, getApp } from 'firebase/app';
import { getMessaging, isSupported, Messaging } from 'firebase/messaging';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = (): boolean => {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID &&
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID
  );
};

export const getFirebaseApp = () => {
  if (!isFirebaseConfigured()) {
    return null;
  }
  return getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
};

export const getFirebaseMessaging = async (): Promise<Messaging | null> => {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const supported = await isSupported().catch((err) => {
      console.warn('[Firebase] isSupported check failed:', err?.message || err);
      return false;
    });

    if (!supported) {
      console.warn('[Firebase] Firebase Messaging isSupported() returned false.');
      return null;
    }

    const app = getFirebaseApp();
    if (!app) {
      console.warn('[Firebase] getFirebaseApp() returned null. Required environment variables missing.');
      return null;
    }

    return getMessaging(app);
  } catch (err: any) {
    console.error('[Firebase] Failed to initialize getFirebaseMessaging:', err?.message || err);
    return null;
  }
};
