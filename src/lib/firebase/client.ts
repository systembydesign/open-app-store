import {
  getApp,
  getApps,
  initializeApp,
  type FirebaseApp,
  type FirebaseOptions,
} from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import {
  connectFirestoreEmulator,
  getFirestore,
  type Firestore,
} from "firebase/firestore";
import {
  connectStorageEmulator,
  getStorage,
  type FirebaseStorage,
} from "firebase/storage";

const DEMO_PROJECT_ID = "demo-open-app-store";

export function shouldUseFirebaseEmulators(): boolean {
  return process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
}

export function isFirebaseClientConfigured(): boolean {
  if (shouldUseFirebaseEmulators()) {
    return true;
  }
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  );
}

function parseHostPort(
  value: string | undefined,
  fallbackHost: string,
  fallbackPort: number,
): { host: string; port: number } {
  if (!value) {
    return { host: fallbackHost, port: fallbackPort };
  }
  const [hostPart, portPart] = value.split(":");
  const port = Number(portPart);
  return {
    host: hostPart || fallbackHost,
    port: Number.isFinite(port) && port > 0 ? port : fallbackPort,
  };
}

function getClientConfig(): FirebaseOptions {
  const useEmulators = shouldUseFirebaseEmulators();
  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    (useEmulators ? DEMO_PROJECT_ID : undefined);

  return {
    apiKey:
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
      (useEmulators ? "demo-api-key" : undefined),
    authDomain:
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ||
      (projectId ? `${projectId}.firebaseapp.com` : undefined),
    projectId,
    storageBucket:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
      (projectId ? `${projectId}.firebasestorage.app` : undefined),
    messagingSenderId:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ||
      (useEmulators ? "000000000000" : undefined),
    appId:
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID ||
      (useEmulators ? "1:000000000000:web:0000000000000000000000" : undefined),
  };
}

let authEmulatorConnected = false;
let firestoreEmulatorConnected = false;
let storageEmulatorConnected = false;

export function getFirebaseApp(): FirebaseApp {
  if (getApps().length > 0) {
    return getApp();
  }
  return initializeApp(getClientConfig());
}

export function getFirebaseAuth(): Auth {
  const auth = getAuth(getFirebaseApp());
  if (shouldUseFirebaseEmulators() && !authEmulatorConnected) {
    const { host, port } = parseHostPort(
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST,
      "127.0.0.1",
      9099,
    );
    connectAuthEmulator(auth, `http://${host}:${port}`, {
      disableWarnings: true,
    });
    authEmulatorConnected = true;
  }
  return auth;
}

export function getFirebaseDb(): Firestore {
  const db = getFirestore(getFirebaseApp());
  if (shouldUseFirebaseEmulators() && !firestoreEmulatorConnected) {
    const { host, port } = parseHostPort(
      process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST,
      "127.0.0.1",
      8080,
    );
    connectFirestoreEmulator(db, host, port);
    firestoreEmulatorConnected = true;
  }
  return db;
}

export function getFirebaseStorage(): FirebaseStorage {
  const storage = getStorage(getFirebaseApp());
  if (shouldUseFirebaseEmulators() && !storageEmulatorConnected) {
    const { host, port } = parseHostPort(
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_HOST,
      "127.0.0.1",
      9199,
    );
    connectStorageEmulator(storage, host, port);
    storageEmulatorConnected = true;
  }
  return storage;
}
