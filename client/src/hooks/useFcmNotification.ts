'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { getToken, onMessage } from 'firebase/messaging';
import { getFirebaseMessaging, isFirebaseConfigured } from '@/lib/firebase';
import api from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';

export function useFcmNotification() {
  const { user, isAuthenticated } = useAuth();
  const { toast } = useToast();
  const [fcmToken, setFcmToken] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const [loading, setLoading] = useState<boolean>(false);
  const [isSecure, setIsSecure] = useState<boolean>(true);
  const registeredTokenRef = useRef<string | null>(null);

  // Check if current user is an authorized staff member (manager, admin, or watchman)
  const isStaff = user && ['manager', 'admin', 'watchman'].includes(user.role);

  // Check browser environment and sync notification permission
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const secure = window.isSecureContext ?? (
        window.location.protocol === 'https:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1'
      );
      setIsSecure(secure);

      const hasNotification = 'Notification' in window;
      const hasSW = 'serviceWorker' in navigator;

      console.log(`[FCM] Client Environment: isSecureContext=${secure}, hasNotification=${hasNotification}, hasServiceWorker=${hasSW}, currentPermission=${hasNotification ? Notification.permission : 'unsupported'}`);

      if (!secure && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
        console.warn(`[FCM] Insecure context (${window.location.origin}). Web Push notifications and Service Workers are disabled by the browser over plain HTTP.`);
        setPermission('unsupported');
      } else if (hasNotification && hasSW) {
        setPermission(Notification.permission);
      } else {
        setPermission('unsupported');
      }
    }
  }, []);

  // Register token with backend
  const registerTokenWithBackend = useCallback(async (token: string) => {
    if (!token || registeredTokenRef.current === token) return;
    try {
      await api.post('/notifications/fcm-token', {
        token,
        device_info: typeof navigator !== 'undefined' ? navigator.userAgent : 'Browser'
      });
      registeredTokenRef.current = token;
      const masked = token.length > 12 ? `${token.slice(0, 6)}...${token.slice(-6)}` : '***';
      console.log(`[FCM] Device token registered with backend successfully (${masked}).`);
      toast({
        title: '🔔 Emergency Alerts Active',
        description: 'This device is registered to receive instant lift emergency push alerts.',
      });
    } catch (err: any) {
      const errMsg = err?.response?.data?.message || err.message || 'Failed to register token';
      console.error('[FCM] Failed to register token with backend:', errMsg);
      toast({
        title: 'Push Alert Setup Notice',
        description: `Could not register device token with server: ${errMsg}`,
        variant: 'destructive',
      });
      throw err;
    }
  }, [toast]);

  // Request notification permission and retrieve token
  const requestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
      console.warn('[FCM] Push notifications not supported by this browser or context.');
      setPermission('unsupported');
      toast({
        title: 'Push Notifications Unsupported',
        description: 'Your browser or current connection does not support Web Push notifications.',
        variant: 'destructive',
      });
      return null;
    }

    if (!isFirebaseConfigured()) {
      console.warn('[FCM] Firebase is not configured with public client keys. Push notifications skipped.');
      toast({
        title: 'Push Alerts Not Configured',
        description: 'Firebase client credentials are not available.',
        variant: 'destructive',
      });
      return null;
    }

    try {
      setLoading(true);
      console.log('[FCM] Requesting notification permission from user...');
      const perm = await Notification.requestPermission();
      setPermission(perm);
      console.log('[FCM] Notification permission result:', perm);

      if (perm !== 'granted') {
        setLoading(false);
        toast({
          title: 'Permission Required',
          description: 'Please allow notification permission to receive lift emergency alerts.',
          variant: 'destructive',
        });
        return null;
      }

      console.log('[FCM] Registering service worker /firebase-messaging-sw.js...');
      const swRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
        scope: '/',
        updateViaCache: 'none'
      });
      // Force update check to ensure browser uses the latest worker script
      await swRegistration.update().catch(() => {});
      await navigator.serviceWorker.ready;
      console.log('[FCM] Service worker active and ready.');

      const messaging = await getFirebaseMessaging();
      if (!messaging) {
        console.warn('[FCM] Firebase messaging could not be initialized (isSupported returned false).');
        setLoading(false);
        toast({
          title: 'Push Initialization Issue',
          description: 'Firebase Messaging could not be initialized in this browser.',
          variant: 'destructive',
        });
        return null;
      }

      const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
      console.log('[FCM] Retrieving FCM registration token...');
      const currentToken = await getToken(messaging, {
        vapidKey,
        serviceWorkerRegistration: swRegistration
      });

      if (currentToken) {
        setFcmToken(currentToken);
        await registerTokenWithBackend(currentToken);
        setLoading(false);
        return currentToken;
      } else {
        console.warn('[FCM] No registration token received from FCM.');
        setLoading(false);
        toast({
          title: 'Token Generation Failed',
          description: 'Firebase did not return a valid push registration token.',
          variant: 'destructive',
        });
        return null;
      }
    } catch (error: any) {
      console.error('[FCM] Error acquiring FCM token:', error?.message || error);
      setLoading(false);
      toast({
        title: 'Push Setup Error',
        description: error?.message || 'Failed to complete push notification registration.',
        variant: 'destructive',
      });
      return null;
    }
  }, [registerTokenWithBackend, toast]);

  // Automatically initialize if already granted and authenticated staff
  useEffect(() => {
    if (!isAuthenticated || !isStaff) {
      console.log(`[FCM] Auto-init skipped: isAuthenticated=${isAuthenticated}, isStaff=${!!isStaff}, user.role=${user?.role || 'none'}`);
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      console.log('[FCM] Auto-init skipped: window or Notification API unavailable.');
      return;
    }

    const currentPermission = Notification.permission;
    console.log(`[FCM] Auto-init check: permission=${currentPermission}, hasFcmToken=${!!fcmToken}`);

    if (currentPermission === 'granted' && !fcmToken) {
      console.log('[FCM] Auto-init: permission already granted, attempting token retrieval...');
      requestNotificationPermission().then(token => {
        if (token) {
          console.log('[FCM] Auto-init: token retrieved and registered successfully.');
        } else {
          console.warn('[FCM] Auto-init: token retrieval returned null. Check browser console for errors.');
        }
      }).catch(err => {
        console.error('[FCM] Auto-init: unexpected error:', err?.message || err);
      });
    }
  }, [isAuthenticated, isStaff, fcmToken, requestNotificationPermission]);

  // Setup foreground message listener
  useEffect(() => {
    if (!isAuthenticated || !isStaff) return;

    let unsubscribe: (() => void) | undefined;

    const setupListener = async () => {
      try {
        const messaging = await getFirebaseMessaging();
        if (!messaging) return;

        console.log('[FCM] Listening for foreground push messages...');
        unsubscribe = onMessage(messaging, (payload) => {
          console.log('[FCM] Foreground push message received:', payload);
          const title = payload.notification?.title || payload.data?.title || '🚨 EMERGENCY ALERT';
          const body = payload.notification?.body || payload.data?.body || 'New lift emergency alert reported!';

          toast({
            title,
            description: body,
            variant: 'destructive',
          });

          // Play alert vibration if supported
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            navigator.vibrate([400, 200, 400]);
          }
        });
      } catch (err) {
        console.error('[FCM] Error setting up foreground message listener:', err);
      }
    };

    setupListener();

    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [isAuthenticated, isStaff, toast]);

  // Unregister token
  const unregisterToken = useCallback(async () => {
    if (!registeredTokenRef.current) return;
    try {
      await api.delete('/notifications/fcm-token', {
        data: { token: registeredTokenRef.current }
      });
      registeredTokenRef.current = null;
      setFcmToken(null);
    } catch (err: any) {
      console.error('[FCM] Error unregistering token:', err);
    }
  }, []);

  return {
    permission,
    fcmToken,
    loading,
    isStaff,
    isSecure,
    isSupported: permission !== 'unsupported',
    isConfigured: isFirebaseConfigured(),
    requestNotificationPermission,
    unregisterToken
  };
}
