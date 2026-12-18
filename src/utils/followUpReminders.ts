import { ReminderRecurrence } from '../types';

const parseLocalDate = (date: string): Date => {
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new Error('Date de rappel invalide.');

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const parsed = new Date(year, month, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month ||
    parsed.getDate() !== day
  ) {
    throw new Error('Date de rappel invalide.');
  }
  return parsed;
};

const toIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;

const addDays = (date: Date, days: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const getDateInMonth = (year: number, month: number, day: number): Date =>
  new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));

export const getNextReminderDate = (
  date: string,
  recurrence: Exclude<ReminderRecurrence, 'none'>,
  now: Date = new Date(),
  recurrenceDayOfMonth?: number
): string => {
  const scheduledDate = parseLocalDate(date);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (recurrence === 'daily') {
    return toIsoDate(addDays(scheduledDate > today ? scheduledDate : today, 1));
  }

  if (recurrence === 'weekly') {
    if (scheduledDate > today) return toIsoDate(addDays(scheduledDate, 7));
    const daysUntilNextOccurrence = (scheduledDate.getDay() - today.getDay() + 7) % 7 || 7;
    return toIsoDate(addDays(today, daysUntilNextOccurrence));
  }

  const dayOfMonth = recurrenceDayOfMonth ?? scheduledDate.getDate();
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) {
    throw new Error('Jour de récurrence mensuelle invalide.');
  }

  if (scheduledDate > today) {
    return toIsoDate(getDateInMonth(
      scheduledDate.getFullYear(),
      scheduledDate.getMonth() + 1,
      dayOfMonth
    ));
  }

  const thisMonthOccurrence = getDateInMonth(today.getFullYear(), today.getMonth(), dayOfMonth);
  if (thisMonthOccurrence > today) return toIsoDate(thisMonthOccurrence);
  return toIsoDate(getDateInMonth(today.getFullYear(), today.getMonth() + 1, dayOfMonth));
};
