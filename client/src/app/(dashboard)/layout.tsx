'use client';

import { useEffect, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useEmergency } from '@/hooks/useEmergency';
import Navbar from '@/components/layout/Navbar';
import Sidebar from '@/components/layout/Sidebar';
import EmergencyBanner from '@/components/dashboard/EmergencyBanner';
import { Toaster } from '@/components/ui/toaster';
import { useToast } from '@/hooks/use-toast';
import { AiAssistantWidget } from '@/components/dashboard';
import PushNotificationPrompt from '@/components/dashboard/PushNotificationPrompt';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { loading, user, isAuthenticated } = useAuth();
  const { activeEmergency, loading: emergencyLoading, resolveEmergency, resolveLoading } = useEmergency();
  const { toast } = useToast();

  // Redirect to login if not authenticated on protected routes (not the public homepage)
  useEffect(() => {
    if (!loading && !isAuthenticated && pathname !== '/') {
      router.push('/login');
    }
  }, [loading, isAuthenticated, pathname, router]);

  // Check if user can resolve emergency (manager or admin)
  const canResolve = user?.role === 'manager' || user?.role === 'admin';

  // Immediate foreground toast notification & vibration when an active emergency is detected
  const alertedEmergencyIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (activeEmergency && activeEmergency._id && activeEmergency._id !== alertedEmergencyIdRef.current) {
      alertedEmergencyIdRef.current = activeEmergency._id;
      toast({
        title: `🚨 EMERGENCY ALERT - Flat ${activeEmergency.flat_no}`,
        description: `Lift emergency reported in Flat ${activeEmergency.flat_no}. Immediate action required!`,
        variant: 'destructive',
      });
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate([400, 200, 400]);
      }
    } else if (!activeEmergency) {
      alertedEmergencyIdRef.current = null;
    }
  }, [activeEmergency, toast]);

  const handleResolve = async (id: string) => {
    try {
      await resolveEmergency(id);
      toast({
        title: 'Emergency Resolved',
        description: 'The emergency has been marked as resolved and all residents have been notified.',
      });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to resolve emergency',
        variant: 'destructive',
      });
    }
  };

  // Public homepage: render children without the dashboard shell
  if (pathname === '/' && !isAuthenticated && !loading) {
    return (
      <div className="min-h-screen bg-white">
        {children}
        <Toaster />
      </div>
    );
  }

  if (loading || !isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 rounded-full border-4 border-teal-100 border-t-teal-700 animate-spin mx-auto"></div>
          <p className="mt-4 text-slate-500 text-sm font-medium">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <div className="flex">
        <Sidebar />
        {/* Main content area with proper spacing for sidebar and mobile bottom nav */}
        <main className="flex-1 lg:ml-64 min-h-[calc(100vh-4rem)]">
          <div className="p-3 sm:p-4 lg:p-8 pb-24 lg:pb-8 max-w-7xl mx-auto">
            {/* Emergency Banner - shows globally when active */}
            {activeEmergency && (
              <div className="mb-6">
                <EmergencyBanner
                  emergency={activeEmergency}
                  loading={emergencyLoading}
                  onResolve={handleResolve}
                  canResolve={canResolve}
                  resolveLoading={resolveLoading}
                />
              </div>
            )}
            {/* Push notification prompt for eligible staff */}
            <PushNotificationPrompt />
            {children}
          </div>
        </main>
      </div>
      <Toaster />
      <AiAssistantWidget />
    </div>
  );
}
