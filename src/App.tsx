import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { SocketProvider } from './contexts/SocketContext';
import { AdminDashboard } from './components/AdminDashboard';
import { CitizenAuthPages } from './components/CitizenAuthPages';
import { CitizenDashboard } from './components/CitizenDashboard';
import { Footer } from './components/Footer';
import { LandingPage } from './components/LandingPage';
import { LiveQueuePage } from './components/LiveQueuePage';
import { Navbar } from './components/Navbar';
import { PortalLoginPage } from './components/PortalLoginPage';
import { AppView } from './types/civicqueue';

const AppContent: React.FC = () => {
  const { user, loading } = useAuth();
  const [view, setView] = useState<AppView>('landing');
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState('');
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [mapsAuthFailed, setMapsAuthFailed] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    const onMapsAuthFailure = () => setMapsAuthFailed(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    window.addEventListener('gmp-auth-failure', onMapsAuthFailure);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
      window.removeEventListener('gmp-auth-failure', onMapsAuthFailure);
    };
  }, []);

  const navigate = (nextView: AppView, sectionId?: string) => {
    setView(nextView);
    setActiveSection(sectionId || null);
    if (sectionId) {
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 80);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Auto-route protected portals cleanly
  const resolvedView: AppView = (() => {
    if (loading) return view;
    if (view === 'citizen-dashboard' && user?.actorType !== 'citizen') {
      return 'login';
    }
    if (view === 'admin-dashboard' && user?.actorType !== 'staff') {
      return 'admin-login';
    }
    if ((view === 'admin-login' || view === 'staff-login') && user?.actorType === 'staff') {
      return 'admin-dashboard';
    }
    return view;
  })();

  return (
    <div className="app-shell min-h-screen flex flex-col bg-[#F3F6FA] text-[#1A2639]">
      {quotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-50 bg-[#FDF6E4] border-b border-[#EAD7A4] text-[#5C410A] px-4 py-2.5 text-xs sm:text-sm font-semibold text-center"
        >
          Google Maps Platform demo quota reached for this preview key. Direct Google Maps directions links remain available below.
        </div>
      )}
      {mapsAuthFailed && (
        <div
          role="alert"
          className="sticky top-0 z-50 border-b border-[#EAD7A4] bg-[#FDF6E4] px-4 py-2.5 text-center text-xs font-semibold text-[#5C410A] sm:text-sm"
        >
          Google Maps could not authenticate. Check the API key, enabled APIs, billing, and allowed referrers. An OpenStreetMap fallback is available.
        </div>
      )}

      <Navbar currentView={resolvedView} currentSection={activeSection} onNavigate={navigate} />

      <main className="flex-1">
        {resolvedView === 'landing' && <LandingPage onNavigate={navigate} />}
        {resolvedView === 'live-queue' && <LiveQueuePage />}
        {(resolvedView === 'register' ||
          resolvedView === 'verify-otp' ||
          resolvedView === 'login' ||
          resolvedView === 'forgot-password') && (
          <CitizenAuthPages
            mode={resolvedView}
            pendingEmail={pendingEmail}
            onPendingEmailChange={setPendingEmail}
            onNavigate={navigate}
          />
        )}
        {resolvedView === 'admin-login' && (
          <PortalLoginPage portalRole="admin" onNavigate={navigate} />
        )}
        {resolvedView === 'staff-login' && (
          <PortalLoginPage portalRole="staff" onNavigate={navigate} />
        )}
        {resolvedView === 'citizen-dashboard' && <CitizenDashboard />}
        {resolvedView === 'admin-dashboard' && <AdminDashboard />}
      </main>

      {user?.actorType !== 'staff' &&
        resolvedView !== 'admin-login' &&
        resolvedView !== 'staff-login' && <Footer onNavigate={navigate} />}
    </div>
  );
};

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <SocketProvider>
          <AppContent />
        </SocketProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}
