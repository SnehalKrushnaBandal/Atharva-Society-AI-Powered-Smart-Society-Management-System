'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FLAT_NUMBERS, SOCIETY_NAME } from '@/lib/constants';
import {
  User,
  Mail,
  Lock,
  Phone,
  UserCheck,
  Loader2,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Check,
  AlertCircle,
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import api from '@/lib/api';

// Commonly used country codes
const COUNTRY_CODES = [
  { code: 'IN', dial_code: '+91', label: 'India (+91)' },
  { code: 'AE', dial_code: '+971', label: 'UAE (+971)' },
  { code: 'US', dial_code: '+1', label: 'USA (+1)' },
  { code: 'GB', dial_code: '+44', label: 'UK (+44)' },
  { code: 'CA', dial_code: '+1', label: 'Canada (+1)' },
  { code: 'SG', dial_code: '+65', label: 'Singapore (+65)' },
  { code: 'AU', dial_code: '+61', label: 'Australia (+61)' },
  { code: 'SA', dial_code: '+966', label: 'Saudi (+966)' },
  { code: 'QA', dial_code: '+974', label: 'Qatar (+974)' },
  { code: 'DE', dial_code: '+49', label: 'Germany (+49)' },
];

export default function RegisterPage() {
  const router = useRouter();
  const { isAuthenticated, loading: authLoading } = useAuth();

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    countryCode: '+91',
    phone: '',
    flat_no: '',
    category: 'owner', // 'owner' | 'tenant' | 'watchman'
  });

  const [touched, setTouched] = useState<Record<string, boolean>>({
    name: false,
    email: false,
    password: false,
    confirmPassword: false,
    phone: false,
    flat_no: false,
  });

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingManager, setCheckingManager] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Email verification state
  const [emailOtp, setEmailOtp] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [emailToken, setEmailToken] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  const [emailVerifying, setEmailVerifying] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailOtpError, setEmailOtpError] = useState('');
  const [emailOtpSuccess, setEmailOtpSuccess] = useState('');

  // 30-minute token expiry countdown (JWT expires in 30m after email verification)
  const [tokenExpirySeconds, setTokenExpirySeconds] = useState(0);

  // Email cooldown timer
  useEffect(() => {
    if (emailCooldown <= 0) return;
    const interval = setInterval(() => {
      setEmailCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [emailCooldown]);

  // Start 30-min countdown when email is verified; auto-invalidate on expiry
  useEffect(() => {
    if (!emailVerified) {
      setTokenExpirySeconds(0);
      return;
    }
    setTokenExpirySeconds(30 * 60); // 30 minutes
    const interval = setInterval(() => {
      setTokenExpirySeconds((prev) => {
        if (prev <= 1) {
          // Token expired — force re-verification
          setEmailVerified(false);
          setEmailToken('');
          setEmailSent(false);
          setEmailOtp('');
          setEmailOtpSuccess('');
          setEmailOtpError('Email verification has expired. Please verify your email again to continue.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [emailVerified]);

  // Check if manager exists, if not redirect to manager-setup
  useEffect(() => {
    const checkManager = async () => {
      try {
        const response = await api.get('/auth/manager-exists');
        if (!response.data.data?.exists) {
          router.push('/manager-setup');
        }
      } catch (err) {
        console.error('Error checking manager:', err);
      } finally {
        setCheckingManager(false);
      }
    };
    checkManager();
  }, [router]);

  // Redirect if already authenticated
  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      router.push('/');
    }
  }, [isAuthenticated, authLoading, router]);

  // Field change handler - resets verifications on field edits
  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setError('');

    // Invalidate email verification when email input changes
    if (field === 'email') {
      if (emailVerified || emailSent || emailToken || emailOtp) {
        setEmailVerified(false);
        setEmailSent(false);
        setEmailToken('');
        setEmailOtp('');
        setEmailOtpError('');
        setEmailOtpSuccess('');
      }
    }
  };

  // Field blur handler to activate validation only after user interaction
  const handleBlur = (field: string) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
  };

  // ── Password Validation Rules Breakdown ─────────────────────────
  const passwordCriteria = useMemo(() => {
    const pwd = formData.password;
    return {
      hasMinLength: pwd.length >= 8,
      hasUppercase: /[A-Z]/.test(pwd),
      hasLowercase: /[a-z]/.test(pwd),
      hasDigit: /[0-9]/.test(pwd),
      hasSpecial: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?~`]/.test(pwd),
      hasNoSpaces: !/\s/.test(pwd) && pwd.length > 0,
    };
  }, [formData.password]);

  const isPasswordValid = useMemo(() => {
    const { hasMinLength, hasUppercase, hasLowercase, hasDigit, hasSpecial, hasNoSpaces } = passwordCriteria;
    return hasMinLength && hasUppercase && hasLowercase && hasDigit && hasSpecial && hasNoSpaces;
  }, [passwordCriteria]);

  // ── Field-Specific Inline Error Messages ────────────────────────
  const errors = useMemo(() => {
    const errs: Record<string, string> = {};

    // 1. Name validation
    const trimmedName = formData.name.trim();
    if (touched.name) {
      if (!trimmedName) {
        errs.name = 'Full name is required.';
      } else if (!/[a-zA-Z]/.test(trimmedName)) {
        errs.name = 'Full name must contain at least one letter.';
      } else if (!/^[a-zA-Z\s.'-]+$/.test(trimmedName)) {
        errs.name = 'Name can only contain letters, spaces, hyphens, periods, or apostrophes.';
      } else if (trimmedName.length < 2) {
        errs.name = 'Full name must be at least 2 characters.';
      }
    }

    // 2. Email validation
    const trimmedEmail = formData.email.trim();
    if (touched.email) {
      if (!trimmedEmail) {
        errs.email = 'Email address is required.';
      } else if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmedEmail)) {
        errs.email = 'Please enter a valid email address (e.g. user@gmail.com).';
      }
    }

    // 3. Password validation
    if (touched.password) {
      if (!formData.password) {
        errs.password = 'Password is required.';
      } else if (/\s/.test(formData.password)) {
        errs.password = 'Password must not contain any spaces.';
      } else if (!isPasswordValid) {
        errs.password = 'Password must meet all requirements listed below.';
      }
    }

    // 4. Confirm Password validation
    if (touched.confirmPassword) {
      if (!formData.confirmPassword) {
        errs.confirmPassword = 'Please confirm your password.';
      } else if (formData.password !== formData.confirmPassword) {
        errs.confirmPassword = 'Passwords do not match.';
      }
    }

    // 5. Phone validation
    const rawPhone = formData.phone.trim();
    if (touched.phone) {
      if (!rawPhone) {
        errs.phone = 'Phone number is required.';
      } else if (formData.countryCode === '+91') {
        if (!/^\d+$/.test(rawPhone)) {
          errs.phone = 'Phone number can only contain digits.';
        } else if (rawPhone.length !== 10) {
          errs.phone = 'Please enter exactly 10 digits after +91.';
        } else if (!/^[6-9]/.test(rawPhone)) {
          errs.phone = 'Indian mobile numbers must start with 6, 7, 8, or 9.';
        } else if (/^(\d)\1{9}$/.test(rawPhone)) {
          errs.phone = 'Please enter a valid mobile number (repeated digits not allowed).';
        } else if (rawPhone === '1234567890' || rawPhone === '0123456789') {
          errs.phone = 'Please enter a valid, active mobile number.';
        }
      } else {
        if (!/^\d+$/.test(rawPhone)) {
          errs.phone = 'Phone number can only contain digits.';
        } else if (rawPhone.length < 7 || rawPhone.length > 15) {
          errs.phone = 'Phone number must be between 7 and 15 digits.';
        } else if (/^(\d)\1+$/.test(rawPhone)) {
          errs.phone = 'Please enter a valid phone number (repeated digits not allowed).';
        }
      }
    }

    // 6. Flat Number validation
    if (touched.flat_no && formData.category !== 'watchman') {
      if (!formData.flat_no) {
        errs.flat_no = 'Please select your flat number.';
      }
    }

    return errs;
  }, [formData, touched, isPasswordValid]);

  // ── Send Email OTP ───────────────────────────────────────────────
  const handleSendEmailOtp = async () => {
    const trimmedEmail = formData.email.trim();
    if (!trimmedEmail) {
      setEmailOtpError('Please enter your email address first.');
      return;
    }
    if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmedEmail)) {
      setEmailOtpError('Please enter a valid email address.');
      return;
    }

    setEmailSending(true);
    setEmailOtpError('');
    setEmailOtpSuccess('');

    try {
      const res = await api.post('/auth/send-registration-email-otp', {
        email: trimmedEmail,
        name: formData.name.trim(),
      });
      if (res.data.success) {
        setEmailSent(true);
        setEmailCooldown(60);
        setEmailOtpSuccess(res.data.message || 'OTP sent to your email.');
      } else {
        setEmailOtpError(res.data.message || 'Failed to send verification email.');
      }
    } catch (err: any) {
      setEmailOtpError(err.response?.data?.message || 'Failed to send OTP to email.');
    } finally {
      setEmailSending(false);
    }
  };

  // ── Verify Email OTP ─────────────────────────────────────────────
  const handleVerifyEmailOtp = async () => {
    const trimmedEmail = formData.email.trim();
    const cleanOtp = emailOtp.trim();

    if (!cleanOtp || cleanOtp.length !== 6) {
      setEmailOtpError('Please enter the 6-digit OTP code sent to your email.');
      return;
    }

    setEmailVerifying(true);
    setEmailOtpError('');
    setEmailOtpSuccess('');

    try {
      const res = await api.post('/auth/verify-registration-email-otp', {
        email: trimmedEmail,
        otp: cleanOtp,
      });

      if (res.data.success && res.data.email_verification_token) {
        setEmailVerified(true);
        setEmailToken(res.data.email_verification_token);
        setEmailOtpSuccess('Email verified successfully!');
        setEmailOtpError('');
      } else {
        setEmailOtpError(res.data.message || 'Invalid verification code.');
      }
    } catch (err: any) {
      setEmailOtpError(err.response?.data?.message || 'Invalid or expired OTP code.');
    } finally {
      setEmailVerifying(false);
    }
  };

  // ── Send Phone OTP (SMS) ─────────────────────────────────────────
  // Check if all fields are valid for submission
  const isFormValidToSubmit = useMemo(() => {
    const hasValidName = formData.name.trim().length >= 2;
    const hasValidFlat = formData.category === 'watchman' || !!formData.flat_no;
    const hasValidPasswords = isPasswordValid && formData.password === formData.confirmPassword;
    const rawPhone = formData.phone.trim();
    const hasValidPhone = formData.countryCode === '+91'
      ? /^[6-9]\d{9}$/.test(rawPhone) && !/^(\d)\1{9}$/.test(rawPhone) && rawPhone !== '1234567890' && rawPhone !== '0123456789'
      : rawPhone.length >= 7 && rawPhone.length <= 15;

    return (
      emailVerified &&
      !!emailToken &&
      hasValidName &&
      hasValidFlat &&
      hasValidPhone &&
      hasValidPasswords
    );
  }, [
    emailVerified,
    emailToken,
    formData.name,
    formData.flat_no,
    formData.phone,
    formData.countryCode,
    formData.category,
    formData.password,
    formData.confirmPassword,
    isPasswordValid,
  ]);

  // Form submission handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    setError('');
    setSuccess('');

    // Mark all fields as touched to trigger any remaining inline errors
    setTouched({
      name: true,
      email: true,
      password: true,
      confirmPassword: true,
      phone: true,
      flat_no: true,
    });

    const { name, email, password, confirmPassword, flat_no, phone, category, countryCode } = formData;
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const cleanPhone = phone.trim();

    // Check required fields
    if (!trimmedName || !trimmedEmail || !password || !confirmPassword || !cleanPhone) {
      setError('Please fill in all required fields marked with an asterisk (*).');
      return;
    }

    // Enforce email verification
    if (!emailVerified || !emailToken) {
      setError('Please verify your email address via OTP before completing registration.');
      return;
    }

    // Validate phone number format
    if (countryCode === '+91') {
      if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
        setError('Please enter a valid 10-digit Indian mobile number.');
        return;
      }
    } else {
      if (cleanPhone.length < 7 || cleanPhone.length > 15) {
        setError('Please enter a valid mobile number.');
        return;
      }
    }

    // Validate name
    if (!/[a-zA-Z]/.test(trimmedName) || !/^[a-zA-Z\s.'-]+$/.test(trimmedName) || trimmedName.length < 2) {
      setError('Please enter a valid full name (at least 2 letters, no numbers or special symbols).');
      return;
    }

    // Validate flat
    if (category !== 'watchman' && !flat_no) {
      setError('Please select a valid flat number.');
      return;
    }

    // Validate password
    if (!isPasswordValid) {
      setError('Password does not meet all security requirements.');
      return;
    }

    // Validate confirm password
    if (password !== confirmPassword) {
      setError('Passwords do not match. Please verify both password entries.');
      return;
    }

    setLoading(true);

    try {
      const payload = {
        name: trimmedName,
        email: trimmedEmail.toLowerCase(),
        password,
        phone: cleanPhone,
        country_code: countryCode,
        role: category === 'watchman' ? 'watchman' : 'resident',
        resident_type: category === 'watchman' ? null : category === 'tenant' ? 'tenant' : 'owner',
        flat_no: category === 'watchman' ? undefined : flat_no,
        email_verification_token: emailToken,
      };

      const response = await api.post('/auth/register', payload);

      if (response.data.success) {
        setSuccess('Registration submitted successfully! Your account is pending approval by the society manager. Redirecting to login...');
        setTimeout(() => {
          router.push('/login');
        }, 2500);
      } else {
        setError(response.data.message || 'Registration failed');
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Registration failed. Please check your details and try again.');
    } finally {
      setLoading(false);
    }
  };

  // Show loading while checking auth/manager status
  if (authLoading || checkingManager) {
    return (
      <Card className="border border-slate-200 shadow-md bg-white rounded-2xl overflow-hidden">
        <CardContent className="py-12">
          <div className="flex flex-col items-center justify-center gap-3">
            <div className="w-10 h-10 rounded-full border-4 border-teal-100 border-t-teal-700 animate-spin"></div>
            <p className="text-xs font-semibold text-slate-500">Initializing registration portal...</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border border-slate-200 shadow-md bg-white rounded-2xl overflow-hidden">
      <CardHeader className="space-y-2 pb-4 border-b border-slate-100 bg-slate-50/70 text-center">
        <div className="w-12 h-12 rounded-2xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 mx-auto">
          <UserCheck className="w-6 h-6" />
        </div>
        <CardTitle className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
          Create Community Account
        </CardTitle>
        <CardDescription className="text-slate-500 text-xs max-w-xs mx-auto">
          Join {SOCIETY_NAME} with verified email (Manager approval required)
        </CardDescription>
      </CardHeader>

      <form onSubmit={handleSubmit} noValidate>
        <CardContent className="space-y-4 pt-5">
          {error && (
            <Alert variant="destructive" className="border-red-200 bg-red-50 text-red-700 py-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 mr-2 shrink-0 inline" />
              <AlertDescription className="text-xs font-medium inline">{error}</AlertDescription>
            </Alert>
          )}

          {success && (
            <Alert className="border-emerald-200 bg-emerald-50 text-emerald-800 py-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 mr-2 shrink-0 inline" />
              <AlertDescription className="text-xs font-medium inline">{success}</AlertDescription>
            </Alert>
          )}

          {/* Role / Category in Society */}
          <div className="space-y-1.5">
            <Label htmlFor="category" className="text-slate-700 font-semibold text-xs">
              Your Role in Society *
            </Label>
            <Select
              value={formData.category}
              onValueChange={(value) => handleChange('category', value)}
              disabled={loading}
            >
              <SelectTrigger id="category" className="h-10 bg-slate-50/50 border-slate-200 text-sm">
                <SelectValue placeholder="Select role/category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="owner">🏠 Flat Owner (Resident Owner)</SelectItem>
                <SelectItem value="tenant">🔑 Tenant (Resident Tenant)</SelectItem>
                <SelectItem value="watchman">🛡️ Security / Watchman (Gate Staff)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Full Name */}
          <div className="space-y-1">
            <Label htmlFor="name" className="text-slate-700 font-semibold text-xs">
              Full Name *
            </Label>
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                id="name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="e.g. Rahul Patil"
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                onBlur={() => handleBlur('name')}
                disabled={loading}
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? 'name-error' : undefined}
                className={`pl-10 h-10 bg-slate-50/50 border-slate-200 focus:bg-white text-sm ${
                  errors.name ? 'border-red-400 focus:border-red-500 focus:ring-red-500' : 'focus:border-teal-600 focus:ring-teal-600'
                }`}
              />
            </div>
            {errors.name && (
              <p id="name-error" className="text-[11px] text-red-600 font-medium flex items-center gap-1 mt-1" role="alert">
                <AlertCircle className="w-3 h-3 shrink-0" />
                {errors.name}
              </p>
            )}
          </div>

          {/* Flat Number (if not watchman) */}
          {formData.category !== 'watchman' && (
            <div className="space-y-1">
              <Label htmlFor="flat_no" className="text-slate-700 font-semibold text-xs">
                Flat Number *
              </Label>
              <Select
                value={formData.flat_no}
                onValueChange={(value) => {
                  handleChange('flat_no', value);
                  handleBlur('flat_no');
                }}
                disabled={loading}
              >
                <SelectTrigger
                  id="flat_no"
                  aria-invalid={!!errors.flat_no}
                  className={`h-10 bg-slate-50/50 border-slate-200 text-sm ${errors.flat_no ? 'border-red-400' : ''}`}
                >
                  <SelectValue placeholder="Select your flat number" />
                </SelectTrigger>
                <SelectContent>
                  {FLAT_NUMBERS.map((flat) => (
                    <SelectItem key={flat} value={flat}>
                      Flat {flat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.flat_no && (
                <p id="flat_no-error" className="text-[11px] text-red-600 font-medium flex items-center gap-1 mt-1" role="alert">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.flat_no}
                </p>
              )}
            </div>
          )}

          {/* Email Address & Email OTP Verification Box */}
          <div className="space-y-1.5 p-3 rounded-xl border border-slate-200 bg-slate-50/40">
            <div className="flex items-center justify-between">
              <Label htmlFor="email" className="text-slate-700 font-semibold text-xs flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-teal-700" />
                Email Address *
              </Label>
              {emailVerified ? (
                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  <span className="inline-flex items-center gap-1 text-emerald-700 text-[11px] font-semibold bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Verified
                  </span>
                  {tokenExpirySeconds > 0 && (
                    <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full border ${
                      tokenExpirySeconds < 300
                        ? 'text-red-700 bg-red-50 border-red-200'
                        : 'text-slate-500 bg-slate-100 border-slate-200'
                    }`}>
                      {Math.floor(tokenExpirySeconds / 60)}:{String(tokenExpirySeconds % 60).padStart(2, '0')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEmailVerified(false);
                      setEmailToken('');
                      setEmailSent(false);
                      setEmailOtp('');
                    }}
                    className="text-[10px] text-slate-500 hover:text-teal-700 underline"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <span className="text-[11px] text-amber-700 font-medium flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-amber-600" /> Verification required
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="e.g. rahul@gmail.com"
                  value={formData.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  onBlur={() => handleBlur('email')}
                  disabled={loading || emailVerified}
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? 'email-error' : undefined}
                  className={`pl-10 h-10 bg-white border-slate-200 text-sm ${
                    emailVerified
                      ? 'border-emerald-300 bg-emerald-50/30 text-emerald-900 font-medium'
                      : errors.email
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-500'
                      : 'focus:border-teal-600 focus:ring-teal-600'
                  }`}
                />
              </div>

              {!emailVerified && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSendEmailOtp}
                  disabled={
                    emailSending ||
                    emailCooldown > 0 ||
                    !formData.email.trim() ||
                    !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(formData.email.trim())
                  }
                  className="h-10 px-3.5 text-xs font-semibold shrink-0 border-teal-300 text-teal-700 hover:bg-teal-50 hover:text-teal-800 disabled:border-slate-200 disabled:text-slate-400"
                >
                  {emailSending ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Sending...
                    </>
                  ) : emailCooldown > 0 ? (
                    `Resend (${emailCooldown}s)`
                  ) : emailSent ? (
                    'Resend OTP'
                  ) : (
                    'Send Email OTP'
                  )}
                </Button>
              )}
            </div>

            {errors.email && (
              <p id="email-error" className="text-[11px] text-red-600 font-medium flex items-center gap-1 mt-1" role="alert">
                <AlertCircle className="w-3 h-3 shrink-0" />
                {errors.email}
              </p>
            )}

            {/* Email OTP Input & Verification Row */}
            {emailSent && !emailVerified && (
              <div className="pt-2 border-t border-teal-100/80 mt-2 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5 text-teal-600" /> Enter 6-digit Email OTP:
                  </span>
                  <span className="text-[11px] text-slate-500">Check inbox & spam folder</span>
                </div>
                <div className="flex gap-2">
                  <Input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="6-digit OTP"
                    value={emailOtp}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setEmailOtp(val);
                      setEmailOtpError('');
                    }}
                    disabled={emailVerifying}
                    className="h-9 tracking-widest font-mono text-center text-sm bg-white border-teal-300 focus:border-teal-600 focus:ring-teal-600"
                  />
                  <Button
                    type="button"
                    onClick={handleVerifyEmailOtp}
                    disabled={emailVerifying || emailOtp.trim().length !== 6}
                    className="h-9 px-4 bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs shrink-0"
                  >
                    {emailVerifying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Verify Email'}
                  </Button>
                </div>
              </div>
            )}

            {/* Inline Email OTP Messages */}
            {emailOtpError && (
              <p className="text-[11px] text-red-600 font-medium flex items-center gap-1 mt-1 bg-red-50 p-1.5 rounded-md border border-red-200">
                <AlertCircle className="w-3 h-3 shrink-0 text-red-600" />
                {emailOtpError}
              </p>
            )}
            {emailOtpSuccess && !emailOtpError && (
              <p className="text-[11px] text-emerald-700 font-medium flex items-center gap-1 mt-1 bg-emerald-50 p-1.5 rounded-md border border-emerald-200">
                <CheckCircle2 className="w-3 h-3 shrink-0 text-emerald-600" />
                {emailOtpSuccess}
              </p>
            )}
          </div>

          {/* Mobile Number & SMS OTP Verification Box */}
          <div className="space-y-1.5 p-3 rounded-xl border border-slate-200 bg-slate-50/40">
            <div className="flex items-center justify-between">
              <Label htmlFor="phone" className="text-slate-700 font-semibold text-xs flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-teal-700" />
                Mobile Number *
              </Label>
              <span className="text-[11px] text-amber-700 font-medium flex items-center gap-1 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full">
                <ShieldCheck className="w-3 h-3 text-amber-600" /> Manager Approval Required
              </span>
            </div>

            <div className="flex gap-2">
              <Select
                value={formData.countryCode}
                onValueChange={(value) => handleChange('countryCode', value)}
                disabled={loading}
              >
                <SelectTrigger
                  aria-label="Country Code"
                  className="w-[110px] shrink-0 h-10 bg-white border-slate-200 text-xs px-2.5 font-medium"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COUNTRY_CODES.map((item) => (
                    <SelectItem key={item.code} value={item.dial_code} className="text-xs">
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="relative flex-1">
                <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <Input
                  id="phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel-national"
                  placeholder={formData.countryCode === '+91' ? '10-digit number' : 'Phone number'}
                  value={formData.phone}
                  onChange={(e) => {
                    const maxDigits = formData.countryCode === '+91' ? 10 : 15;
                    const sanitized = e.target.value.replace(/\D/g, '').slice(0, maxDigits);
                    handleChange('phone', sanitized);
                  }}
                  onBlur={() => handleBlur('phone')}
                  disabled={loading}
                  aria-invalid={!!errors.phone}
                  aria-describedby={errors.phone ? 'phone-error' : undefined}
                  className={`pl-10 h-10 bg-white border-slate-200 text-sm ${
                    errors.phone
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-500'
                      : 'focus:border-teal-600 focus:ring-teal-600'
                  }`}
                />
              </div>
            </div>

            {errors.phone ? (
              <p id="phone-error" className="text-[11px] text-red-600 font-medium flex items-center gap-1 mt-1" role="alert">
                <AlertCircle className="w-3 h-3 shrink-0" />
                {errors.phone}
              </p>
            ) : (
              <p className="text-[11px] text-slate-500 mt-1">
                Your mobile number and flat details will be reviewed and approved by the society manager.
              </p>
            )}
          </div>

          {/* Password & Confirm Password Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="password" className="text-slate-700 font-semibold text-xs">
                Password *
              </Label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Min 8 characters"
                  value={formData.password}
                  onChange={(e) => handleChange('password', e.target.value)}
                  onBlur={() => handleBlur('password')}
                  disabled={loading}
                  aria-invalid={!!errors.password}
                  aria-describedby={errors.password ? 'password-error' : undefined}
                  className={`pl-10 pr-10 h-10 bg-slate-50/50 border-slate-200 focus:bg-white text-sm ${
                    errors.password ? 'border-red-400 focus:border-red-500 focus:ring-red-500' : 'focus:border-teal-600 focus:ring-teal-600'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={loading}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none focus:text-slate-600 disabled:opacity-50 transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p id="password-error" className="text-[11px] text-red-600 font-medium flex items-center gap-1 mt-1" role="alert">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.password}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="confirmPassword" className="text-slate-700 font-semibold text-xs">
                Confirm Password *
              </Label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <Input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  value={formData.confirmPassword}
                  onChange={(e) => handleChange('confirmPassword', e.target.value)}
                  onBlur={() => handleBlur('confirmPassword')}
                  disabled={loading}
                  aria-invalid={!!errors.confirmPassword}
                  aria-describedby={errors.confirmPassword ? 'confirmPassword-error' : undefined}
                  className={`pl-10 pr-10 h-10 bg-slate-50/50 border-slate-200 focus:bg-white text-sm ${
                    errors.confirmPassword ? 'border-red-400 focus:border-red-500 focus:ring-red-500' : 'focus:border-teal-600 focus:ring-teal-600'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  disabled={loading}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  title={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none focus:text-slate-600 disabled:opacity-50 transition-colors"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {errors.confirmPassword && (
                <p id="confirmPassword-error" className="text-[11px] text-red-600 font-medium flex items-center gap-1 mt-1" role="alert">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.confirmPassword}
                </p>
              )}
            </div>
          </div>

          {/* Password Security Requirements Checklist */}
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 text-[11px]">
            <p className="font-semibold text-slate-700 text-xs">Password Requirements:</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-slate-600">
              <div className="flex items-center gap-1.5">
                {passwordCriteria.hasMinLength ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300 ml-1 mr-1 shrink-0" />
                )}
                <span className={passwordCriteria.hasMinLength ? 'text-emerald-700 font-medium' : ''}>
                  Minimum 8 characters
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {passwordCriteria.hasUppercase ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300 ml-1 mr-1 shrink-0" />
                )}
                <span className={passwordCriteria.hasUppercase ? 'text-emerald-700 font-medium' : ''}>
                  One uppercase letter (A–Z)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {passwordCriteria.hasLowercase ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300 ml-1 mr-1 shrink-0" />
                )}
                <span className={passwordCriteria.hasLowercase ? 'text-emerald-700 font-medium' : ''}>
                  One lowercase letter (a–z)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {passwordCriteria.hasDigit ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300 ml-1 mr-1 shrink-0" />
                )}
                <span className={passwordCriteria.hasDigit ? 'text-emerald-700 font-medium' : ''}>
                  At least one digit (0–9)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {passwordCriteria.hasSpecial ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300 ml-1 mr-1 shrink-0" />
                )}
                <span className={passwordCriteria.hasSpecial ? 'text-emerald-700 font-medium' : ''}>
                  One special char (@#$!%&*)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {passwordCriteria.hasNoSpaces ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300 ml-1 mr-1 shrink-0" />
                )}
                <span className={passwordCriteria.hasNoSpaces ? 'text-emerald-700 font-medium' : ''}>
                  No spaces allowed
                </span>
              </div>
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex flex-col space-y-3.5 pt-2 pb-6">
          {/* Pre-submit checklist — shows only when form is NOT ready to submit */}
          {!isFormValidToSubmit && (
            <div className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                Complete these steps to enable registration:
              </p>
              <ul className="space-y-1">
                {!emailVerified && (
                  <li className="text-[11px] text-amber-800 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                    Verify your email address via OTP
                  </li>
                )}
                {(!formData.name.trim() || formData.name.trim().length < 2) && (
                  <li className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                    Enter your full name
                  </li>
                )}
                {formData.category !== 'watchman' && !formData.flat_no && (
                  <li className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                    Select your flat number
                  </li>
                )}
                {(() => {
                  const rawPhone = formData.phone.trim();
                  const phoneOk = formData.countryCode === '+91'
                    ? /^[6-9]\d{9}$/.test(rawPhone) && !/^(\d)\1{9}$/.test(rawPhone)
                    : rawPhone.length >= 7 && rawPhone.length <= 15;
                  return !phoneOk ? (
                    <li className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                      Enter a valid mobile number
                    </li>
                  ) : null;
                })()}
                {!isPasswordValid && (
                  <li className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                    Set a password meeting all requirements
                  </li>
                )}
                {isPasswordValid && formData.password !== formData.confirmPassword && (
                  <li className="text-[11px] text-slate-500 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                    Confirm password must match
                  </li>
                )}
              </ul>
            </div>
          )}

          <Button
            type="submit"
            className="w-full h-11 bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-sm shadow-sm transition-all"
            disabled={loading || !isFormValidToSubmit}
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Submitting Registration...
              </>
            ) : (
              <>
                Submit Registration for Approval
                <ArrowRight className="w-4 h-4 ml-2" />
              </>
            )}
          </Button>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 w-full text-xs text-slate-600">
            <Link
              href="/"
              className="text-slate-500 hover:text-teal-700 inline-flex items-center gap-1 font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Website
            </Link>
            <p>
              Already have an account?{' '}
              <Link
                href="/login"
                className="text-teal-700 font-bold hover:text-teal-800 hover:underline"
              >
                Sign in here
              </Link>
            </p>
          </div>
        </CardFooter>
      </form>
    </Card>
  );
}
