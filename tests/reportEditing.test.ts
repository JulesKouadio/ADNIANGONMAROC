import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MonthlyFollowUp } from '../src/types';
import {
  getActiveReportEditExpiration,
  hasActiveReportEditAccess,
  isPreviousReportMonth,
  isReportEditDeadlinePassed,
} from '../src/utils/reportEditing';

const reportEntry = (updates: Partial<MonthlyFollowUp> = {}): MonthlyFollowUp => ({
  id: 'follow-up',
  soulId: 'soul',
  soulName: 'Test',
  teamId: 'team-a',
  accompagnateurId: 'owner-a',
  accompagnateurName: 'Accompagnateur',
  year: 2026,
  month: 5,
  contactFrequency: '1/M',
  plefP: 0,
  plefL: 0,
  plefE: 0,
  plefF: 0,
  report: 'Rapport existant',
  createdAt: '',
  updatedAt: '',
  ...updates,
});

test('locks a report at the start of the following month', () => {
  assert.equal(isReportEditDeadlinePassed(2026, 5, new Date(2026, 5, 1, 0, 0, 0, 0)), true);
  assert.equal(isReportEditDeadlinePassed(2026, 5, new Date(2026, 4, 31, 23, 59, 59, 999)), false);
  assert.equal(isReportEditDeadlinePassed(2025, 12, new Date(2026, 0, 1, 0, 0, 0, 0)), true);
});

test('recognizes only the previous calendar month, including year rollover', () => {
  assert.equal(isPreviousReportMonth(2026, 5, new Date(2026, 5, 15)), true);
  assert.equal(isPreviousReportMonth(2026, 4, new Date(2026, 5, 15)), false);
  assert.equal(isPreviousReportMonth(2025, 12, new Date(2026, 0, 15)), true);
});

test('accepts active access from a Responsable approval or a Chef d’équipe grant only for the owner', () => {
  const now = new Date(2026, 5, 15);
  const approvedEntry = reportEntry({
    reportEditRequest: {
      requestedById: 'owner-a',
      requestedByName: 'Owner',
      requestedAt: '',
      reason: '',
      status: 'approved',
      accessExpiresAt: new Date(2026, 5, 20).toISOString(),
    },
  });
  const unlockedEntry = reportEntry({
    reportEditUnlock: {
      teamId: 'team-a',
      accompagnateurId: 'owner-a',
      grantedById: 'chef-a',
      grantedByName: 'Chef',
      grantedAt: '',
      accessExpiresAt: new Date(2026, 5, 20).toISOString(),
      accessExpiresAtMillis: new Date(2026, 5, 20).getTime(),
    },
  });

  assert.equal(hasActiveReportEditAccess(approvedEntry, 'owner-a', now), true);
  assert.equal(hasActiveReportEditAccess(unlockedEntry, 'owner-a', now), true);
  assert.equal(hasActiveReportEditAccess(unlockedEntry, 'other-owner', now), false);
  assert.equal(getActiveReportEditExpiration(unlockedEntry, 'owner-a', now), new Date(2026, 5, 20).toISOString());
  assert.equal(hasActiveReportEditAccess(unlockedEntry, 'owner-a', new Date(2026, 5, 20)), false);
});
