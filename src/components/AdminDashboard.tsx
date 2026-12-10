import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle,
  Cpu,
  Download,
  FileWarning,
  HeartHandshake,
  ListOrdered,
  Play,
  Settings,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSocket } from '../contexts/SocketContext';
import { ApiError, apiFetch } from '../services/api';
import { CivicReport, QueueToken } from '../types/civicqueue';

type AdminTab = 'queue' | 'priority' | 'reports' | 'config' | 'analytics' | 'iot';

interface AdminDashboardData {
  kpis: {
    waitingCount: number;
    servingCount: number;
    completedToday: number;
    pendingPriorityCount: number;
    openReportsCount: number;
  };
  pendingPriority: Array<{
    id: number;
    token_id: number;
    token_number: string;
    category: string;
    reason: string | null;
    first_name: string;
    last_name: string;
    age: number;
    dept_name_en: string;
    service_name_en: string;
  }>;
  allTodayTokens: QueueToken[];
  departments: Array<{ id: number; code: string; name_en: string; is_active: number }>;
  services: Array<{
    id: number;
    department_id: number;
    code: string;
    name_en: string;
    estimated_duration_min: number;
  }>;
  devices: Array<{
    id: number;
    device_uid: string;
    name: string;
    counter_number: string | null;
    status: string;
    last_heartbeat_at: string | null;
    last_token_announced: string | null;
    firmware_version: string;
  }>;
  auditLogs: Array<{
    id: number;
    actor_type: string;
    action: string;
    entity_type: string;
    details: string | null;
    created_at: string;
  }>;
  snapshot: {
    counters: Array<{
      id: number;
      counter_number: string;
      label: string;
      status: string;
      supports_priority: number;
      dept_name_en: string;
    }>;
    policy: {
      seniorMinAge: number;
      maxConsecutivePriorityCalls: number;
      maxGeneralWaitGuardMin: number;
    };
  };
}

interface AnalyticsSummary {
  period: string;
  byDepartment: Array<Record<string, unknown>>;
  byCounter: Array<Record<string, unknown>>;
  byPriority: Array<Record<string, unknown>>;
  notificationStats: Array<Record<string, unknown>>;
}

export const AdminDashboard: React.FC = () => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { queueSnapshot, latestOled } = useSocket();

  const [tab, setTab] = useState<AdminTab>('queue');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [reports, setReports] = useState<CivicReport[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [selectedCounterId, setSelectedCounterId] = useState<number>(1);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(
    null
  );

  // Policy & Config Forms
  const [seniorAge, setSeniorAge] = useState('60');
  const [maxConsec, setMaxConsec] = useState('2');
  const [maxWaitGuard, setMaxWaitGuard] = useState('45');
  const [newCounterDeptId, setNewCounterDeptId] = useState('1');
  const [newCounterNum, setNewCounterNum] = useState('');
  const [newCounterLabel, setNewCounterLabel] = useState('');

  // Staff Management
  const [staffList, setStaffList] = useState<
    Array<{
      id: number;
      full_name: string;
      email: string;
      role: string;
      is_active: number;
      department_name?: string | null;
    }>
  >([]);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState('counter_operator');
  const [staffDepartmentId, setStaffDepartmentId] = useState('');

  const isSuperAdmin = user?.actorType === 'staff' && user.role === 'super_admin';
  const visibleTabs: AdminTab[] = isSuperAdmin
    ? ['queue', 'priority', 'reports', 'config', 'analytics', 'iot']
    : user?.actorType === 'staff' && user.role !== 'counter_operator'
      ? ['queue', 'priority', 'reports']
      : ['queue'];

  const loadAdminData = useCallback(async () => {
    try {
      const [dash, repRes] = await Promise.all([
        apiFetch<AdminDashboardData>('/api/admin/dashboard'),
        apiFetch<{ reports: CivicReport[] }>('/api/admin/civic-reports'),
      ]);
      const anaRes = isSuperAdmin
        ? await apiFetch<AnalyticsSummary>(`/api/admin/reports/summary?period=${period}`)
        : null;
      setData(dash);
      setReports(repRes.reports);
      setAnalytics(anaRes);
      setSeniorAge(String(dash.snapshot.policy.seniorMinAge));
      setMaxConsec(String(dash.snapshot.policy.maxConsecutivePriorityCalls));
      setMaxWaitGuard(String(dash.snapshot.policy.maxGeneralWaitGuardMin));

      if (isSuperAdmin) {
        const sRes = await apiFetch<{
          staff: Array<{
            id: number;
            full_name: string;
            email: string;
            role: string;
            is_active: number;
            department_name: string | null;
          }>;
        }>('/api/admin/staff');
        setStaffList(sRes.staff);
      }
    } catch {
      // handled cleanly
    }
  }, [period, isSuperAdmin]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData, queueSnapshot]);

  const callNextForCounter = async (counterId: number) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string; selectionReason: string }>(
        '/api/queue/next',
        {
          method: 'POST',
          body: JSON.stringify({ counterId }),
        }
      );
      setFeedback({ type: 'success', msg: `${res.message} (${res.selectionReason})` });
      await loadAdminData();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Unable to advance queue.',
      });
    }
  };

  const tokenAction = async (
    tokenId: number,
    action: 'recall' | 'complete' | 'skip'
  ) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/queue/${tokenId}/${action}`, {
        method: 'POST',
      });
      setFeedback({ type: 'success', msg: res.message });
      await loadAdminData();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Action failed.',
      });
    }
  };

  const handlePriorityDecision = async (reqId: number, decision: 'approve' | 'reject') => {
    setFeedback(null);
    try {
      await apiFetch(`/api/priority/${reqId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setFeedback({ type: 'success', msg: `Priority request ${decision}d.` });
      await loadAdminData();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Verification failed.',
      });
    }
  };

  const handleReportStatus = async (
    reportId: number,
    status: string,
    rejectionReason?: string
  ) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string; pointsAwarded: number }>(
        `/api/admin/civic-reports/${reportId}/status`,
        {
          method: 'PUT',
          body: JSON.stringify({ status, rejectionReason, points: 25 }),
        }
      );
      setFeedback({
        type: 'success',
        msg: `${res.message}${res.pointsAwarded > 0 ? ` (+${res.pointsAwarded} pts awarded)` : ''}`,
      });
      await loadAdminData();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Report update failed.',
      });
    }
  };

  const toggleCounterStatus = async (counterId: number, currentStatus: string) => {
    const nextStatus = currentStatus === 'active' ? 'paused' : 'active';
    await setCounterStatus(counterId, nextStatus);
  };

  const setCounterStatus = async (counterId: number, status: 'active' | 'paused' | 'inactive') => {
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/counters/${counterId}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      setFeedback({
        type: 'success',
        msg: status === 'inactive' ? 'Counter removed from service.' : 'Counter status updated.',
      });
      await loadAdminData();
    } catch (error) {
      setFeedback({
        type: 'error',
        msg: error instanceof ApiError ? error.message : 'Unable to update counter.',
      });
    }
  };

  const handleAddCounter = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/admin/counters', {
        method: 'POST',
        body: JSON.stringify({
          departmentId: Number(newCounterDeptId),
          counterNumber: newCounterNum,
          label: newCounterLabel,
        }),
      });
      setNewCounterNum('');
      setNewCounterLabel('');
      setFeedback({ type: 'success', msg: 'New service counter added.' });
      await loadAdminData();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Failed to create counter.',
      });
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/admin/priority-policy', {
        method: 'PUT',
        body: JSON.stringify({
          seniorMinAge: Number(seniorAge),
          maxConsecutivePriorityCalls: Number(maxConsec),
          maxGeneralWaitGuardMin: Number(maxWaitGuard),
        }),
      });
      setFeedback({ type: 'success', msg: 'Fair priority queue policy updated.' });
      await loadAdminData();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Failed to update policy.',
      });
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/admin/staff', {
        method: 'POST',
        body: JSON.stringify({
          fullName: staffName,
          email: staffEmail,
          password: staffPassword,
          role: staffRole,
          departmentId: staffDepartmentId ? Number(staffDepartmentId) : null,
        }),
      });
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
      setStaffDepartmentId('');
      setFeedback({ type: 'success', msg: 'Staff operator account created.' });
      await loadAdminData();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Failed to create staff user.',
      });
    }
  };

  const toggleStaffActive = async (staffId: number, currentActive: number) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/staff/${staffId}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: currentActive !== 1 }),
      });
      setFeedback({
        type: 'success',
        msg: currentActive === 1 ? 'Staff account deactivated.' : 'Staff account approved and activated.',
      });
      await loadAdminData();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Failed to update staff status.',
      });
    }
  };

  const toggleDeviceSimulatedStatus = async (uid: string, current: string) => {
    const next = current === 'online' ? 'offline' : 'online';
    await apiFetch(`/api/admin/devices/${uid}/simulate-status`, {
      method: 'POST',
      body: JSON.stringify({ status: next }),
    });
    await loadAdminData();
  };

  const tabButton = (id: AdminTab, label: string, Icon: React.ElementType) => (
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
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D3DFEE] pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1A2639]">
            {isSuperAdmin ? t('admin.title') : 'Staff Operations'}
          </h1>
          <p className="text-xs text-[#4A5B73] mt-0.5">
            Signed in as{' '}
            <span className="font-semibold text-[#162B4D]">
              {user?.actorType === 'staff' ? `${user.full_name} (${user.role})` : ''}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Select Counter"
            value={selectedCounterId}
            onChange={(e) => setSelectedCounterId(Number(e.target.value))}
            className="px-3 py-2 text-xs font-semibold border border-[#C7D6E8] rounded-md bg-white text-[#1A2639]"
          >
            {data?.snapshot.counters.map((c) => (
              <option key={c.id} value={c.id}>
                Counter {c.counter_number} ({c.dept_name_en})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void callNextForCounter(selectedCounterId)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md whitespace-nowrap transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            {t('admin.callNext')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        {[
          {
            label: 'Waiting Queue',
            val: data?.kpis.waitingCount ?? 0,
            card: 'bg-[#EBF2FC] border-[#C2D4EC]',
            tone: 'text-[#162B4D]',
          },
          {
            label: 'Now Serving',
            val: data?.kpis.servingCount ?? 0,
            card: 'bg-[#E9F6F0] border-[#C6E5D7]',
            tone: 'text-[#165941]',
          },
          {
            label: 'Completed Today',
            val: data?.kpis.completedToday ?? 0,
            card: 'bg-white border-[#D3DFEE]',
            tone: 'text-[#1A2639]',
          },
          {
            label: 'Priority Pending',
            val: data?.kpis.pendingPriorityCount ?? 0,
            card: 'bg-[#FDF6E4] border-[#EAD7A4]',
            tone: 'text-[#5C410A]',
          },
          {
            label: 'Open Civic Reports',
            val: data?.kpis.openReportsCount ?? 0,
            card: 'bg-[#EFEFF9] border-[#D5D4EC]',
            tone: 'text-[#3B3766]',
          },
        ].map((k) => (
          <div key={k.label} className={`border rounded-xl p-4 ${k.card}`}>
            <div className="text-xs font-medium text-[#4A5B73]">{k.label}</div>
            <div className={`font-mono text-2xl font-bold mt-1 ${k.tone}`}>{k.val}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {visibleTabs.map((tabId) => {
          const tabDetails: Record<AdminTab, { label: string; icon: React.ElementType }> = {
            queue: { label: t('admin.tabQueue'), icon: ListOrdered },
            priority: { label: t('admin.tabPriority'), icon: HeartHandshake },
            reports: { label: t('admin.tabReports'), icon: FileWarning },
            config: { label: t('admin.tabConfig'), icon: Settings },
            analytics: { label: t('admin.tabAnalytics'), icon: BarChart3 },
            iot: { label: t('admin.tabIot'), icon: Cpu },
          };
          return tabButton(tabId, tabDetails[tabId].label, tabDetails[tabId].icon);
        })}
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

      {/* TAB 1: QUEUE OPERATIONS */}
      {tab === 'queue' && (
        <div className="bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-4">
          <h2 className="font-display font-bold text-lg text-[#1A2639]">
            Today&apos;s Live Queue &amp; Counter Actions
          </h2>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#D3DFEE] text-xs text-[#4A5B73] uppercase">
                  <th className="py-2 pr-3">Token</th>
                  <th className="py-2 pr-3">Citizen</th>
                  <th className="py-2 pr-3">Department / Service</th>
                  <th className="py-2 pr-3">Counter</th>
                  <th className="py-2 pr-3">Priority</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EDF7]">
                {data?.allTodayTokens.map((tok) => (
                  <tr key={tok.id} className="hover:bg-[#EBF2FC]/40">
                    <td className="py-2.5 pr-3 font-mono font-bold text-[#1A2639] whitespace-nowrap">
                      {tok.token_number}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-[#1A2639]">
                        {tok.first_name} {tok.last_name}
                      </div>
                      <div className="text-xs text-[#4A5B73] font-mono">{tok.mobile}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-[#1A2639]">{tok.service_name_en}</div>
                      <div className="text-xs text-[#4A5B73]">{tok.dept_name_en}</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#162B4D]">
                      Counter {tok.counter_number || 'TBD'}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-[#3B3766]">
                      {tok.priority_category}
                      {tok.priority_verified === 1 ? ' (Verified)' : ''}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-[#1A2639]">
                      {t(`status.${tok.status}`)}
                    </td>
                    <td className="py-2.5 whitespace-nowrap space-x-1.5">
                      {['serving', 'called'].includes(tok.status) && (
                        <>
                          <button
                            type="button"
                            onClick={() => void tokenAction(tok.id, 'recall')}
                            className="px-2 py-1 text-xs font-semibold border border-[#C7D6E8] rounded text-[#162B4D] bg-[#EBF2FC]/50 hover:bg-[#EBF2FC]"
                          >
                            {t('admin.recall')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void tokenAction(tok.id, 'complete')}
                            className="px-2 py-1 text-xs font-semibold bg-[#165941] text-white rounded hover:bg-[#0F4230]"
                          >
                            {t('admin.complete')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void tokenAction(tok.id, 'skip')}
                            className="px-2 py-1 text-xs font-semibold border border-[#EAD7A4] bg-[#FDF6E4] text-[#5C410A] rounded hover:bg-[#F8ECC8]"
                          >
                            {t('admin.skip')}
                          </button>
                        </>
                      )}
                      {['waiting', 'priority_verified'].includes(tok.status) && tok.counter_id && (
                        <button
                          type="button"
                          onClick={() => void callNextForCounter(tok.counter_id!)}
                          className="px-2 py-1 text-xs font-semibold bg-[#162B4D] text-white rounded hover:bg-[#10203B]"
                        >
                          Call Counter {tok.counter_number}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: PRIORITY VERIFICATION QUEUE */}
      {tab === 'priority' && (
        <div className="bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-4">
          <h2 className="font-display font-bold text-lg text-[#1A2639]">
            Pending Priority Assistance Verification Requests
          </h2>
          {data?.pendingPriority && data.pendingPriority.length > 0 ? (
            <div className="space-y-3">
              {data.pendingPriority.map((pr) => (
                <div
                  key={pr.id}
                  className="p-4 rounded-lg border border-[#EAD7A4] bg-[#FDF6E4]/65 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <div className="font-mono font-bold text-[#162B4D]">
                      {pr.token_number} &middot; {pr.category}
                    </div>
                    <div className="text-sm text-[#1A2639]">
                      {pr.first_name} {pr.last_name} (Age {pr.age}) &mdash; {pr.service_name_en}
                    </div>
                    {pr.reason && <div className="text-xs text-[#4A5B73] mt-0.5">Note: {pr.reason}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePriorityDecision(pr.id, 'approve')}
                      className="px-3 py-1.5 text-xs font-semibold bg-[#165941] hover:bg-[#0F4230] text-white rounded-md"
                    >
                      {t('admin.approve')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePriorityDecision(pr.id, 'reject')}
                      className="px-3 py-1.5 text-xs font-semibold border border-[#EBC3CC] bg-[#FCECEF] text-[#8E243B] rounded-md"
                    >
                      {t('admin.reject')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#4A5B73] py-6 text-center">
              No pending priority requests at this moment.
            </p>
          )}
        </div>
      )}

      {/* TAB 3: CIVIC REPORTS & REWARD VERIFICATION */}
      {tab === 'reports' && (
        <div className="bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-4">
          <h2 className="font-display font-bold text-lg text-[#1A2639]">
            Civic Issue Reports &amp; Reward Verification
          </h2>
          <div className="space-y-3">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="p-4 rounded-lg border border-[#D3DFEE] bg-[#FAFBFD] space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-[#3B3766] mr-2">
                      {rep.report_code}
                    </span>
                    <span className="font-semibold text-[#1A2639]">{rep.title}</span>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded bg-[#EFEFF9] border border-[#D5D4EC] text-[#3B3766]">
                    {t(`status.${rep.status}`)}
                  </span>
                </div>
                <p className="text-xs text-[#4A5B73]">{rep.description}</p>
                <div className="text-xs text-[#4A5B73]">
                  Location: {rep.location_address} &middot; Citizen: {rep.first_name}{' '}
                  {rep.last_name}
                </div>
                {rep.images.length > 0 && (
                  <div className="flex gap-2">
                    {rep.images.map((img) => (
                      <img
                        key={img.id}
                        src={img.file_path}
                        alt={rep.title}
                        className="w-20 h-20 object-cover rounded border border-[#D3DFEE]"
                      />
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {rep.status !== 'verified' && rep.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => void handleReportStatus(rep.id, 'verified')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#165941] hover:bg-[#0F4230] text-white rounded-md"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      {t('admin.verifyAward')} (+25 pts)
                    </button>
                  )}
                  {rep.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => void handleReportStatus(rep.id, 'resolved')}
                      className="px-3 py-1.5 text-xs font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md"
                    >
                      {t('admin.markResolved')}
                    </button>
                  )}
                  {rep.status !== 'rejected' && rep.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleReportStatus(
                          rep.id,
                          'rejected',
                          'Insufficient location detail or duplicate submission.'
                        )
                      }
                      className="px-3 py-1.5 text-xs font-semibold border border-[#EBC3CC] bg-[#FCECEF] text-[#8E243B] rounded-md"
                    >
                      {t('admin.reject')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: SERVICES, COUNTERS & PRIORITY POLICY */}
      {tab === 'config' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-4">
            <h2 className="font-display font-bold text-lg text-[#1A2639]">
              Counters &amp; Service Assignments
            </h2>
            <div className="space-y-2">
              {data?.snapshot.counters.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between p-3 rounded-lg border border-[#D3DFEE] bg-[#FAFBFD] text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#1A2639]">{c.label}</div>
                    <div className="text-[#4A5B73]">{c.dept_name_en}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {c.status !== 'inactive' && (
                      <button
                        type="button"
                        onClick={() => void toggleCounterStatus(c.id, c.status)}
                        className="rounded border border-[#E5D1BA] bg-[#FFF0DC] px-3 py-1 font-semibold text-[#79031B]"
                      >
                        {c.status === 'active' ? 'Pause' : 'Resume'}
                      </button>
                    )}
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          void setCounterStatus(c.id, c.status === 'inactive' ? 'active' : 'inactive')
                        }
                        className="rounded border border-[#E5D1BA] bg-[#FFF0DC] px-3 py-1 font-semibold text-[#79031B]"
                      >
                        {c.status === 'inactive' ? 'Restore' : 'Remove'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddCounter} className="pt-4 border-t border-[#D3DFEE] space-y-3">
              <h3 className="text-sm font-bold text-[#1A2639]">Add Service Counter</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={newCounterDeptId}
                  onChange={(e) => setNewCounterDeptId(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-[#C7D6E8] rounded-md bg-[#FAFBFD]"
                >
                  {data?.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} - {d.name_en}
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Number (e.g. 08)"
                  value={newCounterNum}
                  onChange={(e) => setNewCounterNum(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
                />
                <input
                  required
                  placeholder="Label"
                  value={newCounterLabel}
                  onChange={(e) => setNewCounterLabel(e.target.value)}
                  className="px-2.5 py-2 text-xs border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md"
              >
                Create Counter
              </button>
            </form>
          </div>

          <form
            onSubmit={handleSavePolicy}
            className="lg:col-span-5 bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-4"
          >
            <h2 className="font-display font-bold text-lg text-[#1A2639]">
              Fair Priority Queue Policy
            </h2>
            <div>
              <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                Senior Citizen Minimum Age
              </label>
              <input
                type="number"
                min={55}
                max={80}
                value={seniorAge}
                onChange={(e) => setSeniorAge(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                Max Consecutive Priority Calls Before 1 General Turn
              </label>
              <input
                type="number"
                min={1}
                max={5}
                value={maxConsec}
                onChange={(e) => setMaxConsec(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A2639] mb-1">
                General Queue Max Wait Safeguard (minutes)
              </label>
              <input
                type="number"
                min={15}
                max={120}
                value={maxWaitGuard}
                onChange={(e) => setMaxWaitGuard(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
              />
            </div>
            {isSuperAdmin && (
              <button
                type="submit"
                className="w-full py-2.5 text-xs font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md"
              >
                Save Policy Settings
              </button>
            )}
          </form>
        </div>
      )}

      {/* TAB 5: ANALYTICS & CSV EXPORT */}
      {tab === 'analytics' && (
        <div className="bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md border capitalize ${
                    period === p
                      ? 'bg-[#162B4D] text-white border-[#162B4D]'
                      : 'bg-white text-[#1A2639] border-[#D3DFEE] hover:bg-[#EBF2FC]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <a
              href="/api/admin/reports/export"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#165941] text-white rounded-md hover:bg-[#0F4230]"
            >
              <Download className="w-3.5 h-3.5" />
              {t('admin.exportCsv')}
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h3 className="font-display font-bold text-sm text-[#1A2639] mb-2">
                Department Throughput
              </h3>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#D3DFEE] text-[#4A5B73]">
                    <th className="py-2">Dept</th>
                    <th className="py-2">Total</th>
                    <th className="py-2">Completed</th>
                    <th className="py-2">Avg Wait</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EDF7]">
                  {analytics?.byDepartment.map((d, idx) => (
                    <tr key={idx}>
                      <td className="py-2 font-medium text-[#1A2639]">
                        {String(d.code)} - {String(d.name_en)}
                      </td>
                      <td className="py-2 font-mono">{String(d.total_tokens || 0)}</td>
                      <td className="py-2 font-mono">{String(d.completed_tokens || 0)}</td>
                      <td className="py-2 font-mono">{String(d.avg_wait_min || 0)}m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="font-display font-bold text-sm text-[#1A2639] mb-2">
                Counter Utilization
              </h3>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#D3DFEE] text-[#4A5B73]">
                    <th className="py-2">Counter</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Handled</th>
                    <th className="py-2">Completed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EDF7]">
                  {analytics?.byCounter.map((c, idx) => (
                    <tr key={idx}>
                      <td className="py-2 font-medium text-[#1A2639]">{String(c.label)}</td>
                      <td className="py-2">{String(c.status)}</td>
                      <td className="py-2 font-mono">{String(c.handled_tokens || 0)}</td>
                      <td className="py-2 font-mono">{String(c.completed_tokens || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: ESP32 IOT MONITOR & STAFF RBAC */}
      {tab === 'iot' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-[#1A2639]">
                ESP32 Display &amp; Speaker Nodes
              </h2>
              <Activity className="w-4 h-4 text-[#165941]" />
            </div>

            {latestOled && (
              <div className="bg-[#101D30] text-[#9FE3C8] rounded-lg p-4 font-mono text-xs space-y-1 border border-[#22395E]">
                <div className="text-[#9BB0CB]">Latest Broadcast Payload:</div>
                <div className="text-white font-bold">{latestOled.line1}</div>
                <div>{latestOled.line2}</div>
                <div className="text-[#A9C9F5]">{latestOled.line3}</div>
                <div className="text-[#F7DBA7]">{latestOled.line4}</div>
              </div>
            )}

            <div className="space-y-2.5">
              {data?.devices.map((dv) => (
                <div
                  key={dv.id}
                  className="p-3.5 rounded-lg border border-[#D3DFEE] bg-[#FAFBFD] flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-[#1A2639]">{dv.device_uid}</div>
                    <div className="text-[#1A2639]">{dv.name}</div>
                    <div className="text-[#4A5B73]">
                      Counter: {dv.counter_number || 'Main Hall'} &middot; FW {dv.firmware_version}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleDeviceSimulatedStatus(dv.device_uid, dv.status)}
                    className={`px-2.5 py-1 font-mono font-semibold rounded border ${
                      dv.status === 'online'
                        ? 'bg-[#E9F6F0] text-[#165941] border-[#C6E5D7]'
                        : 'bg-[#FCECEF] text-[#8E243B] border-[#EBC3CC]'
                    }`}
                  >
                    {dv.status.toUpperCase()}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#162B4D]" />
              <h2 className="font-display font-bold text-lg text-[#1A2639]">
                Municipal Staff Accounts (RBAC)
              </h2>
            </div>

            {isSuperAdmin ? (
              <>
                <div className="space-y-2">
                  {staffList.map((st) => (
                    <div
                      key={st.id}
                      className="p-2.5 rounded-lg border border-[#D3DFEE] bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#1A2639] truncate">{st.full_name}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border whitespace-nowrap ${
                              st.is_active === 1
                                ? 'bg-[#E9F6F0] text-[#165941] border-[#C6E5D7]'
                                : 'bg-[#FDF6E4] text-[#5C410A] border-[#EAD7A4]'
                            }`}
                          >
                            {st.is_active === 1 ? 'ACTIVE' : 'INACTIVE'}
                          </span>
                        </div>
                        <div className="text-[#4A5B73] truncate">{st.email}</div>
                        {st.department_name && (
                          <div className="text-[#705D53]">{st.department_name}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-semibold text-[#3B3766]">{st.role}</span>
                        {st.id !== user?.id && (
                          <button
                            type="button"
                            onClick={() => void toggleStaffActive(st.id, st.is_active)}
                            className={`px-2 py-1 text-[11px] font-semibold rounded border whitespace-nowrap ${
                              st.is_active === 1
                                ? 'bg-white text-[#8E243B] border-[#EBC3CC] hover:bg-[#FCECEF]'
                                : 'bg-[#165941] text-white border-[#165941] hover:bg-[#0F4230]'
                            }`}
                          >
                            {st.is_active === 1 ? 'Remove Access' : 'Restore Access'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={handleCreateStaff}
                  className="pt-4 border-t border-[#D3DFEE] space-y-2.5"
                >
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#1A2639]">
                    Create Staff / Operator Account
                  </h3>
                  <input
                    required
                    placeholder="Full Name"
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
                  />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      required
                      type="email"
                      placeholder="Email"
                      value={staffEmail}
                      onChange={(e) => setStaffEmail(e.target.value)}
                      className="px-3 py-2 text-xs border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
                    />
                    <select
                      value={staffRole}
                      onChange={(e) => setStaffRole(e.target.value)}
                      className="px-3 py-2 text-xs border border-[#C7D6E8] rounded-md bg-[#FAFBFD]"
                    >
                      <option value="counter_operator">Counter Operator</option>
                      <option value="department_admin">Department Admin</option>
                      <option value="supervisor">Supervisor</option>
                    </select>
                    <select
                      value={staffDepartmentId}
                      onChange={(event) => setStaffDepartmentId(event.target.value)}
                      className="px-3 py-2 text-xs border border-[#C7D6E8] rounded-md bg-[#FAFBFD]"
                    >
                      <option value="">All Departments</option>
                      {data?.departments.map((department) => (
                        <option key={department.id} value={department.id}>
                          {department.code} - {department.name_en}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    required
                    type="password"
                    placeholder="Strong Password (8+ chars, upper/lower/digit)"
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#C7D6E8] bg-[#FAFBFD] rounded-md"
                  />
                  <button
                    type="submit"
                    className="w-full py-2 text-xs font-semibold bg-[#162B4D] hover:bg-[#10203B] text-white rounded-md"
                  >
                    Create Staff Account
                  </button>
                </form>
              </>
            ) : (
              <p className="text-xs text-[#4A5B73]">
                Staff account creation is restricted to Super Administrators.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
