'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useEmergency } from '@/hooks/useEmergency';
import { useToast } from '@/hooks/use-toast';
import api from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SOCIETY_NAME } from '@/lib/constants';
import PublicHomePage from '@/components/home/PublicHomePage';
import {
  PaymentCard,
  ComplaintsWidget,
  AssetStatusWidget,
  EmergencyButton,
} from '@/components/dashboard';
import {
  AlertTriangle,
  Users,
  BarChart3,
  FileText,
  Settings,
  Activity,
  Calendar,
  Phone,
  Mail,
  MapPin,
  Shield,
  Zap,
  Building2,
  Clock,
} from 'lucide-react';

interface MaintenanceData {
  amount: number;
  dueDate: string;
  status: 'pending' | 'paid' | 'overdue' | 'partial';
  lateFeesApplied: number;
}

interface ComplaintsData {
  openCount: number;
  inProgressCount: number;
}

export default function DashboardPage() {
  const router = useRouter();
  const { user, isAuthenticated, loading } = useAuth();
  const { toast } = useToast();
  const { 
    activeEmergency, 
    triggerEmergency, 
    triggerLoading,
  } = useEmergency();

  const [maintenance, setMaintenance] = useState<MaintenanceData | null>(null);
  const [complaints, setComplaints] = useState<ComplaintsData>({ openCount: 0, inProgressCount: 0 });
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);
  const [dataLoading, setDataLoading] = useState(true);

  // Check if user is admin/manager
  const isAdmin = user && ['manager', 'admin'].includes(user.role);

  // Redirect watchman to their dedicated portal
  useEffect(() => {
    if (!loading && user?.role === 'watchman') {
      router.replace('/watchman');
    }
  }, [user, loading, router]);

  // Fetch live maintenance, complaints, and pending registrations data
  useEffect(() => {
    let isMounted = true;
    if (!isAuthenticated || !user || user.role === 'watchman') return;

    const fetchDashboardData = async () => {
      setDataLoading(true);
      try {
        const fetchPromises: Promise<any>[] = [
          api.get('/maintenance/current'),
          api.get('/complaints'),
        ];

        if (['manager', 'admin'].includes(user.role)) {
          fetchPromises.push(api.get('/users/pending-registrations'));
        }

        const results = await Promise.allSettled(fetchPromises);
        const mRes = results[0];
        const cRes = results[1];
        const pRes = results[2];

        if (isMounted) {
          // Maintenance data processing
          if (mRes.status === 'fulfilled' && mRes.value.data?.success && mRes.value.data?.data) {
            const m = mRes.value.data.data;
            setMaintenance({
              amount: m.amount || 1000,
              dueDate: m.due_date || new Date().toISOString(),
              status: m.status || 'pending',
              lateFeesApplied: m.late_fee || 0,
            });
          } else {
            setMaintenance(null);
          }

          // Complaints data processing
          if (cRes.status === 'fulfilled' && cRes.value.data?.success && Array.isArray(cRes.value.data?.data)) {
            const list = cRes.value.data.data;
            const openCount = list.filter((c: any) => c.status === 'open').length;
            const inProgressCount = list.filter((c: any) => c.status === 'in-progress').length;
            setComplaints({ openCount, inProgressCount });
          } else {
            setComplaints({ openCount: 0, inProgressCount: 0 });
          }

          // Pending registrations processing
          if (pRes && pRes.status === 'fulfilled' && pRes.value.data?.success && Array.isArray(pRes.value.data?.data)) {
            setPendingApprovalsCount(pRes.value.data.data.length);
          } else {
            setPendingApprovalsCount(0);
          }
        }
      } catch (err) {
        console.error('Failed to fetch live dashboard data:', err);
      } finally {
        if (isMounted) setDataLoading(false);
      }
    };

    fetchDashboardData();

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, user]);

  // Handle emergency trigger
  const handleTriggerEmergency = async (notes?: string) => {
    try {
      await triggerEmergency(notes);
      toast({
        title: 'Emergency Alert Sent',
        description: 'All residents and staff have been notified.',
      });
    } catch (error: any) {
      toast({
        title: 'Failed to send alert',
        description: error.message || 'Please try again',
        variant: 'destructive',
      });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="w-10 h-10 rounded-full border-4 border-teal-100 border-t-teal-700 animate-spin"></div>
      </div>
    );
  }

  // Render the public landing page for unauthenticated visitors
  if (!isAuthenticated || !user) {
    return <PublicHomePage />;
  }

  // Get current hour for greeting
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

  return (
    <div className="space-y-8">
      {/* Welcome Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {greeting}, {user?.name?.split(' ')[0]}
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm mt-1 flex items-center gap-1.5 font-medium">
            <MapPin className="w-3.5 h-3.5 text-teal-700" />
            Flat {user?.flat_no} • {SOCIETY_NAME}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Badge variant="outline" className="px-3 py-1.5 text-xs font-semibold bg-white border-slate-200 text-slate-700">
            <Calendar className="w-3.5 h-3.5 mr-1.5 text-slate-400" />
            {new Date().toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' })}
          </Badge>
          {isAdmin && (
            <Badge className="bg-amber-100 text-amber-800 border-amber-200 hover:bg-amber-100 px-3 py-1.5 text-xs font-bold">
              <Shield className="w-3.5 h-3.5 mr-1.5" />
              {user?.role === 'manager' ? 'Society Manager' : 'Admin'}
            </Badge>
          )}
        </div>
      </div>

      {/* Pending Approvals Manager Notification Banner */}
      {isAdmin && pendingApprovalsCount > 0 && (
        <Card className="border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50/70 shadow-sm rounded-2xl overflow-hidden">
          <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0 shadow-xs">
                <Clock className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-bold text-sm text-amber-950">
                    {pendingApprovalsCount} Resident Registration{pendingApprovalsCount > 1 ? 's' : ''} Pending Approval
                  </p>
                  <Badge className="bg-amber-500 hover:bg-amber-600 text-white text-[10px] px-1.5 py-0 font-bold">
                    Action Required
                  </Badge>
                </div>
                <p className="text-xs text-amber-800/80 mt-0.5">
                  Review applicant flat assignment and identity before granting portal access.
                </p>
              </div>
            </div>
            <Link href="/admin/users?tab=pending" className="w-full sm:w-auto shrink-0">
              <Button size="sm" className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-xs">
                Review Approvals ({pendingApprovalsCount})
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      {/* Quick Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Payment Card */}
        <PaymentCard
          amount={maintenance?.amount || 1000}
          dueDate={maintenance?.dueDate || new Date().toISOString()}
          status={maintenance?.status || 'pending'}
          lateFeesApplied={maintenance?.lateFeesApplied || 0}
          loading={dataLoading}
        />

        {/* Complaints Widget */}
        <ComplaintsWidget
          openCount={complaints.openCount}
          inProgressCount={complaints.inProgressCount}
          loading={dataLoading}
        />

        {/* Asset Status Widget */}
        <AssetStatusWidget
          isAdmin={isAdmin || false}
        />
      </div>

      {/* Two Column Section */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Emergency Section - Takes 3 columns */}
        <Card className="lg:col-span-3 overflow-hidden border border-slate-200 shadow-sm bg-gradient-to-br from-white to-slate-50 rounded-2xl">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="flex items-center gap-2.5 text-base font-bold text-slate-900">
              <div className="w-8 h-8 rounded-lg bg-red-50 border border-red-100 flex items-center justify-center">
                <AlertTriangle className="w-4 h-4 text-red-600" />
              </div>
              <span>Lift Emergency Trigger</span>
            </CardTitle>
            <p className="text-xs text-slate-500">
              Use only in case of actual emergency when someone is stuck in the lift
            </p>
          </CardHeader>
          <CardContent className="pt-4">
            <EmergencyButton
              onTrigger={handleTriggerEmergency}
              hasActiveEmergency={!!activeEmergency}
              userFlat={user?.flat_no || ''}
              triggerLoading={triggerLoading}
            />
          </CardContent>
        </Card>

        {/* Profile Card - Takes 2 columns */}
        <Card className="lg:col-span-2 border border-slate-200 shadow-sm rounded-2xl bg-white">
          <CardHeader className="pb-3 border-b border-slate-100">
            <CardTitle className="flex items-center gap-2.5 text-base font-bold text-slate-900">
              <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-700">
                <Activity className="w-4 h-4" />
              </div>
              <span>Resident Profile</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            {/* Profile Info */}
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-700 to-teal-900 flex items-center justify-center shrink-0 shadow-md">
                <span className="text-white font-extrabold text-sm">
                  {user?.name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                </span>
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-sm text-slate-900 truncate">{user?.name}</h3>
                <p className="text-xs text-teal-700 font-semibold capitalize">{user?.role}</p>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
              <div className="flex items-center gap-2.5 text-slate-600">
                <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{user?.email}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-600">
                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{user?.phone || 'Not provided'}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-600">
                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Flat {user?.flat_no} • Atharva Society</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Admin Quick Actions */}
      {isAdmin && (
        <Card className="border border-slate-800 shadow-md bg-slate-900 text-white rounded-2xl overflow-hidden">
          <CardHeader className="pb-3 border-b border-slate-800">
            <CardTitle className="flex items-center gap-2 text-base font-bold text-white">
              <Zap className="w-4 h-4 text-teal-400" />
              <span>Admin Quick Actions</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Link href={pendingApprovalsCount > 0 ? "/admin/users?tab=pending" : "/admin/users"}>
                <Button variant="secondary" className="w-full h-auto py-3.5 flex flex-col gap-2 bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 text-white rounded-xl relative">
                  {pendingApprovalsCount > 0 && (
                    <span className="absolute top-2 right-2 bg-amber-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full shadow-xs">
                      {pendingApprovalsCount}
                    </span>
                  )}
                  <Users className="w-5 h-5 text-teal-400" />
                  <span className="text-xs font-semibold">Manage Users</span>
                </Button>
              </Link>
              <Link href="/admin/payments">
                <Button variant="secondary" className="w-full h-auto py-3.5 flex flex-col gap-2 bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 text-white rounded-xl">
                  <BarChart3 className="w-5 h-5 text-teal-400" />
                  <span className="text-xs font-semibold">All Payments</span>
                </Button>
              </Link>
              <Link href="/admin/complaints">
                <Button variant="secondary" className="w-full h-auto py-3.5 flex flex-col gap-2 bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 text-white rounded-xl">
                  <FileText className="w-5 h-5 text-teal-400" />
                  <span className="text-xs font-semibold">All Complaints</span>
                </Button>
              </Link>
              <Link href="/admin/assets">
                <Button variant="secondary" className="w-full h-auto py-3.5 flex flex-col gap-2 bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 text-white rounded-xl">
                  <Settings className="w-5 h-5 text-teal-400" />
                  <span className="text-xs font-semibold">Manage Assets</span>
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
