'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import {
  Users,
  UserPlus,
  Shield,
  Crown,
  User,
  Search,
  Filter,
  Mail,
  Phone,
  MapPin,
  AlertCircle,
  CheckCircle,
  Trash2,
  Edit,
  RefreshCw,
  X,
  Eye,
  Copy,
  Key,
  Clock,
  Check,
} from 'lucide-react';

interface UserData {
  _id: string;
  name: string;
  email: string;
  phone: string;
  flat_no: string;
  role: 'manager' | 'admin' | 'resident' | 'watchman';
  resident_type?: 'owner' | 'tenant' | null;
  approval_status?: 'pending' | 'approved' | 'rejected';
  rejection_reason?: string;
  is_active: boolean;
  is_verified: boolean;
  is_email_verified?: boolean;
  is_phone_verified?: boolean;
  created_at?: string;
  createdAt?: string;
}

interface Pagination {
  current: number;
  pages: number;
  total: number;
  limit: number;
}

export default function AdminUsersPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<'members' | 'pending'>('members');
  const [users, setUsers] = useState<UserData[]>([]);
  const [pendingUsers, setPendingUsers] = useState<UserData[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [approveLoadingId, setApproveLoadingId] = useState<string | null>(null);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [userToReject, setUserToReject] = useState<UserData | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Dialog states
  const [selectedUser, setSelectedUser] = useState<UserData | null>(null);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [watchmanDialogOpen, setWatchmanDialogOpen] = useState(false);
  const [newRole, setNewRole] = useState<string>('');
  const [actionLoading, setActionLoading] = useState(false);

  // Watchman form
  const [watchmanForm, setWatchmanForm] = useState({
    name: '',
    email: '',
    phone: '',
  });

  // Created watchman credentials
  const [createdWatchman, setCreatedWatchman] = useState<{ name: string; email: string; password: string } | null>(null);
  const [credentialsDialogOpen, setCredentialsDialogOpen] = useState(false);

  const isManager = user?.role === 'manager';

  const fetchPendingUsers = useCallback(async () => {
    try {
      setPendingLoading(true);
      const res = await api.get('/users/pending-registrations');
      setPendingUsers(res.data.data || []);
    } catch {
      // Soft fail
    } finally {
      setPendingLoading(false);
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (roleFilter !== 'all') params.append('role', roleFilter);
      if (statusFilter !== 'all') params.append('is_active', statusFilter === 'active' ? 'true' : 'false');
      
      const response = await api.get(`/users?${params.toString()}`);
      setUsers(response.data.data);
      setPagination(response.data.pagination);
    } catch {
      toast({
        title: 'Error',
        description: 'Failed to fetch users',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [roleFilter, statusFilter, toast]);

  useEffect(() => {
    fetchUsers();
    fetchPendingUsers();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'pending') {
        setActiveTab('pending');
      }
    }
  }, [fetchUsers, fetchPendingUsers]);

  const getRoleInfo = (role: string, residentType?: 'owner' | 'tenant' | null) => {
    switch (role) {
      case 'manager':
        return { label: 'Manager', icon: Crown, color: 'bg-amber-100 text-amber-700 border-amber-200' };
      case 'admin':
        return { label: 'Admin', icon: Shield, color: 'bg-purple-100 text-purple-700 border-purple-200' };
      case 'watchman':
        return { label: 'Watchman', icon: Shield, color: 'bg-green-100 text-green-700 border-green-200' };
      default:
        if (residentType === 'tenant') {
          return { label: 'Resident (Tenant)', icon: User, color: 'bg-cyan-100 text-cyan-700 border-cyan-200' };
        }
        if (residentType === 'owner') {
          return { label: 'Resident (Owner)', icon: User, color: 'bg-blue-100 text-blue-700 border-blue-200' };
        }
        return { label: 'Resident', icon: User, color: 'bg-blue-100 text-blue-700 border-blue-200' };
    }
  };

  const filteredUsers = users.filter(u => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      u.name.toLowerCase().includes(query) ||
      u.email.toLowerCase().includes(query) ||
      u.flat_no?.toLowerCase().includes(query) ||
      u.phone?.includes(query)
    );
  });

  const handleUpdateRole = async () => {
    if (!selectedUser || !newRole) return;
    
    try {
      setActionLoading(true);
      await api.put(`/users/${selectedUser._id}/role`, { role: newRole });
      toast({
        title: 'Role Updated',
        description: `${selectedUser.name}'s role has been updated to ${newRole}`,
      });
      setRoleDialogOpen(false);
      setSelectedUser(null);
      setNewRole('');
      fetchUsers();
    } catch (err) {
      const error = err as { response?: { data?: { message?: string } } };
      toast({
        title: 'Error',
        description: error.response?.data?.message || 'Failed to update role',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeactivateUser = async () => {
    if (!selectedUser) return;
    
    try {
      setActionLoading(true);
      await api.delete(`/users/${selectedUser._id}`);
      toast({
        title: 'User Deactivated',
        description: `${selectedUser.name}'s account has been deactivated`,
      });
      setDeleteDialogOpen(false);
      setSelectedUser(null);
      fetchUsers();
    } catch (err) {
      const error = err as { response?: { data?: { message?: string } } };
      toast({
        title: 'Error',
        description: error.response?.data?.message || 'Failed to deactivate user',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateWatchman = async () => {
    if (!watchmanForm.name || !watchmanForm.email || !watchmanForm.phone) {
      toast({
        title: 'Error',
        description: 'Please fill all fields',
        variant: 'destructive',
      });
      return;
    }
    
    try {
      setActionLoading(true);
      const response = await api.post('/users/watchman', watchmanForm);
      
      // Store the credentials and show in dialog
      setCreatedWatchman({
        name: response.data.data.user.name,
        email: response.data.data.user.email,
        password: response.data.data.tempPassword,
      });
      
      setWatchmanDialogOpen(false);
      setWatchmanForm({ name: '', email: '', phone: '' });
      setCredentialsDialogOpen(true);
      fetchUsers();
    } catch (err) {
      const error = err as { response?: { data?: { message?: string } } };
      toast({
        title: 'Error',
        description: error.response?.data?.message || 'Failed to create watchman',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleApproveRegistration = async (targetUser: UserData) => {
    try {
      setApproveLoadingId(targetUser._id);
      const res = await api.put(`/users/${targetUser._id}/approve`);
      toast({
        title: 'Registration Approved',
        description: res.data.message || `Account for ${targetUser.name} has been approved.`,
      });
      fetchPendingUsers();
      fetchUsers();
    } catch (err: any) {
      toast({
        title: 'Approval Failed',
        description: err.response?.data?.message || 'Failed to approve registration.',
        variant: 'destructive',
      });
    } finally {
      setApproveLoadingId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!userToReject) return;
    try {
      setActionLoading(true);
      const res = await api.put(`/users/${userToReject._id}/reject`, { reason: rejectReason });
      toast({
        title: 'Registration Rejected',
        description: res.data.message || `Registration for ${userToReject.name} has been rejected.`,
      });
      setRejectDialogOpen(false);
      setUserToReject(null);
      setRejectReason('');
      fetchPendingUsers();
      fetchUsers();
    } catch (err: any) {
      toast({
        title: 'Rejection Failed',
        description: err.response?.data?.message || 'Failed to reject registration.',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-7 h-7 text-blue-600" />
            Manage Users
          </h1>
          <p className="text-slate-500 mt-1">Review resident registrations & manage society members</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              fetchUsers();
              fetchPendingUsers();
            }}
            disabled={loading || pendingLoading}
          >
            <RefreshCw className={`w-4 h-4 mr-1 ${loading || pendingLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          {isManager && (
            <Button size="sm" onClick={() => setWatchmanDialogOpen(true)}>
              <UserPlus className="w-4 h-4 mr-1" />
              Add Watchman
            </Button>
          )}
        </div>
      </div>

      {/* Action Required Banner for Pending Approvals */}
      {pendingUsers.length > 0 && activeTab !== 'pending' && (
        <Alert className="border-amber-300 bg-amber-50 text-amber-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm rounded-xl py-3 px-4">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <AlertTitle className="text-xs font-bold text-amber-900">
                Action Required: {pendingUsers.length} Registration Request{pendingUsers.length > 1 ? 's' : ''} Pending
              </AlertTitle>
              <AlertDescription className="text-xs text-amber-800">
                Resident accounts require your verification of identity and flat details before they can access the portal.
              </AlertDescription>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => setActiveTab('pending')}
            className="h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 self-end sm:self-center shadow-xs"
          >
            Review Pending ({pendingUsers.length})
          </Button>
        </Alert>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
                <Users className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900">{pagination?.total || 0}</p>
                <p className="text-xs text-slate-500">Total Users</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card
          className={`border-0 shadow-sm cursor-pointer transition-colors ${
            pendingUsers.length > 0 ? 'bg-amber-50/60 ring-1 ring-amber-300' : ''
          }`}
          onClick={() => setActiveTab('pending')}
        >
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center">
                <Clock className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-2xl font-bold text-amber-900">{pendingUsers.length}</p>
                  {pendingUsers.length > 0 && (
                    <span className="text-[10px] bg-amber-200 text-amber-900 font-bold px-1.5 py-0.5 rounded-full">
                      New
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 font-medium">Pending Approvals</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
                <CheckCircle className="w-5 h-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900">{users.filter(u => u.is_active).length}</p>
                <p className="text-xs text-slate-500">Active</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center">
                <Shield className="w-5 h-5 text-purple-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-900">{users.filter(u => u.role === 'admin').length}</p>
                <p className="text-xs text-slate-500">Admins</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200 gap-1 sm:gap-2 overflow-x-auto scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveTab('members')}
          className={`py-2.5 px-3 sm:px-4 font-semibold text-xs sm:text-sm border-b-2 transition-colors flex items-center gap-1.5 sm:gap-2 shrink-0 ${
            activeTab === 'members'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <Users className="w-4 h-4" />
          Active Members ({pagination?.total || users.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`py-2.5 px-3 sm:px-4 font-semibold text-xs sm:text-sm border-b-2 transition-colors flex items-center gap-1.5 sm:gap-2 shrink-0 ${
            activeTab === 'pending'
              ? 'border-amber-600 text-amber-600'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <Clock className="w-4 h-4" />
          Pending Approvals
          {pendingUsers.length > 0 && (
            <Badge className="bg-amber-500 hover:bg-amber-600 text-white text-xs px-2 py-0.2 rounded-full">
              {pendingUsers.length}
            </Badge>
          )}
        </button>
      </div>

      {activeTab === 'pending' ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="p-0">
            {pendingLoading ? (
              <div className="flex items-center justify-center py-16">
                <RefreshCw className="w-6 h-6 animate-spin text-amber-600" />
              </div>
            ) : pendingUsers.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-slate-500">
                <CheckCircle className="w-12 h-12 mb-3 text-emerald-400 opacity-80" />
                <p className="font-semibold text-slate-800">All caught up!</p>
                <p className="text-xs text-slate-500 mt-1">There are no pending registrations requiring review.</p>
              </div>
            ) : (
              <>
                {/* Desktop View: Full Data Table */}
                <div className="hidden md:block overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Applicant</TableHead>
                        <TableHead>Contact (SMS to Verify)</TableHead>
                        <TableHead>Flat & Role</TableHead>
                        <TableHead>Applied Date</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pendingUsers.map((u) => (
                        <TableRow key={u._id}>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-sm shrink-0">
                                {u.name?.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
                              </div>
                              <div>
                                <p className="font-semibold text-slate-900">{u.name}</p>
                                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                                  <Mail className="w-3 h-3 text-emerald-600 shrink-0" />
                                  <span>{u.email}</span>
                                  <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200 py-0 px-1.5 font-medium">
                                    Email Verified
                                  </Badge>
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
                                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                {u.phone}
                              </div>
                              <span className="text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full inline-block">
                                Manager to Verify
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              {u.flat_no ? (
                                <Badge variant="outline" className="bg-slate-50 text-slate-800 font-semibold">
                                  <MapPin className="w-3 h-3 mr-1 text-slate-500" />
                                  Flat {u.flat_no}
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="bg-slate-50 text-slate-600">
                                  Security / Gate
                                </Badge>
                              )}
                              <p className="text-xs text-slate-500 capitalize">
                                {u.role === 'resident' ? `${u.resident_type || 'Resident'} Request` : u.role}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell>
                            <span className="text-xs text-slate-600">
                              {u.createdAt || u.created_at ? new Date(u.createdAt || u.created_at!).toLocaleDateString() : 'Recent'}
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                onClick={() => handleApproveRegistration(u)}
                                disabled={approveLoadingId === u._id}
                                className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs"
                              >
                                {approveLoadingId === u._id ? (
                                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <>
                                    <Check className="w-3.5 h-3.5 mr-1" /> Approve
                                  </>
                                )}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setUserToReject(u);
                                  setRejectReason('');
                                  setRejectDialogOpen(true);
                                }}
                                disabled={approveLoadingId === u._id}
                                className="h-8 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 text-xs font-semibold"
                              >
                                <X className="w-3.5 h-3.5 mr-1" /> Reject
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile View: High-Visibility Action Cards */}
                <div className="block md:hidden p-3 space-y-3">
                  {pendingUsers.map((u) => (
                    <div key={u._id} className="bg-white border border-amber-200/90 rounded-2xl p-4 space-y-3 shadow-xs">
                      {/* Applicant & Email */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-sm shrink-0 border border-amber-200">
                            {u.name?.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-slate-900 leading-tight break-words">{u.name}</p>
                            <p className="text-xs text-slate-500 break-all">{u.email}</p>
                          </div>
                        </div>
                        <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200 shrink-0 font-semibold py-0.5 px-2">
                          Email Verified
                        </Badge>
                      </div>

                      {/* Flat & Mobile Grid */}
                      <div className="grid grid-cols-2 gap-2 bg-slate-50/80 p-2.5 rounded-xl border border-slate-100 text-xs">
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Flat & Role</span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {u.flat_no ? (
                              <Badge variant="outline" className="bg-white text-slate-800 font-bold text-[11px] border-slate-200">
                                Flat {u.flat_no}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="bg-white text-slate-600 text-[11px]">
                                Security
                              </Badge>
                            )}
                            <span className="text-[11px] text-slate-600 font-semibold capitalize">
                              {u.role === 'resident' ? (u.resident_type || 'Resident') : u.role}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Mobile (Unverified SMS)</span>
                          <p className="font-bold text-slate-800 text-xs flex items-center gap-1">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                            {u.phone}
                          </p>
                          <span className="text-[9px] text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded-full border border-amber-200 font-semibold inline-block">
                            Verify with Resident
                          </span>
                        </div>
                      </div>

                      {/* Date & Note */}
                      <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                        <span>Applied: {u.createdAt || u.created_at ? new Date(u.createdAt || u.created_at!).toLocaleDateString() : 'Recent'}</span>
                        <span className="text-slate-500 font-medium">Status: Pending Approval</span>
                      </div>

                      {/* Touch-Friendly Action Buttons */}
                      <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-slate-100">
                        <Button
                          size="sm"
                          onClick={() => handleApproveRegistration(u)}
                          disabled={approveLoadingId === u._id}
                          className="h-10 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs"
                        >
                          {approveLoadingId === u._id ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <Check className="w-4 h-4 mr-1.5" /> Approve
                            </>
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setUserToReject(u);
                            setRejectReason('');
                            setRejectDialogOpen(true);
                          }}
                          disabled={approveLoadingId === u._id}
                          className="h-10 w-full border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 text-xs font-bold rounded-xl"
                        >
                          <X className="w-4 h-4 mr-1.5" /> Reject
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Filters */}
          <Card className="border-0 shadow-sm">
        <CardContent className="pt-4">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                placeholder="Search by name, email, flat, or phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex gap-2">
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="w-[140px]">
                  <Filter className="w-4 h-4 mr-1" />
                  <SelectValue placeholder="Role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  <SelectItem value="manager">Manager</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="resident">Resident</SelectItem>
                  <SelectItem value="watchman">Watchman</SelectItem>
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Users Table */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <RefreshCw className="w-6 h-6 animate-spin text-blue-600" />
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500">
              <Users className="w-12 h-12 mb-4 opacity-30" />
              <p>No users found</p>
            </div>
          ) : (
            <>
              {/* Desktop View: Full Data Table */}
              <div className="hidden md:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead>Flat</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredUsers.map((u) => {
                      const roleInfo = getRoleInfo(u.role, u.resident_type);
                      const RoleIcon = roleInfo.icon;
                      return (
                        <TableRow key={u._id}>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center flex-shrink-0">
                                <span className="text-white font-semibold text-sm">
                                  {u.name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                                </span>
                              </div>
                              <div>
                                <p className="font-medium text-slate-900">{u.name}</p>
                                <p className="text-xs text-slate-500">{u.email}</p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1 text-sm text-slate-600">
                              <Phone className="w-3.5 h-3.5" />
                              {u.phone || 'N/A'}
                            </div>
                          </TableCell>
                          <TableCell>
                            {u.flat_no ? (
                              <Badge variant="outline" className="bg-slate-50">
                                <MapPin className="w-3 h-3 mr-1" />
                                {u.flat_no}
                              </Badge>
                            ) : (
                              <span className="text-slate-400 text-sm">N/A</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={roleInfo.color}>
                              <RoleIcon className="w-3 h-3 mr-1" />
                              {roleInfo.label}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {u.is_active ? (
                              <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
                                <CheckCircle className="w-3 h-3 mr-1" />
                                Active
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">
                                <X className="w-3 h-3 mr-1" />
                                Inactive
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                  setSelectedUser(u);
                                  setViewDialogOpen(true);
                                }}
                              >
                                <Eye className="w-4 h-4" />
                              </Button>
                              {isManager && u.role !== 'manager' && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => {
                                      setSelectedUser(u);
                                      setNewRole(u.role);
                                      setRoleDialogOpen(true);
                                    }}
                                  >
                                    <Edit className="w-4 h-4" />
                                  </Button>
                                  {u.is_active && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="text-red-600 hover:text-red-700 hover:bg-red-50"
                                      onClick={() => {
                                        setSelectedUser(u);
                                        setDeleteDialogOpen(true);
                                      }}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </Button>
                                  )}
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile View: High-Visibility Member Cards */}
              <div className="block md:hidden p-3 space-y-3">
                {filteredUsers.map((u) => {
                  const roleInfo = getRoleInfo(u.role, u.resident_type);
                  const RoleIcon = roleInfo.icon;
                  return (
                    <div key={u._id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
                      {/* Header: Avatar, Name, Email, Status */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-500 to-blue-700 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-xs">
                            {u.name?.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-slate-900 leading-tight break-words">{u.name}</p>
                            <p className="text-xs text-slate-500 break-all">{u.email}</p>
                          </div>
                        </div>
                        <div className="shrink-0">
                          {u.is_active ? (
                            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold text-[11px] py-0.5 px-2">
                              <CheckCircle className="w-3 h-3 mr-1 inline" /> Active
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 font-semibold text-[11px] py-0.5 px-2">
                              <X className="w-3 h-3 mr-1 inline" /> Inactive
                            </Badge>
                          )}
                        </div>
                      </div>

                      {/* Details Grid: Flat & Role, Contact Number */}
                      <div className="grid grid-cols-2 gap-2 bg-slate-50/80 p-2.5 rounded-xl border border-slate-100 text-xs">
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Flat & Role</span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {u.flat_no ? (
                              <Badge variant="outline" className="bg-white text-slate-800 font-bold text-[11px] border-slate-200">
                                <MapPin className="w-3 h-3 mr-0.5 text-slate-500 inline" /> Flat {u.flat_no}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="bg-white text-slate-500 text-[11px] border-slate-200">
                                No Flat
                              </Badge>
                            )}
                            <Badge variant="outline" className={`text-[11px] py-0.5 px-2 font-semibold ${roleInfo.color}`}>
                              <RoleIcon className="w-3 h-3 mr-1 inline" />
                              {roleInfo.label}
                            </Badge>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Contact Number</span>
                          <p className="font-semibold text-slate-800 text-xs flex items-center gap-1.5 pt-0.5">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="break-all">{u.phone || 'N/A'}</span>
                          </p>
                        </div>
                      </div>

                      {/* Touch-Friendly Action Buttons */}
                      <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedUser(u);
                            setViewDialogOpen(true);
                          }}
                          className="flex-1 h-9 text-xs font-semibold rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1 text-slate-500" /> View Details
                        </Button>

                        {isManager && u.role !== 'manager' && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedUser(u);
                                setNewRole(u.role);
                                setRoleDialogOpen(true);
                              }}
                              className="flex-1 h-9 text-xs font-semibold rounded-xl border-blue-200 text-blue-700 hover:bg-blue-50"
                            >
                              <Edit className="w-3.5 h-3.5 mr-1" /> Edit Role
                            </Button>

                            {u.is_active && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setSelectedUser(u);
                                  setDeleteDialogOpen(true);
                                }}
                                className="h-9 px-3 text-xs font-semibold rounded-xl border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                                aria-label="Deactivate or delete user"
                                title="Deactivate or delete user"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>
      </>
      )}

      {/* Reject Registration Dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-red-600 flex items-center gap-2">
              <AlertCircle className="w-5 h-5" />
              Reject Registration
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to reject the registration request for{' '}
              <span className="font-semibold text-slate-900">{userToReject?.name}</span> (Flat {userToReject?.flat_no || 'N/A'})?
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Label htmlFor="reject-reason" className="text-xs text-slate-600">
              Reason for Rejection (Optional)
            </Label>
            <Input
              id="reject-reason"
              placeholder="e.g. Unverified residency, incorrect flat number, or duplicate request"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setRejectDialogOpen(false);
                setUserToReject(null);
                setRejectReason('');
              }}
              disabled={actionLoading}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmReject}
              disabled={actionLoading}
            >
              {actionLoading ? 'Rejecting...' : 'Confirm Rejection'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View User Dialog */}
      <Dialog open={viewDialogOpen} onOpenChange={setViewDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>User Details</DialogTitle>
          </DialogHeader>
          {selectedUser && (
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center">
                  <span className="text-white font-bold text-xl">
                    {selectedUser.name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                  </span>
                </div>
                <div>
                  <h3 className="font-semibold text-lg">{selectedUser.name}</h3>
                  <Badge variant="outline" className={getRoleInfo(selectedUser.role, selectedUser.resident_type).color}>
                    {getRoleInfo(selectedUser.role, selectedUser.resident_type).label}
                  </Badge>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-4 border-t">
                <div>
                  <p className="text-xs text-slate-500">Email</p>
                  <p className="text-sm font-medium flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    {selectedUser.email}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Phone</p>
                  <p className="text-sm font-medium flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {selectedUser.phone || 'N/A'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Flat No</p>
                  <p className="text-sm font-medium flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {selectedUser.flat_no || 'N/A'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Status</p>
                  <p className="text-sm font-medium">
                    {selectedUser.is_active ? (
                      <Badge variant="outline" className="bg-green-50 text-green-700">Active</Badge>
                    ) : (
                      <Badge variant="outline" className="bg-red-50 text-red-700">Inactive</Badge>
                    )}
                  </p>
                </div>
                {selectedUser.resident_type && (
                  <div>
                    <p className="text-xs text-slate-500">Resident Type</p>
                    <p className="text-sm font-medium capitalize">
                      {selectedUser.resident_type}
                    </p>
                  </div>
                )}
                <div className="col-span-2">
                  <p className="text-xs text-slate-500">Member Since</p>
                  <p className="text-sm font-medium">
                    {selectedUser.created_at
                      ? new Date(selectedUser.created_at).toLocaleDateString('en-IN', {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })
                      : 'N/A'}
                  </p>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Update Role Dialog */}
      <Dialog open={roleDialogOpen} onOpenChange={setRoleDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update User Role</DialogTitle>
            <DialogDescription>
              Change the role for {selectedUser?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Label>Select Role</Label>
            <Select value={newRole} onValueChange={setNewRole}>
              <SelectTrigger className="mt-2">
                <SelectValue placeholder="Select role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="resident">Resident</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleUpdateRole} disabled={actionLoading}>
              {actionLoading ? 'Updating...' : 'Update Role'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deactivate User Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-red-600 flex items-center gap-2">
              <AlertCircle className="w-5 h-5" />
              Deactivate User
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to deactivate {selectedUser?.name}? This will prevent them from accessing the system.
            </DialogDescription>
          </DialogHeader>
          <Alert className="bg-red-50 border-red-200">
            <AlertCircle className="h-4 w-4 text-red-600" />
            <AlertTitle className="text-red-800">Warning</AlertTitle>
            <AlertDescription className="text-red-700">
              This action can be reversed by a manager later.
            </AlertDescription>
          </Alert>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeactivateUser} disabled={actionLoading}>
              {actionLoading ? 'Deactivating...' : 'Deactivate User'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Watchman Dialog */}
      <Dialog open={watchmanDialogOpen} onOpenChange={setWatchmanDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Watchman Account</DialogTitle>
            <DialogDescription>
              Add a new watchman to the society. A temporary password will be generated.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>Name</Label>
              <Input
                placeholder="Enter watchman name"
                value={watchmanForm.name}
                onChange={(e) => setWatchmanForm({ ...watchmanForm, name: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                placeholder="Enter email address"
                value={watchmanForm.email}
                onChange={(e) => setWatchmanForm({ ...watchmanForm, email: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Phone</Label>
              <Input
                placeholder="Enter phone number"
                value={watchmanForm.phone}
                onChange={(e) => setWatchmanForm({ ...watchmanForm, phone: e.target.value })}
                className="mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWatchmanDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateWatchman} disabled={actionLoading}>
              {actionLoading ? 'Creating...' : 'Create Watchman'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Watchman Credentials Dialog */}
      <Dialog open={credentialsDialogOpen} onOpenChange={setCredentialsDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-green-600">
              <CheckCircle className="w-5 h-5" />
              Watchman Account Created
            </DialogTitle>
            <DialogDescription>
              Please save these credentials. The password cannot be retrieved later.
            </DialogDescription>
          </DialogHeader>
          {createdWatchman && (
            <div className="space-y-4 py-4">
              <Alert className="bg-amber-50 border-amber-200">
                <Key className="h-4 w-4 text-amber-600" />
                <AlertTitle className="text-amber-800">Important</AlertTitle>
                <AlertDescription className="text-amber-700">
                  Share these credentials with the watchman. They should change the password after first login.
                </AlertDescription>
              </Alert>
              
              <div className="space-y-3 p-4 bg-slate-50 rounded-lg">
                <div>
                  <Label className="text-xs text-slate-500">Name</Label>
                  <p className="font-medium text-slate-900">{createdWatchman.name}</p>
                </div>
                <div>
                  <Label className="text-xs text-slate-500">Email</Label>
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-slate-900 flex-1">{createdWatchman.email}</p>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => {
                        navigator.clipboard.writeText(createdWatchman.email);
                        toast({ title: 'Copied!', description: 'Email copied to clipboard' });
                      }}
                    >
                      <Copy className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
                <div>
                  <Label className="text-xs text-slate-500">Temporary Password</Label>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-2 bg-white border rounded font-mono text-lg font-bold text-blue-600">
                      {createdWatchman.password}
                    </code>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-10 w-10"
                      onClick={() => {
                        navigator.clipboard.writeText(createdWatchman.password);
                        toast({ title: 'Copied!', description: 'Password copied to clipboard' });
                      }}
                    >
                      <Copy className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              onClick={() => {
                setCredentialsDialogOpen(false);
                setCreatedWatchman(null);
              }}
              className="w-full"
            >
              I&apos;ve Saved the Credentials
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
