import { MonthlyFollowUp } from '../types';

export const isReportEditDeadlinePassed = (
  year: number,
  month: number,
  now: Date = new Date()
): boolean => {
  const firstDayOfNextMonth = new Date(year, month, 1);
  return now.getTime() >= firstDayOfNextMonth.getTime();
};

export const isPreviousReportMonth = (
  year: number,
  month: number,
  now: Date = new Date()
): boolean => {
  const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return year === previousMonth.getFullYear() && month === previousMonth.getMonth() + 1;
};

export const getActiveReportEditExpiration = (
  entry: MonthlyFollowUp | undefined,
  hostId: string,
  now: Date = new Date()
): string | undefined => {
  if (!entry || entry.accompagnateurId !== hostId) return undefined;

  const request = entry?.reportEditRequest;
  if (request?.status === 'approved' && request.requestedById === hostId) {
    const expiresAt = request.accessExpiresAt
      ? new Date(request.accessExpiresAt).getTime()
      : Number(request.accessExpiresAtMillis);
    if (Number.isFinite(expiresAt) && now.getTime() < expiresAt) {
      return request.accessExpiresAt || new Date(expiresAt).toISOString();
    }
  }

  const unlock = entry.reportEditUnlock;
  if (unlock && unlock.teamId === entry.teamId) {
    const expiresAt = unlock.accessExpiresAt
      ? new Date(unlock.accessExpiresAt).getTime()
      : Number(unlock.accessExpiresAtMillis);
    if (Number.isFinite(expiresAt) && now.getTime() < expiresAt) {
      return unlock.accessExpiresAt || new Date(expiresAt).toISOString();
    }
  }

  return undefined;
};

export const hasActiveReportEditAccess = (
  entry: MonthlyFollowUp | undefined,
  hostId: string,
  now: Date = new Date()
): boolean => Boolean(getActiveReportEditExpiration(entry, hostId, now));
