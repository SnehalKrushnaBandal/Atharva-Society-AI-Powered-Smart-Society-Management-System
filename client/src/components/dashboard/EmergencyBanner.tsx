'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Emergency } from '@/hooks/useEmergency';
import { Siren, MapPin, Clock, X, Loader2 } from 'lucide-react';

interface EmergencyBannerProps {
  emergency?: Emergency | null;
  loading?: boolean;
  onResolve?: (id: string) => Promise<void>;
  canResolve?: boolean;
  resolveLoading?: boolean;
}

export default function EmergencyBanner({
  emergency,
  loading = false,
  onResolve,
  canResolve = false,
  resolveLoading = false,
}: EmergencyBannerProps) {
  const { user } = useAuth();
  const [timeAgo, setTimeAgo] = useState<string>('');
  const [isResolving, setIsResolving] = useState(false);

  const detailsHref = user?.role === 'watchman' ? '/watchman/emergency' : '/emergency';

  // Calculate time ago and update every minute
  useEffect(() => {
    if (!emergency) return;

    const calculateTimeAgo = () => {
      const now = new Date();
      const triggered = new Date(emergency.triggered_at);
      const diffInSeconds = Math.floor((now.getTime() - triggered.getTime()) / 1000);

      if (diffInSeconds < 60) {
        return 'Just now';
      } else if (diffInSeconds < 3600) {
        const minutes = Math.floor(diffInSeconds / 60);
        return `${minutes} min${minutes > 1 ? 's' : ''} ago`;
      } else if (diffInSeconds < 86400) {
        const hours = Math.floor(diffInSeconds / 3600);
        return `${hours} hour${hours > 1 ? 's' : ''} ago`;
      } else {
        const days = Math.floor(diffInSeconds / 86400);
        return `${days} day${days > 1 ? 's' : ''} ago`;
      }
    };

    setTimeAgo(calculateTimeAgo());

    const interval = setInterval(() => {
      setTimeAgo(calculateTimeAgo());
    }, 60000); // Update every minute

    return () => clearInterval(interval);
  }, [emergency]);

  const handleResolve = async () => {
    if (!emergency || !onResolve) return;
    setIsResolving(true);
    try {
      await onResolve(emergency._id);
    } finally {
      setIsResolving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-100 border border-gray-200 rounded-lg p-4 animate-pulse">
        <div className="h-6 bg-gray-200 rounded w-48"></div>
      </div>
    );
  }

  if (!emergency || emergency.status !== 'active') {
    return null;
  }

  return (
    <div className="relative overflow-hidden bg-gradient-to-r from-red-600 to-red-500 text-white rounded-lg shadow-lg">
      {/* Animated pulse background */}
      <div className="absolute inset-0 bg-red-400 animate-pulse opacity-30"></div>
      
      <div className="relative p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
          <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
            {/* Animated alert icon */}
            <div className="shrink-0">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-white/20 flex items-center justify-center animate-pulse">
                <Siren className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
              </div>
            </div>
            
            <div className="min-w-0">
              <h3 className="font-bold text-base sm:text-xl flex items-center gap-2">
                LIFT EMERGENCY
                <span className="relative flex h-2.5 w-2.5 sm:h-3 sm:w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 sm:h-3 sm:w-3 bg-white"></span>
                </span>
              </h3>
              <p className="text-red-100 text-xs sm:text-base mt-0.5 sm:mt-1 leading-snug">
                Someone is stuck in the lift! Immediate assistance required.
              </p>
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-2 text-xs sm:text-sm">
                <span className="bg-white/20 px-2 py-0.5 rounded font-medium">
                  Flat {emergency.flat_no || emergency.triggered_by?.flat_no}
                </span>
                <span className="text-red-200">
                  {timeAgo}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0 pt-1 sm:pt-0">
            <Button
              asChild
              variant="secondary"
              size="sm"
              className="bg-white text-red-600 hover:bg-red-50 w-full sm:w-auto justify-center font-bold text-xs"
            >
              <Link href={detailsHref}>
                View Details
              </Link>
            </Button>
            {canResolve && onResolve && (
              <Button
                size="sm"
                className="bg-red-800 hover:bg-red-900 text-white border border-red-400/50 w-full sm:w-auto justify-center font-bold text-xs"
                onClick={handleResolve}
                disabled={isResolving || resolveLoading}
              >
                {isResolving || resolveLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                    Resolving...
                  </>
                ) : (
                  'Mark Resolved'
                )}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Bottom progress bar animation */}
      <div className="h-1 bg-white/20">
        <div className="h-full bg-white/40 animate-[pulse_2s_ease-in-out_infinite] w-full origin-left"></div>
      </div>
    </div>
  );
}
