import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Mail, RefreshCw, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { ApiError, apiFetch } from '../services/api';
import { GoogleSignInButton } from './GoogleSignInButton';
import { signInWithGoogle } from '../services/googleSignIn';
import { AppView, AuthUser, LanguageCode } from '../types/civicqueue';

interface CitizenAuthPagesProps {
  mode: 'register' | 'verify-otp' | 'login' | 'forgot-password';
  pendingEmail: string;
  onPendingEmailChange: (email: string) => void;
  onNavigate: (view: AppView) => void;
}

interface DevMailMessage {
  id: number;
  toEmail: string;
  subject: string;
  body: string;
  otpCode?: string;
  createdAt: string;
}

export const CitizenAuthPages: React.FC<CitizenAuthPagesProps> = ({
  mode,
  pendingEmail,
  onPendingEmailChange,
  onNavigate,
}) => {
  const { language, setLanguage, t } = useLanguage();
  const { setUser } = useAuth();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [age, setAge] = useState('28');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState(pendingEmail || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>(language);

  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [devMessages, setDevMessages] = useState<DevMailMessage[]>([]);

  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);

  useEffect(() => {
    setError(null);
    setInfo(null);
    setShowLoginPassword(false);
    setShowRegPassword(false);
    setShowRegConfirmPassword(false);
    setShowResetPassword(false);
    if (pendingEmail && !email) {
      setEmail(pendingEmail);
    }
  }, [mode, pendingEmail, email]);

  const loadDevMailbox = async (targetEmail: string) => {
    if (!targetEmail) return;
    try {
      const res = await apiFetch<{ messages: DevMailMessage[] }>(
        `/api/dev/mailbox?email=${encodeURIComponent(targetEmail)}`
      );
      setDevMessages(res.messages);
    } catch {
      setDevMessages([]);
    }
  };

  useEffect(() => {
    if (mode === 'verify-otp' || (mode === 'forgot-password' && resetStep === 'confirm')) {
      void loadDevMailbox(pendingEmail || email);
    }
  }, [mode, resetStep, pendingEmail, email]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          firstName,
          lastName,
          age: Number(age),
          mobile,
          email,
          password,
          confirmPassword,
          preferredLanguage,
        }),
      });
      setUser(res.user);
      if (res.user?.actorType === 'citizen') {
        setLanguage(res.user.preferred_language);
      }
      onNavigate('citizen-dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const targetEmail = pendingEmail || email;
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail, otp }),
      });
      setUser(res.user);
      if (res.user && res.user.actorType === 'citizen') {
        setLanguage(res.user.preferred_language);
      }
      onNavigate('citizen-dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'OTP verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    setError(null);
    setInfo(null);
    const targetEmail = pendingEmail || email;
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/resend-otp', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
      });
      setInfo(res.message);
      await loadDevMailbox(targetEmail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not resend OTP.');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setUser(res.user);
      if (res.user && res.user.actorType === 'citizen') {
        setLanguage(res.user.preferred_language);
      }
      onNavigate('citizen-dashboard');
    } catch (err) {
      if (err instanceof ApiError && err.data?.requiresVerification) {
        onPendingEmailChange(String(err.data.email || email));
        onNavigate('verify-otp');
      } else {
        setError(err instanceof ApiError ? err.message : 'Sign in failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const googleUser = await signInWithGoogle('citizen');
      setUser(googleUser);
      if (googleUser?.actorType === 'citizen') {
        setLanguage(googleUser.preferred_language);
      }
      onNavigate('citizen-dashboard');
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      onPendingEmailChange(email);
      setInfo(res.message);
      setResetStep('confirm');
      await loadDevMailbox(email);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email: pendingEmail || email, otp, newPassword }),
      });
      setInfo(res.message);
      setResetStep('request');
      setOtp('');
      onNavigate('login');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Password reset failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 py-10">
      <div className="bg-white border border-[#D3DFEE] rounded-xl p-6 sm:p-8 space-y-6">
        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-[#FCECEF] border border-[#EBC3CC] text-xs sm:text-sm text-[#8E243B] font-medium"
          >
            {error}
          </div>
        )}
        {info && (
          <div className="p-3.5 rounded-lg bg-[#E9F6F0] border border-[#C6E5D7] text-xs sm:text-sm text-[#165941] font-medium">
            {info}
          </div>
        )}

        {/* REGISTER */}
        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[#162B4D]">
                <UserCheck className="w-5 h-5" />
                <h1 className="font-display text-2xl font-bold text-[#1A2639]">
                  {t('auth.registerTitle')}
                </h1>
              </div>
              <p className="text-sm text-[#4A5B73]">{t('auth.registerSubtitle')}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="reg-fname" className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.firstName')}
                </label>
                <input
                  id="reg-fname"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                />
              </div>
              <div>
                <label htmlFor="reg-lname" className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.lastName')}
                </label>
                <input
                  id="reg-lname"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="reg-age" className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.age')}
                </label>
                <input
                  id="reg-age"
                  type="number"
                  min={16}
                  max={120}
                  required
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="reg-mobile" className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.mobile')}
                </label>
                <input
                  id="reg-mobile"
                  required
                  placeholder="+919845012345"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <label htmlFor="reg-email" className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.email')}
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                />
              </div>
              <div>
                <label htmlFor="reg-lang" className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.preferredLanguage')}
                </label>
                <select
                  id="reg-lang"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] rounded-md bg-[#FAFBFD] focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                >
                  <option value="en">English</option>
                  <option value="hi">हिन्दी</option>
                  <option value="kn">ಕನ್ನಡ</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="reg-pass" className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.password')}
                </label>
                <div className="relative">
                  <input
                    id="reg-pass"
                    type={showRegPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 pr-10 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((v) => !v)}
                    aria-label={showRegPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                    aria-pressed={showRegPassword}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-[#4A5B73] hover:text-[#162B4D]"
                  >
                    {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="reg-cpass" className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.confirmPassword')}
                </label>
                <div className="relative">
                  <input
                    id="reg-cpass"
                    type={showRegConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3 py-2 pr-10 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegConfirmPassword((v) => !v)}
                    aria-label={
                      showRegConfirmPassword ? t('auth.hidePassword') : t('auth.showPassword')
                    }
                    aria-pressed={showRegConfirmPassword}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-[#4A5B73] hover:text-[#162B4D]"
                  >
                    {showRegConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
            <p className="text-xs text-[#4A5B73]">{t('auth.passwordHint')}</p>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 text-sm font-semibold bg-[#162B4D] hover:bg-[#10203B] disabled:opacity-60 text-white rounded-md transition-colors"
            >
              {submitting ? 'Please wait...' : t('auth.registerSubmit')}
            </button>

            <div className="flex items-center gap-3 text-xs text-[#718096]">
              <span className="h-px flex-1 bg-[#D3DFEE]" />
              <span>{t('auth.orContinueWith')}</span>
              <span className="h-px flex-1 bg-[#D3DFEE]" />
            </div>
            <p className="text-center text-xs text-[#4A5B73]">
              {t('auth.googleExistingCitizenOnly')}
            </p>
            <GoogleSignInButton disabled={submitting} onClick={() => void handleGoogleLogin()} />

            <div className="text-center text-xs text-[#4A5B73] pt-2">
              {t('auth.alreadyHaveAccount')}{' '}
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="font-semibold text-[#162B4D] hover:underline"
              >
                {t('nav.login')}
              </button>
            </div>
          </form>
        )}

        {/* VERIFY OTP */}
        {mode === 'verify-otp' && (
          <div className="space-y-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[#165941]">
                <ShieldCheck className="w-5 h-5" />
                <h1 className="font-display text-2xl font-bold text-[#1A2639]">
                  {t('auth.otpTitle')}
                </h1>
              </div>
              <p className="text-sm text-[#4A5B73]">{t('auth.otpSubtitle')}</p>
            </div>

            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div>
                <label htmlFor="otp-email" className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.email')}
                </label>
                <input
                  id="otp-email"
                  type="email"
                  required
                  value={pendingEmail || email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    onPendingEmailChange(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] rounded-md bg-[#EBF2FC]/50"
                />
              </div>

              <div>
                <label htmlFor="otp-code" className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.otpLabel')}
                </label>
                <input
                  id="otp-code"
                  required
                  maxLength={6}
                  inputMode="numeric"
                  placeholder="123456"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  className="w-full px-3 py-2.5 text-lg font-mono tracking-widest border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                />
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 text-sm font-semibold bg-[#165941] hover:bg-[#0F4230] text-white rounded-md transition-colors"
                >
                  {t('auth.verifyOtpBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleResendOtp()}
                  className="px-4 py-2.5 text-xs font-semibold border border-[#D3DFEE] text-[#162B4D] bg-[#EBF2FC]/50 hover:bg-[#EBF2FC] rounded-md"
                >
                  {t('auth.resendOtpBtn')}
                </button>
              </div>
            </form>

            {/* Clearly Labelled Development Mailbox Inspector when SMTP is unconfigured */}
            {devMessages.length > 0 && (
              <div className="border border-[#EAD7A4] bg-[#FDF6E4] rounded-lg p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#5C410A]">
                    <Mail className="w-4 h-4" />
                    <span>{t('auth.devMailboxTitle')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadDevMailbox(pendingEmail || email)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5C410A] hover:underline"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Refresh
                  </button>
                </div>
                <p className="text-xs text-[#6B4E14]">{t('auth.devMailboxHint')}</p>
                <div className="space-y-2">
                  {devMessages.slice(0, 2).map((m) => (
                    <div
                      key={m.id}
                      className="bg-white border border-[#EAD7A4] rounded p-2.5 text-xs text-[#1A2639] space-y-1"
                    >
                      <div className="font-semibold text-[#1A2639]">{m.subject}</div>
                      <pre className="whitespace-pre-wrap font-sans text-xs text-[#4A5B73]">
                        {m.body}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* LOGIN */}
        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1">
              <h1 className="font-display text-2xl font-bold text-[#1A2639]">
                {t('auth.loginTitle')}
              </h1>
              <p className="text-sm text-[#4A5B73]">{t('auth.loginSubtitle')}</p>
            </div>

            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-[#1A2639] mb-1">
                {t('auth.email')}
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
              />
            </div>

            <div>
              <label htmlFor="login-pass" className="block text-xs font-semibold text-[#1A2639] mb-1">
                {t('auth.password')}
              </label>
              <div className="relative">
                <input
                  id="login-pass"
                  type={showLoginPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 pr-10 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((v) => !v)}
                  aria-label={showLoginPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  aria-pressed={showLoginPassword}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-[#4A5B73] hover:text-[#162B4D]"
                >
                  {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => onNavigate('forgot-password')}
                className="text-[#3B3766] font-semibold hover:underline"
              >
                {t('auth.forgotPassword')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="text-[#4A5B73] font-semibold hover:text-[#162B4D]"
              >
                {t('nav.register')}
              </button>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 text-sm font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md transition-colors"
            >
              {submitting ? 'Signing in...' : t('auth.loginSubmit')}
            </button>
            <div className="flex items-center gap-3 text-xs text-[#718096]">
              <span className="h-px flex-1 bg-[#D3DFEE]" />
              <span>{t('auth.orContinueWith')}</span>
              <span className="h-px flex-1 bg-[#D3DFEE]" />
            </div>
            <GoogleSignInButton disabled={submitting} onClick={() => void handleGoogleLogin()} />
          </form>
        )}

        {/* FORGOT / RESET PASSWORD */}
        {mode === 'forgot-password' && (
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[#3B3766]">
                <KeyRound className="w-5 h-5" />
                <h1 className="font-display text-2xl font-bold text-[#1A2639]">
                  {t('auth.resetTitle')}
                </h1>
              </div>
              <p className="text-sm text-[#4A5B73]">{t('auth.resetSubtitle')}</p>
            </div>

            {resetStep === 'request' ? (
              <form onSubmit={handleForgotRequest} className="space-y-4">
                <div>
                  <label htmlFor="reset-email" className="block text-xs font-semibold text-[#1A2639] mb-1">
                    {t('auth.email')}
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 text-sm font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md"
                >
                  {t('auth.sendResetOtp')}
                </button>
              </form>
            ) : (
              <form onSubmit={handleResetConfirm} className="space-y-4">
                <div>
                  <label htmlFor="reset-otp" className="block text-xs font-semibold text-[#1A2639] mb-1">
                    {t('auth.otpLabel')}
                  </label>
                  <input
                    id="reset-otp"
                    required
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="reset-newpass" className="block text-xs font-semibold text-[#1A2639] mb-1">
                    {t('auth.newPassword')}
                  </label>
                  <div className="relative">
                    <input
                      id="reset-newpass"
                      type={showResetPassword ? 'text' : 'password'}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3 py-2 pr-10 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword((v) => !v)}
                      aria-label={showResetPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      aria-pressed={showResetPassword}
                      className="absolute inset-y-0 right-0 px-3 flex items-center text-[#4A5B73] hover:text-[#162B4D]"
                    >
                      {showResetPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 text-sm font-semibold bg-[#165941] hover:bg-[#0F4230] text-white rounded-md"
                >
                  {t('auth.confirmReset')}
                </button>
              </form>
            )}

            {devMessages.length > 0 && resetStep === 'confirm' && (
              <div className="border border-[#EAD7A4] bg-[#FDF6E4] rounded-lg p-3 text-xs space-y-1">
                <div className="font-bold text-[#5C410A]">{t('auth.devMailboxTitle')}</div>
                <pre className="whitespace-pre-wrap font-sans text-[#1A2639]">
                  {devMessages[0].body}
                </pre>
              </div>
            )}

            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="text-xs font-semibold text-[#162B4D] hover:underline"
            >
              {t('auth.backToLogin')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
