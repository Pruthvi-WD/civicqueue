export type PriorityCategory =
  | 'general'
  | 'senior_citizen'
  | 'differently_abled'
  | 'emergency';

export type QueueStatus =
  | 'booked'
  | 'waiting'
  | 'priority_verified'
  | 'called'
  | 'serving'
  | 'completed'
  | 'skipped'
  | 'cancelled';

export interface CounterLoadInput {
  id: number;
  counterNumber: string;
  label: string;
  status: 'active' | 'paused' | 'inactive';
  supportsPriority: boolean;
  waitingCount: number;
  servingCount: number;
  estimatedServiceDurationMin: number;
  priorityWaitingCount: number;
}

export interface CounterAllocationResult {
  counterId: number;
  counterNumber: string;
  label: string;
  estimatedWaitMin: number;
  workloadScoreMin: number;
}

export interface QueueCandidateToken {
  id: number;
  tokenNumber: string;
  status: QueueStatus;
  priorityCategory: PriorityCategory;
  priorityVerified: boolean;
  dailySequence: number;
  waitingMinutes: number;
  createdAt: string;
}

export interface PriorityPolicyConfig {
  seniorMinAge: number;
  maxConsecutivePriorityCalls: number;
  maxGeneralWaitGuardMin: number;
}

export const DEFAULT_PRIORITY_POLICY: PriorityPolicyConfig = {
  seniorMinAge: 60,
  maxConsecutivePriorityCalls: 2,
  maxGeneralWaitGuardMin: 45,
};

/**
 * Least-Busy-Counter Allocation Algorithm
 * Evaluates active compatible counters using total estimated workload minutes
 * (waiting + serving tokens * estimated duration + priority overhead) rather than raw count alone.
 */
export function selectLeastBusyCounter(
  counters: CounterLoadInput[],
  isPriorityToken: boolean
): CounterAllocationResult | null {
  const eligible = counters.filter((c) => {
    if (c.status !== 'active') return false;
    if (isPriorityToken && !c.supportsPriority) {
      // Fall back to any active counter only if no priority-capable counter exists
      return false;
    }
    return true;
  });

  const pool =
    eligible.length > 0
      ? eligible
      : counters.filter((c) => c.status === 'active');

  if (pool.length === 0) {
    return null;
  }

  let best: CounterAllocationResult | null = null;

  for (const counter of pool) {
    const activeServingLoad =
      counter.servingCount * Math.ceil(counter.estimatedServiceDurationMin * 0.6);
    const waitingLoad =
      counter.waitingCount * counter.estimatedServiceDurationMin;
    const priorityOverhead = counter.priorityWaitingCount * 3;
    const workloadScoreMin = activeServingLoad + waitingLoad + priorityOverhead;

    if (
      !best ||
      workloadScoreMin < best.workloadScoreMin ||
      (workloadScoreMin === best.workloadScoreMin &&
        counter.waitingCount <
          (pool.find((p) => p.id === best!.counterId)?.waitingCount ?? 999))
    ) {
      best = {
        counterId: counter.id,
        counterNumber: counter.counterNumber,
        label: counter.label,
        estimatedWaitMin: Math.max(5, workloadScoreMin),
        workloadScoreMin,
      };
    }
  }

  return best;
}

/**
 * Fair Priority Queue Scheduling Algorithm:
 * 1. Verified emergency cases take immediate precedence (auditable staff override).
 * 2. Maximum-wait safeguard: if a general citizen has waited >= maxGeneralWaitGuardMin,
 *    serve the general citizen next so general queues never starve.
 * 3. Alternation policy: serve up to maxConsecutivePriorityCalls (default 2) verified
 *    senior_citizen / differently_abled tokens consecutively, then 1 general citizen if waiting.
 * 4. If no eligible priority token is waiting, call general.
 * 5. If no general token is waiting, continue calling eligible priority tokens.
 */
export function selectNextQueueToken(
  waitingTokens: QueueCandidateToken[],
  consecutivePriorityCalls: number,
  policy: PriorityPolicyConfig = DEFAULT_PRIORITY_POLICY
): {
  selectedToken: QueueCandidateToken | null;
  nextConsecutivePriorityCalls: number;
  selectionReason: string;
} {
  const queue = waitingTokens
    .filter((t) => t.status === 'waiting' || t.status === 'priority_verified')
    .sort((a, b) => a.dailySequence - b.dailySequence);

  if (queue.length === 0) {
    return {
      selectedToken: null,
      nextConsecutivePriorityCalls: consecutivePriorityCalls,
      selectionReason: 'No waiting tokens in queue',
    };
  }

  // 1. Verified emergency override
  const emergencyToken = queue.find(
    (t) => t.priorityCategory === 'emergency' && t.priorityVerified
  );
  if (emergencyToken) {
    return {
      selectedToken: emergencyToken,
      nextConsecutivePriorityCalls: consecutivePriorityCalls,
      selectionReason: 'Verified emergency priority override',
    };
  }

  const eligiblePriority = queue.filter(
    (t) =>
      (t.priorityCategory === 'senior_citizen' ||
        t.priorityCategory === 'differently_abled') &&
      t.priorityVerified
  );
  const generalQueue = queue.filter(
    (t) =>
      t.priorityCategory === 'general' ||
      !t.priorityVerified
  );

  // 2. Maximum-wait safeguard for general citizens
  const starvedGeneral = generalQueue.find(
    (t) => t.waitingMinutes >= policy.maxGeneralWaitGuardMin
  );
  if (starvedGeneral) {
    return {
      selectedToken: starvedGeneral,
      nextConsecutivePriorityCalls: 0,
      selectionReason: 'General queue maximum waiting-time safeguard triggered',
    };
  }

  // 3. Fair alternation: max 2 consecutive priority calls when general citizens are waiting
  if (eligiblePriority.length > 0 && generalQueue.length > 0) {
    if (consecutivePriorityCalls < policy.maxConsecutivePriorityCalls) {
      return {
        selectedToken: eligiblePriority[0],
        nextConsecutivePriorityCalls: consecutivePriorityCalls + 1,
        selectionReason: `Priority slot (${consecutivePriorityCalls + 1} of ${policy.maxConsecutivePriorityCalls} before general rotation)`,
      };
    }
    return {
      selectedToken: generalQueue[0],
      nextConsecutivePriorityCalls: 0,
      selectionReason: 'Fair rotation general citizen turn after consecutive priority calls',
    };
  }

  // 4. Only priority or only general waiting
  if (eligiblePriority.length > 0) {
    return {
      selectedToken: eligiblePriority[0],
      nextConsecutivePriorityCalls: consecutivePriorityCalls + 1,
      selectionReason: 'Only verified priority citizens currently waiting',
    };
  }

  return {
    selectedToken: generalQueue[0],
    nextConsecutivePriorityCalls: 0,
    selectionReason: 'Standard general FIFO sequence',
  };
}

export function formatTokenNumber(deptCode: string, dailySequence: number): string {
  const cleanDept = deptCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || 'GEN';
  return `DCC-${cleanDept}-${String(dailySequence).padStart(3, '0')}`;
}

export function validateIndianMobile(mobile: string): boolean {
  const normalized = mobile.replace(/[\s-]/g, '').replace(/^\+91/, '');
  return /^[6-9]\d{9}$/.test(normalized);
}

export function normalizeIndianMobile(mobile: string): string {
  const digits = mobile.replace(/[\s-]/g, '').replace(/^\+91/, '');
  return `+91${digits}`;
}

export function validateEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include uppercase, lowercase, and at least one number.';
  }
  return null;
}
