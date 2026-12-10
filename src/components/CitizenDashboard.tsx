import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  MapPin,
  Navigation,
  PlusCircle,
  Ticket,
  User,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSocket } from '../contexts/SocketContext';
import { ApiError, apiFetch } from '../services/api';
import {
  CitizenUser,
  CivicReport,
  LanguageCode,
  MunicipalService,
  QueueToken,
} from '../types/civicqueue';
import { GoogleMapsSection } from './GoogleMapsSection';

type CitizenTab = 'overview' | 'book' | 'report' | 'notifications' | 'profile';

interface DashboardPayload {
  date: string;
  profile: CitizenUser;
  tokens: QueueToken[];
  preferences: {
    channel: 'email' | 'sms' | 'both';
    remind_24h: number;
    remind_12h: number;
    remind_6h: number;
    remind_3h: number;
    remind_1h: number;
    opt_out_non_essential: number;
  } | null;
  notifications: Array<{
    id: number;
    channel: string;
    notification_type: string;
    subject: string;
    body: string;
    delivery_status: string;
    sent_at: string;
  }>;
  rewardHistory: Array<{
    id: number;
    points: number;
    reason: string;
    created_at: string;
  }>;
  directionsUrl: string;
}

interface SlotOption {
  label: string;
  booked: number;
  capacity: number;
  available: number;
}

export const CitizenDashboard: React.FC = () => {
  const { user, setUser } = useAuth();
  const { language, setLanguage, t, pickLocalized } = useLanguage();
  const { queueSnapshot } = useSocket();

  const [tab, setTab] = useState<CitizenTab>('overview');
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [services, setServices] = useState<MunicipalService[]>([]);
  const [myReports, setMyReports] = useState<CivicReport[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(
    null
  );

  // Booking State
  const [selectedServiceId, setSelectedServiceId] = useState<number>(1);
  const [checklistAck, setChecklistAck] = useState(false);
  const [appointmentDate, setAppointmentDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [holidayInfo, setHolidayInfo] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [priorityCategory, setPriorityCategory] = useState<
    'general' | 'senior_citizen' | 'differently_abled' | 'emergency'
  >('general');
  const [priorityReason, setPriorityReason] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);

  // Civic Issue State
  const [reportCategory, setReportCategory] = useState('Damaged roads');
  const [reportTitle, setReportTitle] = useState('');
  const [reportDesc, setReportDesc] = useState('');
  const [reportAddress, setReportAddress] = useState('');
  const [contactPref, setContactPref] = useState<'email' | 'mobile' | 'none'>('email');
  const [pinCoords, setPinCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [reportFiles, setReportFiles] = useState<FileList | null>(null);
  const [reportBusy, setReportBusy] = useState(false);

  // Notification Prefs State
  const [notifChannel, setNotifChannel] = useState<'email' | 'sms' | 'both'>('email');
  const [remind24h, setRemind24h] = useState(true);
  const [remind12h, setRemind12h] = useState(false);
  const [remind6h, setRemind6h] = useState(true);
  const [remind3h, setRemind3h] = useState(false);
  const [remind1h, setRemind1h] = useState(true);
  const [optOut, setOptOut] = useState(false);

  // Profile State
  const [profFirst, setProfFirst] = useState('');
  const [profLast, setProfLast] = useState('');
  const [profAge, setProfAge] = useState('30');
  const [profMobile, setProfMobile] = useState('');
  const [profLang, setProfLang] = useState<LanguageCode>(language);

  const loadAll = useCallback(async () => {
    try {
      const [dashRes, svcRes, repRes] = await Promise.all([
        apiFetch<DashboardPayload>('/api/citizens/dashboard'),
        apiFetch<{ services: MunicipalService[] }>('/api/services'),
        apiFetch<{ reports: CivicReport[] }>('/api/civic-reports/my'),
      ]);
      setDashboard(dashRes);
      setServices(svcRes.services);
      setMyReports(repRes.reports);

      if (dashRes.preferences) {
        setNotifChannel(dashRes.preferences.channel);
        setRemind24h(dashRes.preferences.remind_24h === 1);
        setRemind12h(dashRes.preferences.remind_12h === 1);
        setRemind6h(dashRes.preferences.remind_6h === 1);
        setRemind3h(dashRes.preferences.remind_3h === 1);
        setRemind1h(dashRes.preferences.remind_1h === 1);
        setOptOut(dashRes.preferences.opt_out_non_essential === 1);
      }

      setProfFirst(dashRes.profile.first_name);
      setProfLast(dashRes.profile.last_name);
      setProfAge(String(dashRes.profile.age));
      setProfMobile(dashRes.profile.mobile);
      setProfLang(dashRes.profile.preferred_language);
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll, queueSnapshot]);

  useEffect(() => {
    if (tab !== 'book') return;
    apiFetch<{ isHoliday: boolean; reason?: string; slots: SlotOption[] }>(
      `/api/slots?serviceId=${selectedServiceId}&date=${appointmentDate}`
    )
      .then((res) => {
        if (res.isHoliday) {
          setHolidayInfo(res.reason || 'Office closed on selected date.');
          setSlots([]);
          setSelectedSlot('');
        } else {
          setHolidayInfo(null);
          setSlots(res.slots);
          const firstAvail = res.slots.find((s) => s.available > 0);
          setSelectedSlot(firstAvail ? firstAvail.label : '');
        }
      })
      .catch(() => {});
  }, [tab, selectedServiceId, appointmentDate]);

  const currentService = services.find((s) => s.id === selectedServiceId) || services[0];

  const handleBookToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBookingBusy(true);
    try {
      const res = await apiFetch<{
        message: string;
        token: QueueToken;
        priorityReviewPending: boolean;
      }>('/api/tokens', {
        method: 'POST',
        body: JSON.stringify({
          serviceId: selectedServiceId,
          appointmentDate,
          slotLabel: selectedSlot,
          documentsAcknowledged: checklistAck,
          priorityCategory,
          priorityReason: priorityReason || undefined,
        }),
      });
      setFeedback({
        type: 'success',
        msg: `${res.message} Token ${res.token.token_number} assigned to Counter ${res.token.counter_number}.`,
      });
      setChecklistAck(false);
      setPriorityReason('');
      await loadAll();
      setTab('overview');
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Unable to book token.',
      });
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCancelToken = async (tokenId: number) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/tokens/${tokenId}/cancel`, {
        method: 'POST',
      });
      setFeedback({ type: 'success', msg: res.message });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Unable to cancel token.',
      });
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setFeedback({ type: 'error', msg: 'Geolocation is not supported by your browser.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPinCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setFeedback({ type: 'success', msg: 'GPS coordinates captured accurately.' });
      },
      () => {
        setFeedback({
          type: 'error',
          msg: 'Location permission denied. You can click directly on the map below to pin the location.',
        });
      }
    );
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setReportBusy(true);
    try {
      const formData = new FormData();
      formData.append('category', reportCategory);
      formData.append('title', reportTitle);
      formData.append('description', reportDesc);
      formData.append('locationAddress', reportAddress);
      formData.append('contactPreference', contactPref);
      formData.append('reportedAt', new Date().toISOString());
      if (pinCoords) {
        formData.append('latitude', String(pinCoords.lat));
        formData.append('longitude', String(pinCoords.lng));
      }
      if (reportFiles) {
        Array.from(reportFiles)
          .slice(0, 3)
          .forEach((f) => formData.append('photos', f));
      }

      const res = await apiFetch<{ message: string }>('/api/civic-reports', {
        method: 'POST',
        body: formData,
      });
      setFeedback({ type: 'success', msg: res.message });
      setReportTitle('');
      setReportDesc('');
      setReportAddress('');
      setReportFiles(null);
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Failed to submit civic report.',
      });
    } finally {
      setReportBusy(false);
    }
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/notification-preferences', {
        method: 'PUT',
        body: JSON.stringify({
          channel: notifChannel,
          remind24h,
          remind12h,
          remind6h,
          remind3h,
          remind1h,
          optOutNonEssential: optOut,
        }),
      });
      setFeedback({ type: 'success', msg: 'Notification preferences saved.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Failed to save preferences.',
      });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiFetch<{ profile: CitizenUser }>('/api/citizens/profile', {
        method: 'PUT',
        body: JSON.stringify({
          firstName: profFirst,
          lastName: profLast,
          age: Number(profAge),
          mobile: profMobile,
          preferredLanguage: profLang,
        }),
      });
      setLanguage(profLang);
      setUser({ ...res.profile, actorType: 'citizen' });
      setFeedback({ type: 'success', msg: 'Citizen profile and language updated.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Failed to update profile.',
      });
    }
  };

  const activeStatuses = ['booked', 'waiting', 'priority_verified', 'called', 'serving'];
  const dashboardDate = dashboard?.date ?? new Date().toISOString().slice(0, 10);
  const citizenTokens = dashboard?.tokens ?? [];
  const activeTokens = citizenTokens.filter(
    (tk) => activeStatuses.includes(tk.status) && tk.appointment_date >= dashboardDate
  );
  const pastTokens = citizenTokens.filter(
    (tk) =>
      ['completed', 'skipped', 'cancelled'].includes(tk.status) ||
      (activeStatuses.includes(tk.status) && tk.appointment_date < dashboardDate)
  );

  const tabBtn = (id: CitizenTab, label: string, Icon: React.ElementType) => (
    <button
      type="button"
      onClick={() => {
        setFeedback(null);
        setTab(id);
      }}
      className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md border whitespace-nowrap transition-colors ${
        tab === id
          ? 'bg-[#162B4D] text-white border-[#162B4D]'
          : 'bg-white text-[#1A2639] border-[#D3DFEE] hover:bg-[#EBF2FC]'
      }`}
    >
      <Icon className="w-4 h-4" />
      <span>{label}</span>
    </button>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Citizen Header Strip */}
      <div className="bg-white border border-[#D3DFEE] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1A2639]">
            {t('citizen.welcome')},{' '}
            {user?.actorType === 'citizen' ? `${user.first_name} ${user.last_name}` : ''}
          </h1>
          <p className="text-xs text-[#4A5B73] mt-0.5">{t('brand.address')}</p>
        </div>

        <div className="flex items-center gap-4">
          <div className="bg-[#E9F6F0] border border-[#C6E5D7] rounded-lg px-4 py-2 text-right">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#165941]">
              {t('citizen.rewardBalance')}
            </div>
            <div className="font-mono text-xl font-bold text-[#165941]">
              {dashboard?.profile.reward_points ?? 0} pts
            </div>
          </div>

          {dashboard?.directionsUrl && (
            <a
              href={dashboard.directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-[#EBF2FC] text-[#162B4D] border border-[#C2D4EC] rounded-lg hover:bg-[#DCE8FA] whitespace-nowrap transition-colors"
            >
              <Navigation className="w-3.5 h-3.5" />
              {t('landing.getDirections')}
            </a>
          )}
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap gap-2">
        {tabBtn('overview', t('citizen.tabOverview'), Ticket)}
        {tabBtn('book', t('citizen.tabBook'), PlusCircle)}
        {tabBtn('report', t('citizen.tabReport'), Camera)}
        {tabBtn('notifications', t('citizen.tabNotifications'), Bell)}
        {tabBtn('profile', t('citizen.tabProfile'), User)}
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-lg border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-[#E9F6F0] border-[#C6E5D7] text-[#165941]'
              : 'bg-[#FCECEF] border-[#EBC3CC] text-[#8E243B]'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* TAB 1: OVERVIEW & ACTIVE TOKENS */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-[#1A2639]">
                {t('citizen.activeTokens')}
              </h2>
              <button
                type="button"
                onClick={() => setTab('book')}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md transition-colors"
              >
                + {t('citizen.tabBook')}
              </button>
            </div>

            {activeTokens.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#4A5B73] border border-dashed border-[#D3DFEE] rounded-lg">
                {t('citizen.noTokens')}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeTokens.map((tok) => (
                  <div
                    key={tok.id}
                    className="border border-[#C2D4EC] bg-[#EBF2FC]/65 rounded-xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-[#3B3766]">
                          {pickLocalized(tok as unknown as Record<string, unknown>, 'dept_name')}
                        </div>
                        <div className="font-mono text-2xl font-bold text-[#162B4D] mt-0.5">
                          {tok.token_number}
                        </div>
                        <div className="text-sm font-medium text-[#1A2639]">
                          {pickLocalized(tok as unknown as Record<string, unknown>, 'service_name')}
                        </div>
                      </div>
                      <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded bg-white border border-[#C2D4EC] text-[#162B4D]">
                        {t(`status.${tok.status}`)}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs bg-white border border-[#D3DFEE] rounded-lg p-3">
                      <div>
                        <div className="text-[#4A5B73]">{t('citizen.counter')}</div>
                        <div className="font-mono font-bold text-[#1A2639] mt-0.5">
                          {tok.counter_number || 'TBD'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#4A5B73]">{t('citizen.ahead')}</div>
                        <div className="font-mono font-bold text-[#1A2639] mt-0.5">
                          {tok.ahead_count ?? 0}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#4A5B73]">{t('citizen.estWait')}</div>
                        <div className="font-mono font-bold text-[#165941] mt-0.5">
                          ~{tok.estimated_wait_min}m
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-[#4A5B73] pt-1">
                      <span>
                        {tok.appointment_date} &middot; {tok.slot_label}
                      </span>
                      {['booked', 'waiting', 'priority_verified'].includes(tok.status) && (
                        <button
                          type="button"
                          onClick={() => void handleCancelToken(tok.id)}
                          className="font-semibold text-[#8E243B] hover:underline"
                        >
                          {t('citizen.cancelToken')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Past Token History */}
          {pastTokens.length > 0 && (
            <div className="bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-3">
              <h3 className="font-display font-bold text-base text-[#1A2639]">
                {t('citizen.pastTokens')}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#D3DFEE] text-[#4A5B73] uppercase text-xs">
                      <th className="py-2 pr-3">{t('citizen.tokenNumber')}</th>
                      <th className="py-2 pr-3">Service</th>
                      <th className="py-2 pr-3">Date &amp; Slot</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EDF7]">
                    {pastTokens.map((tok) => (
                      <tr key={tok.id}>
                        <td className="py-2 pr-3 font-mono font-semibold text-[#1A2639]">
                          {tok.token_number}
                        </td>
                        <td className="py-2 pr-3 text-[#1A2639]">
                          {pickLocalized(tok as unknown as Record<string, unknown>, 'service_name')}
                        </td>
                        <td className="py-2 pr-3 text-[#4A5B73]">
                          {tok.appointment_date} ({tok.slot_label})
                        </td>
                        <td className="py-2 font-medium text-[#4A5B73]">
                          {activeStatuses.includes(tok.status) && tok.appointment_date < dashboardDate
                            ? t('status.expired')
                            : t(`status.${tok.status}`)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TOKEN BOOKING WITH CHECKLIST */}
      {tab === 'book' && (
        <form
          onSubmit={handleBookToken}
          className="bg-white border border-[#D3DFEE] rounded-xl p-6 space-y-6"
        >
          <div className="space-y-3">
            <h2 className="font-display font-bold text-lg text-[#1A2639]">
              {t('citizen.selectService')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {services.map((svc) => (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => {
                    setSelectedServiceId(svc.id);
                    setChecklistAck(false);
                  }}
                  className={`text-left p-4 rounded-lg border transition-colors ${
                    selectedServiceId === svc.id
                      ? 'border-[#162B4D] bg-[#EBF2FC]'
                      : 'border-[#D3DFEE] bg-white hover:border-[#9EB7D8]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-mono font-bold text-[#3B3766]">{svc.dept_code}</span>
                    <span className="font-mono text-[#4A5B73]">
                      ~{svc.estimated_duration_min}m
                    </span>
                  </div>
                  <div className="font-semibold text-sm text-[#1A2639]">
                    {pickLocalized(svc as unknown as Record<string, unknown>, 'name')}
                  </div>
                  <div className="text-xs text-[#4A5B73] mt-0.5">
                    {pickLocalized(svc as unknown as Record<string, unknown>, 'dept_name')}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {currentService && (
            <div className="border-t border-[#D3DFEE] pt-5 space-y-3">
              <h3 className="font-display font-bold text-base text-[#1A2639]">
                {t('citizen.checklistTitle')}
              </h3>
              <ul className="space-y-2">
                {currentService.documents.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FAFBFD] border border-[#D3DFEE] text-sm text-[#1A2639]"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#165941] shrink-0 mt-0.5" />
                    <div>
                      <span>{pickLocalized(doc as unknown as Record<string, unknown>, 'doc')}</span>
                      <span className="ml-2 text-xs font-semibold text-[#4A5B73]">
                        ({doc.is_mandatory === 1 ? t('citizen.mandatory') : t('citizen.optional')})
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-[#C2D4EC] bg-[#EBF2FC]/65 cursor-pointer">
                <input
                  type="checkbox"
                  checked={checklistAck}
                  onChange={(e) => setChecklistAck(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#162B4D]"
                />
                <span className="text-xs sm:text-sm font-medium text-[#1A2639]">
                  {t('citizen.checklistAck')}
                </span>
              </label>
            </div>
          )}

          <div className="border-t border-[#D3DFEE] pt-5 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h3 className="font-display font-bold text-base text-[#1A2639] flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#162B4D]" />
                {t('citizen.selectDateSlot')}
              </h3>
              <input
                type="date"
                aria-label="Appointment Date"
                min={new Date().toISOString().slice(0, 10)}
                value={appointmentDate}
                onChange={(e) => setAppointmentDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
              />

              {holidayInfo ? (
                <div className="p-3 rounded-lg bg-[#FDF6E4] border border-[#EAD7A4] text-xs text-[#5C410A]">
                  {holidayInfo}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {slots.map((slot) => (
                    <button
                      key={slot.label}
                      type="button"
                      disabled={slot.available <= 0}
                      onClick={() => setSelectedSlot(slot.label)}
                      className={`p-2.5 rounded-md border text-xs font-mono text-left transition-colors ${
                        selectedSlot === slot.label
                          ? 'bg-[#162B4D] text-white border-[#162B4D]'
                          : 'bg-white text-[#1A2639] border-[#D3DFEE] hover:bg-[#EBF2FC] disabled:opacity-40'
                      }`}
                    >
                      <div className="font-semibold">{slot.label}</div>
                      <div className="text-[11px] opacity-80">{slot.available} slots left</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="font-display font-bold text-base text-[#1A2639]">
                {t('citizen.priorityOption')}
              </h3>
              <select
                aria-label={t('citizen.priorityOption')}
                value={priorityCategory}
                onChange={(e) =>
                  setPriorityCategory(
                    e.target.value as
                      | 'general'
                      | 'senior_citizen'
                      | 'differently_abled'
                      | 'emergency'
                  )
                }
                className="w-full px-3 py-2 text-sm border border-[#C7D6E8] rounded-md bg-[#FAFBFD]"
              >
                <option value="general">{t('priority.general')}</option>
                <option value="senior_citizen">{t('priority.senior_citizen')}</option>
                <option value="differently_abled">{t('priority.differently_abled')}</option>
                <option value="emergency">{t('priority.emergency')}</option>
              </select>

              {priorityCategory !== 'general' && (
                <div>
                  <label className="block text-xs font-medium text-[#4A5B73] mb-1">
                    {t('citizen.priorityReason')}
                  </label>
                  <input
                    value={priorityReason}
                    onChange={(e) => setPriorityReason(e.target.value)}
                    placeholder="Optional brief note for counter staff"
                    className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={bookingBusy || !checklistAck || !selectedSlot}
                className="w-full py-3 text-sm font-semibold bg-[#162B4D] hover:bg-[#10203B] disabled:opacity-50 text-white rounded-md mt-2 transition-colors"
              >
                {bookingBusy ? 'Assigning Least-Busy Counter...' : t('citizen.confirmBooking')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: CIVIC ISSUE REPORTING */}
      {tab === 'report' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitReport}
            className="lg:col-span-7 bg-white border border-[#D3DFEE] rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display font-bold text-lg text-[#1A2639]">
              {t('citizen.reportFormTitle')}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('citizen.reportCategory')}
                </label>
                <select
                  value={reportCategory}
                  onChange={(e) => setReportCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] rounded-md bg-[#FAFBFD]"
                >
                  <option value="Damaged roads">{t('categories.damagedRoads')}</option>
                  <option value="Waste collection issues">{t('categories.wasteCollection')}</option>
                  <option value="Streetlight failures">{t('categories.streetlightFailures')}</option>
                  <option value="Water leakage">{t('categories.waterLeakage')}</option>
                  <option value="Drainage blockage">{t('categories.drainageBlockage')}</option>
                  <option value="Public sanitation concerns">{t('categories.publicSanitation')}</option>
                  <option value="Other municipal hazards">{t('categories.otherMunicipal')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('citizen.contactPref')}
                </label>
                <select
                  value={contactPref}
                  onChange={(e) =>
                    setContactPref(e.target.value as 'email' | 'mobile' | 'none')
                  }
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] rounded-md bg-[#FAFBFD]"
                >
                  <option value="email">Email</option>
                  <option value="mobile">Mobile</option>
                  <option value="none">No direct call needed</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                {t('citizen.reportTitle')}
              </label>
              <input
                required
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                placeholder="e.g., Broken storm drain cover near PB Road"
                className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                {t('citizen.reportDesc')}
              </label>
              <textarea
                required
                rows={3}
                value={reportDesc}
                onChange={(e) => setReportDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                {t('citizen.reportLocation')}
              </label>
              <div className="flex gap-2">
                <input
                  required
                  value={reportAddress}
                  onChange={(e) => setReportAddress(e.target.value)}
                  placeholder="Ward number, street, and landmark in Davangere"
                  className="flex-1 px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
                />
                <button
                  type="button"
                  onClick={handleUseGps}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[#C2D4EC] bg-[#EBF2FC] rounded-md text-[#162B4D] hover:bg-[#DCE8FA] whitespace-nowrap"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#162B4D]" />
                  {t('citizen.useMyLocation')}
                </button>
              </div>
              {pinCoords && (
                <div className="text-xs font-mono text-[#165941] mt-1">
                  Pinned Coordinates: {pinCoords.lat}, {pinCoords.lng}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#4A5B73]">{t('citizen.pickOnMap')}</p>
              <GoogleMapsSection
                interactivePinMode
                selectedPin={pinCoords}
                onPinSelect={setPinCoords}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                {t('citizen.uploadPhotos')}
              </label>
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setReportFiles(e.target.files)}
                className="block w-full text-xs text-[#4A5B73] file:mr-3 file:py-2 file:px-3 file:rounded-md file:border file:border-[#C2D4EC] file:bg-[#EBF2FC] file:text-[#162B4D] file:text-xs file:font-semibold"
              />
            </div>

            <button
              type="submit"
              disabled={reportBusy}
              className="w-full py-2.5 text-sm font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md transition-colors"
            >
              {reportBusy ? 'Uploading Report...' : t('citizen.submitReport')}
            </button>
          </form>

          <div className="lg:col-span-5 bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-4">
            <h3 className="font-display font-bold text-base text-[#1A2639]">
              {t('citizen.myReportsTitle')}
            </h3>
            <div className="space-y-3">
              {myReports.map((rep) => (
                <div
                  key={rep.id}
                  className="p-3.5 rounded-lg border border-[#D3DFEE] bg-[#FAFBFD] space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-[#3B3766]">{rep.report_code}</span>
                    <span className="font-semibold px-2 py-0.5 rounded bg-[#EFEFF9] border border-[#D5D4EC] text-[#3B3766]">
                      {t(`status.${rep.status}`)}
                    </span>
                  </div>
                  <div className="font-semibold text-sm text-[#1A2639]">{rep.title}</div>
                  <div className="text-xs text-[#4A5B73]">{rep.location_address}</div>
                  {rep.points_awarded > 0 && (
                    <div className="text-xs font-semibold text-[#165941]">
                      +{rep.points_awarded} Verified Reward Points
                    </div>
                  )}
                  {rep.rejection_reason && (
                    <div className="text-xs text-[#8E243B]">
                      Note: {rep.rejection_reason}
                    </div>
                  )}
                  {rep.images.length > 0 && (
                    <div className="flex gap-2 pt-1">
                      {rep.images.map((img) => (
                        <img
                          key={img.id}
                          src={img.file_path}
                          alt={rep.title}
                          className="w-16 h-16 object-cover rounded border border-[#D3DFEE]"
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {myReports.length === 0 && (
                <p className="text-xs text-[#4A5B73]">No civic reports submitted yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: NOTIFICATIONS */}
      {tab === 'notifications' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSavePrefs}
            className="lg:col-span-5 bg-white border border-[#D3DFEE] rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display font-bold text-lg text-[#1A2639]">
              {t('citizen.notifChannel')}
            </h2>

            <select
              aria-label={t('citizen.notifChannel')}
              value={notifChannel}
              onChange={(e) => setNotifChannel(e.target.value as 'email' | 'sms' | 'both')}
              className="w-full px-3 py-2 text-sm border border-[#C7D6E8] rounded-md bg-[#FAFBFD]"
            >
              <option value="email">Email Only</option>
              <option value="sms">SMS Only</option>
              <option value="both">Both Email &amp; SMS</option>
            </select>

            <p className="text-xs text-[#5C410A] bg-[#FDF6E4] border border-[#EAD7A4] rounded p-2.5">
              {t('citizen.notifDemoNote')}
            </p>

            <div className="space-y-2 pt-2">
              <div className="text-xs font-semibold text-[#1A2639]">
                {t('citizen.remindWindows')}
              </div>
              {[
                { label: '24 hours before', state: remind24h, set: setRemind24h },
                { label: '12 hours before', state: remind12h, set: setRemind12h },
                { label: '6 hours before', state: remind6h, set: setRemind6h },
                { label: '3 hours before', state: remind3h, set: setRemind3h },
                { label: '1 hour before', state: remind1h, set: setRemind1h },
              ].map((w) => (
                <label key={w.label} className="flex items-center gap-2 text-sm text-[#1A2639]">
                  <input
                    type="checkbox"
                    checked={w.state}
                    onChange={(e) => w.set(e.target.checked)}
                    className="h-4 w-4 accent-[#162B4D]"
                  />
                  <span>{w.label}</span>
                </label>
              ))}
            </div>

            <label className="flex items-center gap-2 text-sm text-[#1A2639] pt-2 border-t border-[#E6EDF7]">
              <input
                type="checkbox"
                checked={optOut}
                onChange={(e) => setOptOut(e.target.checked)}
                className="h-4 w-4 accent-[#162B4D]"
              />
              <span>{t('citizen.optOutNonEssential')}</span>
            </label>

            <button
              type="submit"
              className="w-full py-2.5 text-sm font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md transition-colors"
            >
              {t('citizen.savePrefs')}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#D3DFEE] rounded-xl p-6 space-y-3">
            <h3 className="font-display font-bold text-base text-[#1A2639]">
              Notification Dispatch Log
            </h3>
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
              {dashboard?.notifications.map((n) => (
                <div
                  key={n.id}
                  className="p-3 rounded-lg border border-[#D3DFEE] bg-[#FAFBFD] text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#1A2639]">{n.subject}</span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#EBF2FC] border border-[#C2D4EC] text-[#162B4D]">
                      {n.channel.toUpperCase()} &middot; {n.delivery_status}
                    </span>
                  </div>
                  <p className="text-[#4A5B73]">{n.body}</p>
                </div>
              ))}
              {(!dashboard || dashboard.notifications.length === 0) && (
                <p className="text-xs text-[#4A5B73]">No notifications dispatched yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PROFILE & REWARD HISTORY */}
      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="lg:col-span-6 bg-white border border-[#D3DFEE] rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display font-bold text-lg text-[#1A2639]">
              {t('citizen.tabProfile')}
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.firstName')}
                </label>
                <input
                  required
                  value={profFirst}
                  onChange={(e) => setProfFirst(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.lastName')}
                </label>
                <input
                  required
                  value={profLast}
                  onChange={(e) => setProfLast(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.age')}
                </label>
                <input
                  type="number"
                  min={16}
                  max={120}
                  value={profAge}
                  onChange={(e) => setProfAge(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                  {t('auth.preferredLanguage')}
                </label>
                <select
                  value={profLang}
                  onChange={(e) => setProfLang(e.target.value as LanguageCode)}
                  className="w-full px-3 py-2 text-sm border border-[#C7D6E8] rounded-md bg-[#FAFBFD]"
                >
                  <option value="en">English</option>
                  <option value="hi">हिन्दी</option>
                  <option value="kn">ಕನ್ನಡ</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                {t('auth.mobile')}
              </label>
              <input
                value={profMobile}
                onChange={(e) => setProfMobile(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 text-sm font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md transition-colors"
            >
              {t('citizen.saveProfile')}
            </button>
          </form>

          <div className="lg:col-span-6 bg-white border border-[#D3DFEE] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#165941]">
              <Award className="w-5 h-5" />
              <h3 className="font-display font-bold text-lg text-[#1A2639]">
                {t('citizen.rewardBalance')}: {dashboard?.profile.reward_points ?? 0}
              </h3>
            </div>
            <p className="text-xs text-[#355748] bg-[#E9F6F0] border border-[#C6E5D7] rounded p-3">
              {t('citizen.rewardPolicyNote')}
            </p>
            <div className="space-y-2">
              {dashboard?.rewardHistory.map((rw) => (
                <div
                  key={rw.id}
                  className="flex items-center justify-between p-3 rounded-lg border border-[#D3DFEE] bg-[#FAFBFD] text-xs"
                >
                  <span className="text-[#1A2639] font-medium">{rw.reason}</span>
                  <span className="font-mono font-bold text-[#165941]">+{rw.points} pts</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
