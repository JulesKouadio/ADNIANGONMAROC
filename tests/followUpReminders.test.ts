import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getNextReminderDate } from '../src/utils/followUpReminders';

test('advances daily reminders from today when the scheduled date is overdue', () => {
  assert.equal(
    getNextReminderDate('2026-03-08', 'daily', new Date(2026, 2, 10)),
    '2026-03-11'
  );
  assert.equal(
    getNextReminderDate('2026-03-12', 'daily', new Date(2026, 2, 10)),
    '2026-03-13'
  );
});

test('keeps weekly reminders on the same weekday after a late completion', () => {
  assert.equal(
    getNextReminderDate('2026-03-02', 'weekly', new Date(2026, 2, 10)),
    '2026-03-16'
  );
});

test('keeps the original day for monthly reminders and clamps short months', () => {
  assert.equal(
    getNextReminderDate('2026-02-28', 'monthly', new Date(2026, 1, 28), 31),
    '2026-03-31'
  );
  assert.equal(
    getNextReminderDate('2026-03-31', 'monthly', new Date(2026, 2, 10), 31),
    '2026-04-30'
  );
});

test('rejects invalid reminder dates and monthly recurrence days', () => {
  assert.throws(() =>
    getNextReminderDate('2026-02-30', 'daily', new Date(2026, 2, 1))
  );
  assert.throws(() =>
    getNextReminderDate('2026-03-10', 'monthly', new Date(2026, 2, 10), 0)
  );
});
