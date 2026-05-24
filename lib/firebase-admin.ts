import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { env } from "@/lib/env";

let serviceAccount: object;
try {
  serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_KEY);
} catch {
  throw new Error(
    "FIREBASE_SERVICE_ACCOUNT_KEY is not valid JSON. Copy the full service account JSON from the Firebase console as a single line."
  );
}

const app = getApps().length
  ? getApps()[0]!
  : initializeApp({
      credential: cert(serviceAccount as Parameters<typeof cert>[0]),
      storageBucket: env.FIREBASE_STORAGE_BUCKET,
    });

export const db = getFirestore(app);
export const bucket = getStorage(app).bucket();
