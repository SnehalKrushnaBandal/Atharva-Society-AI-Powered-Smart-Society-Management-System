/* eslint-disable no-undef */
// Service worker for Atharva Society Firebase Cloud Messaging web push notifications

// Import Firebase compat libraries (required for getToken() in the main thread)
importScripts('https://www.gstatic.com/firebasejs/13.0.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.0.0/firebase-messaging-compat.js');

// Initialize Firebase in the service worker context
// These values must match the client-side Firebase config
firebase.initializeApp({
  apiKey: 'AIzaSyCOqz96727kAiCZXji5VxUmJ4IzLAa-i1s',
  authDomain: 'atharva-society.firebaseapp.com',
  projectId: 'atharva-society',
  storageBucket: 'atharva-society.firebasestorage.app',
  messagingSenderId: '469576396610',
  appId: '1:469576396610:web:b966835c088572bde962db',
});

const messaging = firebase.messaging();

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Handle background push messages via Firebase's onBackgroundMessage
messaging.onBackgroundMessage((payload) => {
  console.log('[SW] Background push message received via Firebase:', payload);

  const notificationData = payload.notification || {};
  const customData = payload.data || {};

  const title = notificationData.title || customData.title || '🚨 EMERGENCY ALERT - Atharva Society';
  const body = notificationData.body || customData.body || 'Lift emergency reported. Immediate action required.';
  const targetUrl = customData.url || customData.click_action || '/emergency';
  const emergencyTag = customData.emergency_id ? `emergency-${customData.emergency_id}` : 'emergency-alert';

  const options = {
    body,
    icon: notificationData.icon || '/favicon.ico',
    badge: notificationData.badge || '/favicon.ico',
    tag: emergencyTag,
    renotify: true,
    requireInteraction: true,
    vibrate: [300, 100, 300, 100, 300],
    data: {
      url: targetUrl,
      emergency_id: customData.emergency_id
    }
  };

  return self.registration.showNotification(title, options);
});

// Fallback: handle raw push events not processed by Firebase messaging
self.addEventListener('push', (event) => {
  // Firebase's onBackgroundMessage handles FCM-originated pushes.
  // This listener catches any non-Firebase push events as a safety net.
  if (!event.data) {
    console.warn('[SW] Push event received without payload data.');
    return;
  }

  let payload = {};
  try {
    payload = event.data.json();
  } catch (err) {
    console.warn('[SW] Push event payload is not JSON, parsing as text:', err?.message);
    payload = {
      notification: {
        title: '🚨 EMERGENCY ALERT - Atharva Society',
        body: event.data.text()
      }
    };
  }

  // Skip if this looks like a Firebase message (already handled by onBackgroundMessage)
  if (payload.from || payload.fcmMessageId) {
    return;
  }

  const notificationData = payload.notification || {};
  const customData = payload.data || {};

  const title = notificationData.title || customData.title || '🚨 EMERGENCY ALERT - Atharva Society';
  const body = notificationData.body || customData.body || 'Lift emergency reported. Immediate action required.';
  const targetUrl = customData.url || customData.click_action || '/emergency';
  const emergencyTag = customData.emergency_id ? `emergency-${customData.emergency_id}` : 'emergency-alert';

  const options = {
    body,
    icon: notificationData.icon || '/favicon.ico',
    badge: notificationData.badge || '/favicon.ico',
    tag: emergencyTag,
    renotify: true,
    requireInteraction: true,
    vibrate: [300, 100, 300, 100, 300],
    data: {
      url: targetUrl,
      emergency_id: customData.emergency_id
    }
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
      .then(() => console.log('[SW] Push notification displayed successfully:', title))
      .catch(err => console.error('[SW] Failed to show push notification:', err))
  );
});

// Handle user clicking on the notification
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = (event.notification.data && event.notification.data.url) || '/emergency';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Focus existing window and navigate to the emergency details page if already open
      for (const client of clientList) {
        if ('focus' in client) {
          if ('navigate' in client) {
            client.navigate(targetUrl);
          }
          return client.focus();
        }
      }
      // If no window is open, open a new window
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
