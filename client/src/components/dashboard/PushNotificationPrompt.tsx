'use client';

import React, { useState } from 'react';
import { useFcmNotification } from '@/hooks/useFcmNotification';
import { Bell, AlertTriangle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function PushNotificationPrompt() {
  const { permission, fcmToken, isStaff, isConfigured, isSecure, requestNotificationPermission, loading } = useFcmNotification();
  const [dismissed, setDismissed] = useState(false);

  if (!isStaff || dismissed) {
    return null;
  }

  // If already successfully registered with an active FCM token, hide the prompt
  if (fcmToken) {
    return null;
  }

  // If accessed over plain HTTP on LAN, modern browsers disable Service Workers and Push notifications
  if (!isSecure) {
    return (
      <div className="mb-4 bg-amber-50 border border-amber-200 rounded-lg p-3 text-slate-800 flex items-center justify-between gap-3 shadow-sm text-xs sm:text-sm">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-amber-100 rounded-full text-amber-800 flex-shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <span className="font-semibold text-amber-900">Mobile Push Notice: </span>
            <span>
              Web Push requires a Secure Context (HTTPS). Browser disabled push on plain HTTP ({typeof window !== 'undefined' ? window.location.host : 'LAN'}).
            </span>
          </div>
        </div>
        <button
          onClick={() => setDismissed(true)}
          className="text-slate-400 hover:text-slate-600 p-1 flex-shrink-0"
          title="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // If notification permission is already allowed in Chrome but device token is not yet registered
  if (permission === 'granted' && !fcmToken) {
    return (
      <div className="mb-4 bg-teal-50 border border-teal-200 rounded-lg p-3 text-slate-800 flex items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-teal-100 rounded-full text-teal-700 flex-shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <div className="text-xs sm:text-sm">
            <span className="font-semibold text-teal-900">Push Notifications Permitted: </span>
            <span>Tap to complete device registration for lift emergency alerts.</span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button
            size="sm"
            className="bg-teal-700 hover:bg-teal-800 text-white text-xs h-8 px-3"
            onClick={() => requestNotificationPermission()}
            disabled={loading || !isConfigured}
          >
            {loading ? 'Registering...' : 'Register Device'}
          </Button>
          <button
            onClick={() => setDismissed(true)}
            className="text-slate-400 hover:text-slate-600 p-1"
            title="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // If notification permission is denied in Chrome settings
  if (permission === 'denied') {
    return (
      <div className="mb-4 bg-amber-50 border border-amber-200 rounded-lg p-3 text-slate-800 flex items-center justify-between gap-3 shadow-sm text-xs sm:text-sm">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-amber-100 rounded-full text-amber-800 flex-shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <span className="font-semibold text-amber-900">Push Notifications Blocked: </span>
            <span>Notifications are blocked in your browser settings. To receive lift emergency alerts, tap the site settings icon in your browser address bar and allow Notifications.</span>
          </div>
        </div>
        <button
          onClick={() => setDismissed(true)}
          className="text-slate-400 hover:text-slate-600 p-1 flex-shrink-0"
          title="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // Default state: permission not yet requested
  return (
    <div className="mb-4 bg-teal-50 border border-teal-200 rounded-lg p-3 text-slate-800 flex items-center justify-between gap-3 shadow-sm">
      <div className="flex items-center gap-2">
        <div className="p-2 bg-teal-100 rounded-full text-teal-700 flex-shrink-0">
          <Bell className="w-4 h-4" />
        </div>
        <div className="text-xs sm:text-sm">
          <span className="font-semibold text-teal-900">Enable Emergency Push Alerts: </span>
          <span>Receive instant mobile and desktop alerts when a lift emergency is triggered.</span>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <Button
          size="sm"
          className="bg-teal-700 hover:bg-teal-800 text-white text-xs h-8 px-3"
          onClick={() => requestNotificationPermission()}
          disabled={loading || !isConfigured}
        >
          {loading ? 'Enabling...' : 'Enable Alerts'}
        </Button>
        <button
          onClick={() => setDismissed(true)}
          className="text-slate-400 hover:text-slate-600 p-1"
          title="Dismiss"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
