import React, { useEffect, useState } from 'react';
import { Building2, Eye, EyeOff, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { ApiError, apiFetch } from '../services/api';
import { AppView, AuthUser } from '../types/civicqueue';
import { GoogleSignInButton } from './GoogleSignInButton';
import { signInWithGoogle } from '../services/googleSignIn';

interface PortalLoginPageProps {
  portalRole: 'admin' | 'staff';
  onNavigate: (view: AppView) => void;
}

export const PortalLoginPage: React.FC<PortalLoginPageProps> = ({ portalRole, onNavigate }) => {
  const { t } = useLanguage();
  const { setUser } = useAuth();
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [requiresPasscode, setRequiresPasscode] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isAdminPortal = portalRole === 'admin';

  useEffect(() => {
    apiFetch<{ initialized: boolean; requiresPasscode: boolean }>('/api/admin/bootstrap-status')
      .then((result) => {
        setInitialized(result.initialized);
        setRequiresPasscode(result.requiresPasscode);
      })
      .catch(() => setInitialized(true));
  }, []);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint = isAdminPortal ? '/api/admin/login' : '/api/staff/login';
      const result = await apiFetch<{ user: AuthUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setUser(result.user);
      onNavigate('admin-dashboard');
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const googleUser = await signInWithGoogle('staff', isAdminPortal ? 'admin' : 'staff');
      setUser(googleUser);
      onNavigate('admin-dashboard');
    } catch (requestError) {
      setError(
        requestError instanceof ApiError || requestError instanceof Error
          ? requestError.message
          : 'Google sign-in failed.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrap = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await apiFetch<{ user: AuthUser }>('/api/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password, passcode }),
      });
      setUser(result.user);
      onNavigate('admin-dashboard');
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Admin setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const alternatePortal: AppView = isAdminPortal ? 'staff-login' : 'admin-login';
  const title = isAdminPortal ? t('auth.adminPortalTitle') : t('auth.staffPortalTitle');
  const subtitle = isAdminPortal
    ? t('auth.adminPortalSubtitle')
    : t('auth.staffPortalSubtitle');
  const PortalIcon = isAdminPortal ? ShieldCheck : Users;

  return (
    <div className="mx-auto grid min-h-[calc(100vh-5rem)] w-full max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_0.9fr]">
      <section className="hidden min-h-[520px] flex-col justify-between rounded-xl bg-[#162B4D] p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <Building2 className="h-7 w-7 text-[#9FE3C8]" />
          <span className="font-display text-xl font-bold">CivicQueue</span>
        </div>
        <div className="max-w-md space-y-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#9FE3C8]">
            Davangere City Corporation
          </p>
          <h1 className="font-display text-4xl font-semibold leading-tight">{title}</h1>
          <p className="text-sm leading-relaxed text-[#CBD9EC]">{subtitle}</p>
        </div>
        <div className="border-t border-white/20 pt-4 text-xs text-[#AFC0D6]">
          Secure access for authorized municipal accounts
        </div>
      </section>

      <section className="mx-auto w-full max-w-md space-y-5">
        <div className="rounded-xl border border-[#D3DFEE] bg-white p-6 shadow-[0_16px_50px_rgba(22,43,77,0.10)] sm:p-8">
          <div className="mb-6 flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#E9F6F0] text-[#165941]">
              <PortalIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#1A2639]">
                {initialized === false && isAdminPortal ? t('auth.bootstrapTitle') : title}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-[#4A5B73]">
                {initialized === false && isAdminPortal ? t('auth.bootstrapSubtitle') : subtitle}
              </p>
            </div>
          </div>

          {error && (
            <div role="alert" className="mb-4 rounded-md border border-[#EBC3CC] bg-[#FFF2F3] p-3 text-sm text-[#8E3545]">
              {error}
            </div>
          )}

          {initialized === null ? (
            <p className="py-8 text-center text-sm text-[#4A5B73]">Checking portal status...</p>
          ) : !initialized && !isAdminPortal ? (
            <div className="space-y-4">
              <p className="rounded-md bg-[#EBF2FC] p-3 text-sm text-[#35506F]">
                {t('auth.staffCreatedByAdmin')}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('admin-login')}
                className="w-full rounded-md bg-[#162B4D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#10203B]"
              >
                {t('auth.adminPortalTitle')}
              </button>
            </div>
          ) : !initialized ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div>
                <label htmlFor="admin-name" className="mb-1 block text-xs font-semibold text-[#1A2639]">
                  {t('auth.fullName')}
                </label>
                <input
                  id="admin-name"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  className="w-full rounded-md border border-[#C2D4EC] bg-[#FAFBFD] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                />
              </div>
              <div>
                <label htmlFor="admin-email" className="mb-1 block text-xs font-semibold text-[#1A2639]">
                  {t('auth.email')}
                </label>
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-md border border-[#C2D4EC] bg-[#FAFBFD] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                />
              </div>
              <PasswordField
                id="admin-password"
                label={t('auth.password')}
                value={password}
                onChange={setPassword}
                visible={showPassword}
                onToggle={() => setShowPassword((visible) => !visible)}
                autoComplete="new-password"
              />
              {requiresPasscode && (
                <div>
                  <label htmlFor="admin-passcode" className="mb-1 block text-xs font-semibold text-[#1A2639]">
                    {t('auth.bootstrapPasscode')}
                  </label>
                  <input
                    id="admin-passcode"
                    type="password"
                    autoComplete="off"
                    required
                    value={passcode}
                    onChange={(event) => setPasscode(event.target.value)}
                    className="w-full rounded-md border border-[#C2D4EC] bg-[#FAFBFD] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-[#162B4D] px-4 py-3 text-sm font-semibold text-white hover:bg-[#10203B] disabled:opacity-60"
              >
                {submitting ? 'Setting up...' : t('auth.bootstrapSubmit')}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="portal-email" className="mb-1 block text-xs font-semibold text-[#1A2639]">
                  {t('auth.email')}
                </label>
                <input
                  id="portal-email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-md border border-[#C2D4EC] bg-[#FAFBFD] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
                />
              </div>
              <PasswordField
                id="portal-password"
                label={t('auth.password')}
                value={password}
                onChange={setPassword}
                visible={showPassword}
                onToggle={() => setShowPassword((visible) => !visible)}
                autoComplete="current-password"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-[#162B4D] px-4 py-3 text-sm font-semibold text-white hover:bg-[#10203B] disabled:opacity-60"
              >
                {submitting ? 'Signing in...' : t('auth.staffLoginBtn')}
              </button>
              <div className="flex items-center gap-3 text-xs text-[#4A5B73]">
                <span className="h-px flex-1 bg-[#D3DFEE]" />
                <span>{t('auth.orContinueWith')}</span>
                <span className="h-px flex-1 bg-[#D3DFEE]" />
              </div>
              <GoogleSignInButton disabled={submitting} onClick={() => void handleGoogleLogin()} />
            </form>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-sm">
          <button type="button" onClick={() => onNavigate('login')} className="font-medium text-[#162B4D] hover:underline">
            {t('auth.loginTitle')}
          </button>
          <button type="button" onClick={() => onNavigate(alternatePortal)} className="font-medium text-[#162B4D] hover:underline">
            {isAdminPortal ? t('auth.staffPortalTitle') : t('auth.adminPortalTitle')}
          </button>
        </div>
      </section>
    </div>
  );
};

const PasswordField: React.FC<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  onToggle: () => void;
  autoComplete: string;
}> = ({ id, label, value, onChange, visible, onToggle, autoComplete }) => (
  <div>
    <label htmlFor={id} className="mb-1 block text-xs font-semibold text-[#1A2639]">
      {label}
    </label>
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-md border border-[#C2D4EC] bg-[#FAFBFD] px-3 py-2.5 pr-11 text-sm focus:outline-none focus:ring-2 focus:ring-[#162B4D]"
      />
      <button
        type="button"
        onClick={onToggle}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center text-[#4A5B73] hover:text-[#162B4D]"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  </div>
);