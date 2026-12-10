import React from 'react';
import { Building2, Clock, MapPin, Phone } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { AppView } from '../types/civicqueue';

interface FooterProps {
  onNavigate: (view: AppView, sectionId?: string) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const { t } = useLanguage();

  return (
    <footer className="site-footer bg-[#132440] text-[#D7E2F0] border-t border-[#22395E] mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-8">
        <div>
          <div className="flex items-center gap-2.5 text-white mb-3">
            <Building2 className="w-5 h-5 text-[#9FE3C8]" />
            <span className="font-display font-bold text-lg tracking-tight">
              {t('brand.name')}
            </span>
          </div>
          <p className="text-sm font-medium text-[#9FE3C8] mb-2">{t('brand.tagline')}</p>
          <p className="text-xs text-[#AFC0D6] leading-relaxed">
            Smart multilingual municipal queue automation and civic services architecture configured for Davangere City Corporation. Engineering mini-project prototype — not an official government portal.
          </p>
        </div>

        <div className="space-y-2.5 text-sm">
          <h3 className="font-display font-semibold text-white text-sm uppercase tracking-wider">
            {t('landing.contactTitle')}
          </h3>
          <div className="flex items-start gap-2 text-xs text-[#D7E2F0]">
            <MapPin className="w-4 h-4 text-[#A9C9F5] shrink-0 mt-0.5" />
            <span>{t('brand.address')}</span>
          </div>
          <div className="flex items-start gap-2 text-xs text-[#D7E2F0]">
            <Clock className="w-4 h-4 text-[#9FE3C8] shrink-0 mt-0.5" />
            <span>{t('brand.hours')}</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#D7E2F0]">
            <Phone className="w-4 h-4 text-[#A9C9F5] shrink-0" />
            <span>Citizen Facilitation Desk (Prototype Info): +91-8192-255000</span>
          </div>
        </div>

        <div className="space-y-2 text-sm">
          <h3 className="font-display font-semibold text-white text-sm uppercase tracking-wider">
            Portals &amp; Quick Links
          </h3>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('live-queue')}
              className="text-left text-[#D7E2F0] hover:text-white"
            >
              {t('nav.liveQueue')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="text-left text-[#D7E2F0] hover:text-white"
            >
              {t('nav.register')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="text-left text-[#D7E2F0] hover:text-white"
            >
              {t('nav.login')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin-login')}
              className="text-left text-[#D7E2F0] hover:text-white"
            >
              {t('nav.adminPortal')}
            </button>
          </div>
        </div>
      </div>

      <div className="border-t border-[#22395E] py-4 px-4 sm:px-6 text-xs text-[#AFC0D6] text-center">
        CivicQueue Davangere Prototype &middot; Integrates Google Maps Platform (subject to Google Maps End User Terms &amp; Privacy Policy).
      </div>
    </footer>
  );
};
