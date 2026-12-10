import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QueueCandidateToken,
  formatTokenNumber,
  selectLeastBusyCounter,
  selectNextQueueToken,
  validateEmailFormat,
  validateIndianMobile,
  validatePasswordStrength,
} from './queueEngine';

test('selectLeastBusyCounter picks counter with lowest estimated workload minutes, not lowest count', () => {
  const result = selectLeastBusyCounter(
    [
      {
        id: 1,
        counterNumber: '01',
        label: 'Counter 1',
        status: 'active',
        supportsPriority: true,
        waitingCount: 2,
        servingCount: 1,
        estimatedServiceDurationMin: 30, // 60 + 18 = 78 min workload
        priorityWaitingCount: 0,
      },
      {
        id: 2,
        counterNumber: '02',
        label: 'Counter 2',
        status: 'active',
        supportsPriority: true,
        waitingCount: 3,
        servingCount: 1,
        estimatedServiceDurationMin: 10, // 30 + 6 = 36 min workload (lower!)
        priorityWaitingCount: 0,
      },
    ],
    false
  );

  assert.equal(result?.counterId, 2);
  assert.equal(result?.counterNumber, '02');
});

test('selectLeastBusyCounter skips paused and inactive counters and returns null if none active', () => {
  const activeOnly = selectLeastBusyCounter(
    [
      {
        id: 1,
        counterNumber: '01',
        label: 'Counter 1',
        status: 'paused',
        supportsPriority: true,
        waitingCount: 0,
        servingCount: 0,
        estimatedServiceDurationMin: 15,
        priorityWaitingCount: 0,
      },
      {
        id: 2,
        counterNumber: '02',
        label: 'Counter 2',
        status: 'active',
        supportsPriority: true,
        waitingCount: 2,
        servingCount: 0,
        estimatedServiceDurationMin: 15,
        priorityWaitingCount: 0,
      },
    ],
    false
  );
  assert.equal(activeOnly?.counterId, 2);

  const noneActive = selectLeastBusyCounter(
    [
      {
        id: 1,
        counterNumber: '01',
        label: 'Counter 1',
        status: 'inactive',
        supportsPriority: true,
        waitingCount: 0,
        servingCount: 0,
        estimatedServiceDurationMin: 15,
        priorityWaitingCount: 0,
      },
    ],
    false
  );
  assert.equal(noneActive, null);
});

test('selectNextQueueToken enforces 2 priority then 1 general fair alternation and emergency override', () => {
  const tokens: QueueCandidateToken[] = [
    {
      id: 1,
      tokenNumber: 'DCC-REV-001',
      status: 'waiting',
      priorityCategory: 'general',
      priorityVerified: false,
      dailySequence: 1,
      waitingMinutes: 10,
      createdAt: '2026-12-07T10:00:00Z',
    },
    {
      id: 2,
      tokenNumber: 'DCC-REV-002',
      status: 'priority_verified',
      priorityCategory: 'senior_citizen',
      priorityVerified: true,
      dailySequence: 2,
      waitingMinutes: 8,
      createdAt: '2026-12-07T10:02:00Z',
    },
    {
      id: 3,
      tokenNumber: 'DCC-REV-003',
      status: 'priority_verified',
      priorityCategory: 'differently_abled',
      priorityVerified: true,
      dailySequence: 3,
      waitingMinutes: 5,
      createdAt: '2026-12-07T10:05:00Z',
    },
  ];

  // Call 1: Priority (consecutive 0 -> 1)
  const step1 = selectNextQueueToken(tokens, 0);
  assert.equal(step1.selectedToken?.id, 2);
  assert.equal(step1.nextConsecutivePriorityCalls, 1);

  // Call 2: Priority (consecutive 1 -> 2)
  const step2 = selectNextQueueToken(
    tokens.filter((t) => t.id !== 2),
    step1.nextConsecutivePriorityCalls
  );
  assert.equal(step2.selectedToken?.id, 3);
  assert.equal(step2.nextConsecutivePriorityCalls, 2);

  // Call 3: General citizen turn (consecutive resets to 0)
  const step3 = selectNextQueueToken(tokens, 2);
  assert.equal(step3.selectedToken?.id, 1);
  assert.equal(step3.nextConsecutivePriorityCalls, 0);

  // Emergency verified overrides even when consecutive < 2
  const withEmergency: QueueCandidateToken[] = [
    ...tokens,
    {
      id: 4,
      tokenNumber: 'DCC-REV-004',
      status: 'priority_verified',
      priorityCategory: 'emergency',
      priorityVerified: true,
      dailySequence: 4,
      waitingMinutes: 1,
      createdAt: '2026-12-07T10:09:00Z',
    },
  ];
  const emergencyPick = selectNextQueueToken(withEmergency, 0);
  assert.equal(emergencyPick.selectedToken?.id, 4);
});

test('selectNextQueueToken respects max-wait safeguard for general citizens', () => {
  const tokens: QueueCandidateToken[] = [
    {
      id: 1,
      tokenNumber: 'DCC-REV-001',
      status: 'waiting',
      priorityCategory: 'general',
      priorityVerified: false,
      dailySequence: 1,
      waitingMinutes: 46, // Exceeds 45m safeguard
      createdAt: '2026-12-07T09:15:00Z',
    },
    {
      id: 2,
      tokenNumber: 'DCC-REV-002',
      status: 'priority_verified',
      priorityCategory: 'senior_citizen',
      priorityVerified: true,
      dailySequence: 2,
      waitingMinutes: 3,
      createdAt: '2026-12-07T09:58:00Z',
    },
  ];

  const pick = selectNextQueueToken(tokens, 0);
  assert.equal(pick.selectedToken?.id, 1);
  assert.equal(pick.nextConsecutivePriorityCalls, 0);
});

test('token formatting and Indian citizen registration validators work accurately', () => {
  assert.equal(formatTokenNumber('rev', 1), 'DCC-REV-001');
  assert.equal(formatTokenNumber('BND', 24), 'DCC-BND-024');

  assert.equal(validateIndianMobile('9845012345'), true);
  assert.equal(validateIndianMobile('+91 9845012345'), true);
  assert.equal(validateIndianMobile('1234567890'), false);

  assert.equal(validateEmailFormat('citizen@davangere.in'), true);
  assert.equal(validateEmailFormat('invalid-email'), false);

  assert.equal(validatePasswordStrength('weak'), 'Password must be at least 8 characters long.');
  assert.equal(validatePasswordStrength('CivicPass1'), null);
});
