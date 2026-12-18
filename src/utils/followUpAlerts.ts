import { MonthlyFollowUp, NewSoul } from '../types';
import { frequencyToMonthlyScore } from '../data/churchConstants';
import { formatShortDateFr, parseDateTimestamp } from './date';

export interface AutomaticFollowUpAlert {
  id: string;
  type: 'first-contact' | 'next-contact' | 'weekly-frequency';
  soulId: string;
  soulName: string;
  date: string;
  message: string;
}

const getLocalDate = (value: string): Date | null => {
  if (!value.trim()) return null;
  const timestamp = parseDateTimestamp(value);
  if (!timestamp) return null;

  const parsed = new Date(timestamp);
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

const getDayNumber = (date: Date): number =>
  Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);

const toIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;

export const getAutomaticFollowUpAlerts = (
  souls: NewSoul[],
  followUps: MonthlyFollowUp[],
  now: Date = new Date()
): AutomaticFollowUpAlert[] => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayNumber = getDayNumber(today);
  const alerts: AutomaticFollowUpAlert[] = [];

  souls.forEach((soul) => {
    const soulName = `${soul.firstNames} ${soul.lastName}`.trim();
    const registrationDate = getLocalDate(soul.receptionDate || soul.createdAt);

    if (soul.discipolat?.status !== '1er Contact' && registrationDate) {
      const daysSinceRegistration = todayNumber - getDayNumber(registrationDate);
      if (daysSinceRegistration >= 2) {
        const dueDate = new Date(
          registrationDate.getFullYear(),
          registrationDate.getMonth(),
          registrationDate.getDate() + 2
        );
        alerts.push({
          id: `first-contact-${soul.id}`,
          type: 'first-contact',
          soulId: soul.id,
          soulName,
          date: toIsoDate(dueDate),
          message: `Premier contact à effectuer : l’âme n’a pas encore été contactée depuis le ${formatShortDateFr(
            registrationDate
          )}.`,
        });
      }
    }

    const nextContactDate = soul.nextContactDate
      ? getLocalDate(soul.nextContactDate)
      : null;
    if (nextContactDate && getDayNumber(nextContactDate) - todayNumber === 1) {
      alerts.push({
        id: `next-contact-${soul.id}`,
        type: 'next-contact',
        soulId: soul.id,
        soulName,
        date: toIsoDate(today),
        message: `Contact convenu demain (${formatShortDateFr(nextContactDate)}).`,
      });
    }

    if (today.getDay() === 5) {
      const monthEntry = followUps.find(
        (entry) =>
          entry.soulId === soul.id &&
          entry.year === today.getFullYear() &&
          entry.month === today.getMonth() + 1
      );
      const frequency = monthEntry?.contactFrequency || '0/M';
      if (frequencyToMonthlyScore(frequency) < 3) {
        alerts.push({
          id: `weekly-frequency-${soul.id}`,
          type: 'weekly-frequency',
          soulId: soul.id,
          soulName,
          date: toIsoDate(today),
          message: `Fréquence de contact ${frequency} : une relance est à prévoir (seuil attendu : 3/M).`,
        });
      }
    }
  });

  return alerts.sort((a, b) => a.date.localeCompare(b.date) || a.soulName.localeCompare(b.soulName));
};
