/**
 * Notifications push (Firebase Cloud Messaging).
 * Renseignez les variables dans .env (préfixe VITE_) puis décommentez l'usage dans App.tsx.
 */
import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  getMessaging,
  getToken,
  onMessage,
  type Messaging,
} from "firebase/messaging";
import axios from "axios";
import { API_URL } from "./config";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyCLz-KO7qp8QCBgYUlqRWwT3KvICsGuSY4",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "linhostyle-a5b06.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "linhostyle-a5b06",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "linhostyle-a5b06.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "166918624066",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:166918624066:web:08f553256f1a25ea4d6edb",
};

export const isFirebaseConfigured =
  Boolean(firebaseConfig.apiKey) &&
  !firebaseConfig.apiKey.includes("YOUR_") &&
  Boolean(firebaseConfig.projectId);

let app: FirebaseApp | null = null;
let messaging: Messaging | null = null;

function getMessagingInstance(): Messaging | null {
  if (!isFirebaseConfigured) return null;
  if (!app) app = initializeApp(firebaseConfig);
  if (!messaging) messaging = getMessaging(app);
  return messaging;
}

export const requestForToken = async () => {
  const msg = getMessagingInstance();
  if (!msg) return null;

  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return null;

    const vapidKey =
      import.meta.env.VITE_FIREBASE_VAPID_KEY ||
      "BFjXJaYyFKzRzmy00c4rhIBDj9kxsdTQ40z-OvU8rZn6kwOqs3Vyu6UjxYI0eYSVWPsFqApW70P7rvAcf8RZxtE";
    if (!vapidKey) return null;

    let serviceWorkerRegistration: ServiceWorkerRegistration | undefined;
    if ("serviceWorker" in navigator) {
      serviceWorkerRegistration = await navigator.serviceWorker.register(
        "/firebase-messaging-sw.js",
        { scope: "/" }
      );
    }

    const token = await getToken(msg, { vapidKey, serviceWorkerRegistration });
    if (!token) return null;

    const accessToken = localStorage.getItem("access_token") || sessionStorage.getItem("access_token");
    if (accessToken) {
      await axios.post(
        `${API_URL}/auth/save-fcm-token`,
        { token },
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
    }
    return token;
  } catch (error) {
    console.error("Firebase FCM:", error);
    return null;
  }
};

export const onMessageListener = () =>
  new Promise((resolve, reject) => {
    const msg = getMessagingInstance();
    if (!msg) {
      reject(new Error("Firebase non configuré"));
      return;
    }
    onMessage(msg, (payload) => resolve(payload));
  });
