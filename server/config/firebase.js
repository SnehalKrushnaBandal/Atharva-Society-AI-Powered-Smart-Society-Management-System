const { initializeApp, getApps, getApp, cert } = require("firebase-admin/app");
const { getMessaging } = require("firebase-admin/messaging");
const fs = require("fs");
const path = require("path");

let firebaseAdmin = null;
let lastInitError = null;
let hasWarnedNotConfigured = false;

function initFirebase() {
  if (firebaseAdmin) {
    return firebaseAdmin;
  }

  // If already initialized by another module or prior call
  if (getApps().length > 0) {
    firebaseAdmin = getApp();
    if (!firebaseAdmin.messaging) {
      firebaseAdmin.messaging = () => getMessaging(firebaseAdmin);
    }
    lastInitError = null;
    return firebaseAdmin;
  }

  const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  let privateKey = process.env.FIREBASE_PRIVATE_KEY;

  const hasFileConfig = Boolean(serviceAccountPath);
  const hasEnvConfig = Boolean(projectId && clientEmail && privateKey);

  if (!hasFileConfig && !hasEnvConfig) {
    lastInitError = null;
    if (!hasWarnedNotConfigured) {
      console.warn("Firebase Admin credentials not configured; push notifications will be skipped.");
      hasWarnedNotConfigured = true;
    }
    return null;
  }

  try {
    if (hasFileConfig) {
      const resolvedPath = path.resolve(serviceAccountPath);
      if (!fs.existsSync(resolvedPath)) {
        throw new Error(`Service account file not found at: ${serviceAccountPath}`);
      }
      const serviceAccount = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
      firebaseAdmin = initializeApp({
        credential: cert(serviceAccount),
      });
      firebaseAdmin.messaging = () => getMessaging(firebaseAdmin);
      lastInitError = null;
      console.log("Firebase Admin initialized successfully using service account file.");
      return firebaseAdmin;
    }

    if (hasEnvConfig) {
      if (privateKey.includes("\\n")) {
        privateKey = privateKey.replace(/\\n/g, "\n");
      }

      firebaseAdmin = initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey,
          project_id: projectId,
          client_email: clientEmail,
          private_key: privateKey,
        }),
      });
      firebaseAdmin.messaging = () => getMessaging(firebaseAdmin);
      lastInitError = null;
      console.log("Firebase Admin initialized successfully using environment credentials.");
      return firebaseAdmin;
    }
  } catch (err) {
    console.error("Failed to initialize Firebase Admin:", err.message);
    lastInitError = err.message;
    firebaseAdmin = null;
    // Do not permanently cache null so initialization can be retried if config is fixed
    return null;
  }

  return null;
}

module.exports = {
  getFirebaseAdmin: initFirebase,
  getFirebaseInitError: () => lastInitError,
};
