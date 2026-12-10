import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  HeartHandshake,
  Monitor,
  Shield,
  Users,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useSocket } from '../contexts/SocketContext';
import { apiFetch } from '../services/api';
import { AppView, MunicipalService } from '../types/civicqueue';

interface LandingPageProps {
  onNavigate: (view: AppView, sectionId?: string) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate }) => {
  const { t, pickLocalized } = useLanguage();
  const { queueSnapshot } = useSocket();
  const [services, setServices] = useState<MunicipalService[]>([]);
  const [selectedChecklistService, setSelectedChecklistService] =
    useState<MunicipalService | null>(null);
  const [heroImageFailed, setHeroImageFailed] = useState(false);

  useEffect(() => {
    apiFetch<{ services: MunicipalService[] }>('/api/services')
      .then((res) => setServices(res.services))
      .catch(() => {});
  }, []);

  const activeCountersCount =
    queueSnapshot?.counters.filter((c) => c.status === 'active').length ?? 7;

  return (
    <div className="space-y-16 pb-8">
      {/* Hero Section */}
      <section className="landing-hero bg-[#FAFBFD] border-b border-[#D3DFEE]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="landing-hero__copy lg:col-span-6 flex flex-col justify-center space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#3B3766]">
              <span>{t('brand.subtitle')}</span>
              <span aria-hidden="true">&middot;</span>
              <span>{t('brand.tagline')}</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-[#1A2639] tracking-tight leading-[1.14] text-balance">
              {t('hero.headline')}
            </h1>

            <p className="text-base sm:text-lg text-[#4A5B73] leading-relaxed max-w-2xl">
              {t('hero.subheadline')}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <span>{t('hero.ctaBook')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('live-queue')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold bg-[#E9F6F0] border border-[#C6E5D7] hover:bg-[#DCF0E6] text-[#165941] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Monitor className="w-4 h-4 text-[#165941]" />
                <span>{t('hero.ctaLive')}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('login')}
                className="px-4 py-3 text-sm font-semibold text-[#162B4D] hover:bg-[#EBF2FC] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {t('hero.ctaLogin')}
              </button>
            </div>
          </div>

          {/* Hero Visual Asset: Davangere City Corporation Facilitation Center */}
          <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-[#C2D4EC] bg-[#EBF2FC] min-h-[260px] lg:min-h-[340px]">
            {!heroImageFailed ? (
              <img
                src="/src/assets/images/dcc_civic_pavilion_1796664514264.jpg"
                alt="Davangere City Corporation Citizen Facilitation Center entrance and digital service hall"
                referrerPolicy="no-referrer"
                onError={() => setHeroImageFailed(true)}
                className="w-full h-full object-cover aspect-[16/9] lg:aspect-auto"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#EBF2FC] via-[#E9F6F0] to-[#EFEFF9] text-[#162B4D]">
                <Building2 className="w-10 h-10 mb-3 text-[#162B4D]" />
                <div className="font-display font-bold text-base">{t('brand.subtitle')}</div>
                <div className="text-xs text-[#4A5B73] mt-1">{t('brand.tagline')}</div>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#10203B]/85 via-[#10203B]/35 to-transparent p-4 sm:p-5 flex items-end justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#EBF2FC]">
                  {t('brand.subtitle')}
                </div>
                <div className="text-[11px] text-[#CBD9EC] mt-0.5">
                  Old PB Road, Davangere &middot; Karnataka 577002
                </div>
              </div>
            </div>
          </div>

          {/* Real-time Operational Snapshot Strip */}
          <div className="lg:col-span-12 bg-[#EBF2FC] border border-[#C2D4EC] rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-3 flex items-start justify-between md:block gap-3">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="font-display font-semibold text-[#162B4D] text-base">
                    {t('landing.livePreviewTitle')}
                  </h2>
                  <span className="text-[11px] font-mono font-semibold text-[#165941] bg-[#E9F6F0] border border-[#C6E5D7] px-2 py-0.5 rounded whitespace-nowrap shrink-0">
                    SYNC LIVE
                  </span>
                </div>
                <p className="text-xs text-[#4A5B73] mt-1">{t('landing.livePreviewSubtitle')}</p>
              </div>
            </div>

            <div className="md:col-span-3 grid grid-cols-2 gap-3">
              <div className="bg-white border border-[#D3DFEE] rounded-lg p-3">
                <div className="text-xs text-[#4A5B73] font-medium">
                  {t('hero.metricActiveCounters')}
                </div>
                <div className="text-2xl font-mono font-bold text-[#1A2639] mt-0.5 tabular-nums">
                  {activeCountersCount}
                </div>
              </div>
              <div className="bg-white border border-[#D3DFEE] rounded-lg p-3">
                <div className="text-xs text-[#4A5B73] font-medium">{t('queue.waitingList')}</div>
                <div className="text-2xl font-mono font-bold text-[#162B4D] mt-0.5 tabular-nums">
                  {queueSnapshot?.stats.totalWaiting ?? 0}
                </div>
              </div>
            </div>

            <div className="md:col-span-4 bg-[#101D30] text-[#9FE3C8] rounded-lg px-4 py-3 font-mono border border-[#22395E]">
              <div className="text-[10px] text-[#9BB0CB] uppercase tracking-wider mb-1">
                ESP32 Hall OLED Feed
              </div>
              {queueSnapshot?.oledPayload ? (
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 text-xs leading-snug">
                  <span className="text-white font-bold">{queueSnapshot.oledPayload.line1}</span>
                  <span className="text-[#9FE3C8] font-semibold">
                    {queueSnapshot.oledPayload.line2}
                  </span>
                  <span className="text-[#A9C9F5]">{queueSnapshot.oledPayload.line3}</span>
                  <span className="text-[#F7DBA7]">{queueSnapshot.oledPayload.line4}</span>
                </div>
              ) : (
                <div className="text-xs text-[#9BB0CB]">{t('queue.noServing')}</div>
              )}
            </div>

            <div className="md:col-span-2">
              <button
                type="button"
                onClick={() => onNavigate('live-queue')}
                className="w-full py-2.5 px-3 text-xs font-semibold text-[#162B4D] bg-white border border-[#C2D4EC] hover:bg-[#FAFBFD] rounded-md transition-colors whitespace-nowrap"
              >
                {t('landing.viewAllServices')}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Explore Municipal Services + Required Document Checklists */}
      <section id="services-section" className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A2639] tracking-tight">
            {t('landing.servicesTitle')}
          </h2>
          <p className="text-sm sm:text-base text-[#4A5B73] mt-1.5">
            {t('landing.servicesSubtitle')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {services.map((svc) => (
            <article
              key={svc.id}
              className="bg-white border border-[#D3DFEE] rounded-xl p-5 flex flex-col justify-between hover:border-[#9EB7D8] transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-xs font-mono font-semibold text-[#3B3766] bg-[#EFEFF9] px-2 py-0.5 rounded border border-[#D5D4EC]">
                    {svc.dept_code}
                  </span>
                  <span className="text-xs text-[#4A5B73] font-mono flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    ~{svc.estimated_duration_min}m
                  </span>
                </div>
                <h3 className="font-display font-bold text-[#1A2639] text-base">
                  {pickLocalized(svc as unknown as Record<string, unknown>, 'name')}
                </h3>
                <p className="text-xs font-medium text-[#165941] mt-0.5">
                  {pickLocalized(svc as unknown as Record<string, unknown>, 'dept_name')}
                </p>
                <p className="text-sm text-[#4A5B73] mt-2 leading-relaxed">
                  {pickLocalized(svc as unknown as Record<string, unknown>, 'description')}
                </p>
              </div>

              <div className="pt-4 mt-4 border-t border-[#E6EDF7] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedChecklistService(svc)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3B3766] hover:text-[#162B4D]"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    Checklist ({svc.documents.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="px-3 py-1.5 text-xs font-semibold bg-[#162B4D] text-white rounded-md hover:bg-[#10203B] transition-colors"
                >
                  {t('nav.bookToken')}
                </button>
              </div>
            </article>
          ))}
        </div>

        {/* Service Document Checklist Drawer/Modal */}
        {selectedChecklistService && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-[#10203B]/55 flex items-center justify-center p-4"
          >
            <div className="bg-[#FAFBFD] rounded-xl border border-[#D3DFEE] max-w-lg w-full p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-display font-bold text-lg text-[#1A2639]">
                    {pickLocalized(
                      selectedChecklistService as unknown as Record<string, unknown>,
                      'name'
                    )}
                  </h3>
                  <p className="text-xs text-[#4A5B73] mt-0.5">
                    {t('citizen.checklistTitle')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedChecklistService(null)}
                  className="text-sm font-semibold text-[#4A5B73] hover:text-[#1A2639]"
                >
                  Close
                </button>
              </div>

              <ul className="space-y-2.5">
                {selectedChecklistService.documents.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-start gap-2.5 p-3 rounded-lg bg-[#EBF2FC]/70 border border-[#C2D4EC] text-sm text-[#1A2639]"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#165941] shrink-0 mt-0.5" />
                    <div className="flex-1">
                      <div>
                        {pickLocalized(doc as unknown as Record<string, unknown>, 'doc')}
                      </div>
                      <span className="text-[11px] font-semibold text-[#4A5B73]">
                        {doc.is_mandatory === 1 ? t('citizen.mandatory') : t('citizen.optional')}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedChecklistService(null)}
                  className="px-4 py-2 text-xs font-semibold border border-[#D3DFEE] bg-white rounded-md text-[#1A2639]"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChecklistService(null);
                    onNavigate('login');
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md"
                >
                  {t('nav.bookToken')}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* How It Works */}
      <section className="bg-[#EBF2FC]/65 border-y border-[#D3DFEE] py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A2639] tracking-tight">
            {t('landing.howItWorksTitle')}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                title: t('landing.step1Title'),
                desc: t('landing.step1Desc'),
                icon: Shield,
                iconBg: 'bg-[#162B4D] text-[#EBF2FC]',
              },
              {
                title: t('landing.step2Title'),
                desc: t('landing.step2Desc'),
                icon: FileText,
                iconBg: 'bg-[#165941] text-[#E9F6F0]',
              },
              {
                title: t('landing.step3Title'),
                desc: t('landing.step3Desc'),
                icon: Users,
                iconBg: 'bg-[#3B3766] text-[#EFEFF9]',
              },
              {
                title: t('landing.step4Title'),
                desc: t('landing.step4Desc'),
                icon: Monitor,
                iconBg: 'bg-[#162B4D] text-[#EBF2FC]',
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className="p-5 rounded-xl border border-[#D3DFEE] bg-white space-y-2.5"
                >
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${step.iconBg}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3 className="font-display font-bold text-[#1A2639] text-base">
                    {step.title}
                  </h3>
                  <p className="text-sm text-[#4A5B73] leading-relaxed">{step.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Priority Support & Civic Reporting Highlights */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#E9F6F0]/80 border border-[#C6E5D7] rounded-xl p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#165941] text-[#E9F6F0] flex items-center justify-center shrink-0">
              <HeartHandshake className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-[#1A2639]">
                {t('landing.priorityTitle')}
              </h2>
              <p className="text-sm text-[#355748] mt-1">{t('landing.prioritySubtitle')}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="p-3.5 rounded-lg bg-white border border-[#C6E5D7]">
              <h3 className="font-semibold text-[#165941] text-sm">{t('landing.prioritySenior')}</h3>
              <p className="text-xs text-[#4A5B73] mt-1 leading-relaxed">
                {t('landing.prioritySeniorDesc')}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-white border border-[#C6E5D7]">
              <h3 className="font-semibold text-[#165941] text-sm">{t('landing.priorityAbled')}</h3>
              <p className="text-xs text-[#4A5B73] mt-1 leading-relaxed">
                {t('landing.priorityAbledDesc')}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-white border border-[#C6E5D7]">
              <h3 className="font-semibold text-[#165941] text-sm">{t('landing.priorityFair')}</h3>
              <p className="text-xs text-[#4A5B73] mt-1 leading-relaxed">
                {t('landing.priorityFairDesc')}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#162B4D] text-white rounded-xl p-6 flex flex-col justify-between space-y-5 border border-[#22395E]">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-lg bg-[#10203B] border border-[#2C4773] flex items-center justify-center">
              <Camera className="w-5 h-5 text-[#9FE3C8]" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#FAFBFD]">{t('landing.civicTitle')}</h2>
            <p className="text-sm text-[#CBD9EC] leading-relaxed">{t('landing.civicSubtitle')}</p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[#EBF2FC] text-[#162B4D] rounded-lg hover:bg-white transition-colors"
          >
            <span>{t('landing.civicAction')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

    </div>
  );
};
