import React, { useState } from 'react';
import { Building2, Globe, Menu, User, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { apiFetch } from '../services/api';
import { AppView, LanguageCode } from '../types/civicqueue';

interface NavbarProps {
  currentView: AppView;
  currentSection?: string | null;
  onNavigate: (view: AppView, sectionId?: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ currentView, currentSection, onNavigate }) => {
  const { language, setLanguage, t } = useLanguage();
  const { user, setUser, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLanguageChange = async (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    if (user && user.actorType === 'citizen') {
      try {
        const res = await apiFetch<{ profile: typeof user }>('/api/citizens/profile', {
          method: 'PUT',
          body: JSON.stringify({ preferredLanguage: nextLang }),
        });
        setUser({ ...res.profile, actorType: 'citizen' });
      } catch {
        // local preference already persisted
      }
    }
  };

  const handleLogout = async () => {
    await logout();
    onNavigate('landing');
    setMobileMenuOpen(false);
  };

  const isStaff = user?.actorType === 'staff';
  const isPortalLogin = currentView === 'admin-login' || currentView === 'staff-login';
  const isOperationsView = isStaff || isPortalLogin;

  const navLinkClass = (active: boolean) =>
    `text-sm font-medium whitespace-nowrap transition-colors px-2.5 py-1.5 rounded-md ${
      active
        ? 'text-[#162B4D] bg-[#EBF2FC] font-semibold'
        : 'text-[#4A5B73] hover:text-[#162B4D] hover:bg-[#EBF2FC]/60'
    }`;
  const mobileNavLinkClass = (active: boolean) =>
    `block w-full text-left px-3 py-2 text-sm rounded-md transition-colors ${
      active
        ? 'text-[#162B4D] bg-[#EBF2FC] font-semibold'
        : 'text-[#1A2639] hover:bg-[#EBF2FC]'
    }`;

  return (
    <header className="site-header sticky top-0 z-40 bg-[#FAFBFD]/95 backdrop-blur border-b border-[#D3DFEE]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Zone 1: Brand Identity */}
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="flex items-center gap-2.5 text-left shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#162B4D] rounded-md"
        >
          <div className="w-9 h-9 rounded-lg bg-[#162B4D] text-[#EBF2FC] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="leading-tight">
            <div className="font-display font-bold text-[#1A2639] tracking-tight text-base">
              {t('brand.name')}
            </div>
            <div className="text-[11px] font-medium text-[#4A5B73] whitespace-nowrap">
              {t('brand.subtitle')}
            </div>
          </div>
        </button>

        {/* Zone 2: Primary Navigation (Desktop) */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1">
          {!isOperationsView && (
            <button
              type="button"
              aria-current={currentView === 'landing' && !currentSection ? 'page' : undefined}
              onClick={() => onNavigate('landing')}
              className={navLinkClass(currentView === 'landing' && !currentSection)}
            >
              {t('nav.home')}
            </button>
          )}
          {!isOperationsView && (
            <button
              type="button"
              aria-current={currentView === 'landing' && currentSection === 'services-section' ? 'page' : undefined}
              onClick={() => onNavigate('landing', 'services-section')}
              className={navLinkClass(currentView === 'landing' && currentSection === 'services-section')}
            >
              {t('nav.services')}
            </button>
          )}
          <button
            type="button"
            aria-current={currentView === 'live-queue' ? 'page' : undefined}
            onClick={() => onNavigate('live-queue')}
            className={navLinkClass(currentView === 'live-queue')}
          >
            {t('nav.liveQueue')}
          </button>
          {user?.actorType === 'citizen' && (
            <button
              type="button"
              onClick={() => onNavigate('citizen-dashboard')}
              className={navLinkClass(currentView === 'citizen-dashboard')}
            >
              {t('nav.citizenPortal')}
            </button>
          )}
          {user?.actorType === 'staff' && (
            <button
              type="button"
              aria-current={currentView === 'admin-dashboard' ? 'page' : undefined}
              onClick={() => onNavigate('admin-dashboard')}
              className={navLinkClass(currentView === 'admin-dashboard')}
            >
              {user.role === 'super_admin' ? t('nav.adminPortal') : t('nav.staffPortal')}
            </button>
          )}
        </nav>

        {/* Zone 3: Language Selector & Auth Actions */}
        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-1.5 border border-[#D3DFEE] rounded-md px-2 py-1 bg-[#EBF2FC]/60">
            <Globe className="w-3.5 h-3.5 text-[#162B4D] shrink-0" />
            <label htmlFor="header-lang-select" className="sr-only">
              {t('nav.language')}
            </label>
            <select
              id="header-lang-select"
              value={language}
              onChange={(e) => void handleLanguageChange(e.target.value as LanguageCode)}
              className="text-xs font-semibold text-[#1A2639] bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
              <option value="kn">ಕನ್ನಡ</option>
            </select>
          </div>

          {!isPortalLogin && (!user ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="px-3 py-1.5 text-sm font-medium text-[#162B4D] hover:bg-[#EBF2FC] border border-[#D3DFEE] rounded-md whitespace-nowrap transition-colors"
              >
                {t('nav.login')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="px-3.5 py-1.5 text-sm font-semibold text-white bg-[#162B4D] hover:bg-[#10203B] rounded-md whitespace-nowrap transition-colors"
              >
                {t('nav.bookToken')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('admin-login')}
                className="px-3 py-1.5 text-sm font-medium text-[#162B4D] hover:bg-[#EBF2FC] border border-[#D3DFEE] rounded-md whitespace-nowrap transition-colors"
              >
                {t('nav.adminPortal')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('staff-login')}
                className="px-3 py-1.5 text-sm font-medium text-[#162B4D] hover:bg-[#EBF2FC] border border-[#D3DFEE] rounded-md whitespace-nowrap transition-colors"
              >
                {t('nav.staffPortal')}
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    user.actorType === 'staff' ? 'admin-dashboard' : 'citizen-dashboard'
                  )
                }
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold text-[#162B4D] bg-[#EBF2FC] border border-[#C2D4EC] rounded-md whitespace-nowrap"
              >
                <User className="w-3.5 h-3.5" />
                <span>
                  {user.actorType === 'citizen' ? user.first_name : user.full_name}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="px-3 py-1.5 text-sm font-medium text-[#4A5B73] hover:text-[#8E243B] border border-[#D3DFEE] rounded-md hover:bg-[#FCECEF] whitespace-nowrap transition-colors"
              >
                {t('nav.logout')}
              </button>
            </div>
          ))}
        </div>

        {/* Mobile Menu Toggle */}
        <div className="flex lg:hidden items-center gap-2">
          <select
            aria-label={t('nav.language')}
            value={language}
            onChange={(e) => void handleLanguageChange(e.target.value as LanguageCode)}
            className="md:hidden text-xs font-semibold text-[#1A2639] border border-[#D3DFEE] rounded-md px-2 py-1.5 bg-[#EBF2FC]/60"
          >
            <option value="en">EN</option>
            <option value="hi">हिं</option>
            <option value="kn">ಕ</option>
          </select>
          {!isPortalLogin && (
            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="p-2 rounded-md border border-[#D3DFEE] text-[#162B4D]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          )}
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-[#D3DFEE] bg-[#FAFBFD] px-4 py-3 space-y-2">
          {!isStaff && (
            <button
              type="button"
              aria-current={currentView === 'landing' && !currentSection ? 'page' : undefined}
              onClick={() => {
                onNavigate('landing');
                setMobileMenuOpen(false);
              }}
              className={mobileNavLinkClass(currentView === 'landing' && !currentSection)}
            >
              {t('nav.home')}
            </button>
          )}
          <button
            type="button"
            aria-current={currentView === 'live-queue' ? 'page' : undefined}
            onClick={() => {
              onNavigate('live-queue');
              setMobileMenuOpen(false);
            }}
            className={mobileNavLinkClass(currentView === 'live-queue')}
          >
            {t('nav.liveQueue')}
          </button>
          {!isStaff && (
            <>
              <button
                type="button"
                aria-current={currentView === 'landing' && currentSection === 'services-section' ? 'page' : undefined}
                onClick={() => {
                  onNavigate('landing', 'services-section');
                  setMobileMenuOpen(false);
                }}
                className={mobileNavLinkClass(currentView === 'landing' && currentSection === 'services-section')}
              >
                {t('nav.services')}
              </button>
            </>
          )}
          <div className="pt-2 border-t border-[#D3DFEE] flex flex-wrap gap-2">
            {!user ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('login');
                    setMobileMenuOpen(false);
                  }}
                  className="flex-1 px-3 py-2 text-sm font-medium border border-[#D3DFEE] rounded-md text-[#162B4D]"
                >
                  {t('nav.login')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('register');
                    setMobileMenuOpen(false);
                  }}
                  className="flex-1 px-3 py-2 text-sm font-semibold bg-[#162B4D] text-white rounded-md"
                >
                  {t('nav.register')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('admin-login');
                    setMobileMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-sm font-medium border border-[#D3DFEE] rounded-md text-[#4A5B73]"
                >
                  {t('nav.adminPortal')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('staff-login');
                    setMobileMenuOpen(false);
                  }}
                  className="w-full px-3 py-2 text-sm font-medium border border-[#D3DFEE] rounded-md text-[#4A5B73]"
                >
                  {t('nav.staffPortal')}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate(
                      user.actorType === 'staff' ? 'admin-dashboard' : 'citizen-dashboard'
                    );
                    setMobileMenuOpen(false);
                  }}
                  className="flex-1 px-3 py-2 text-sm font-semibold bg-[#162B4D] text-white rounded-md"
                >
                  {user.actorType === 'staff'
                    ? user.role === 'super_admin'
                      ? t('nav.adminPortal')
                      : t('nav.staffPortal')
                    : t('nav.citizenPortal')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="px-3 py-2 text-sm font-medium border border-[#D3DFEE] rounded-md text-[#162B4D]"
                >
                  {t('nav.logout')}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
