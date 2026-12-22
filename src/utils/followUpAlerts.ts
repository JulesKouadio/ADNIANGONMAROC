import { MonthlyFollowUp, NewSoul } from '../types';
import { frequencyToMonthlyScore, MONTHS_FR } from '../data/churchConstants';
import { formatShortDateFr, parseDateTimestamp } from './date';

export type AutomaticFollowUpAlertType =
  | 'first-contact'
  | 'next-contact'
  | 'weekly-frequency'
  | 'plef-drop'
  | 'plef-stagnation'
  | 'plef-missing';

export interface AutomaticFollowUpAlert {
  id: string;
  type: AutomaticFollowUpAlertType;
  severity?: 'high' | 'medium';
  soulId: string;
  soulName: string;
  date: string;
  message: string;
}

export interface PlefAlertResult {
  id: string;
  type: 'plef-drop' | 'plef-stagnation' | 'plef-missing';
  severity: 'high' | 'medium';
  title: string;
  message: string;
  date: string;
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

const getPlefTotal = (entry: MonthlyFollowUp): number =>
  entry.plefP + entry.plefL + entry.plefE + entry.plefF;

const getMonthIndex = (year: number, month: number): number => year * 12 + (month - 1);

const formatMonthYearFr = (year: number, month: number): string => {
  const monthLabel = MONTHS_FR.find((item) => item.value === month)?.label || String(month);
  return `${monthLabel} ${year}`;
};

export const computePlefAlertsForSoul = (
  soul: NewSoul,
  followUps: MonthlyFollowUp[],
  now: Date = new Date()
): PlefAlertResult[] => {
  if (soul.followUpState === 'ferme') return [];

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayIso = toIsoDate(today);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;
  const currentMonthIdx = getMonthIndex(currentYear, currentMonth);

  const soulEntries = followUps
    .filter(
      (entry) =>
        entry.soulId === soul.id &&
        getMonthIndex(entry.year, entry.month) <= currentMonthIdx
    )
    .sort((a, b) => (a.year !== b.year ? a.year - b.year : a.month - b.month));

  const results: PlefAlertResult[] = [];

  // #1 : Chute brutale d'un mois à l'autre (-3 pts ou plus sur le total, ou E tombé à 0/1)
  if (soulEntries.length >= 2) {
    const prev = soulEntries[soulEntries.length - 2];
    const latest = soulEntries[soulEntries.length - 1];
    const isConsecutive =
      getMonthIndex(latest.year, latest.month) - getMonthIndex(prev.year, prev.month) === 1;

    if (isConsecutive) {
      const prevTotal = getPlefTotal(prev);
      const latestTotal = getPlefTotal(latest);
      const drop = prevTotal - latestTotal;
      const churchDrop = prev.plefE >= 2 && latest.plefE <= 1;

      if (drop >= 3 || churchDrop) {
        const prevLabel = formatMonthYearFr(prev.year, prev.month);
        const latestLabel = formatMonthYearFr(latest.year, latest.month);
        let message: string;
        let title: string;

        if (drop >= 3 && churchDrop) {
          title = `Chute PLEF (-${drop} pts) & Vie d’église`;
          message = `Chute PLEF de ${prevTotal}/20 à ${latestTotal}/20 (-${drop} pts) entre ${prevLabel} et ${latestLabel}, dont Vie d’église (E) descendue à ${latest.plefE}/5.`;
        } else if (drop >= 3) {
          title = `Chute PLEF (-${drop} pts)`;
          message = `Chute PLEF de ${prevTotal}/20 à ${latestTotal}/20 (-${drop} pts) entre ${prevLabel} et ${latestLabel}.`;
        } else {
          title = `Baisse Vie d’église (E : ${latest.plefE}/5)`;
          message = `Vie d’église (E) descendue de ${prev.plefE}/5 à ${latest.plefE}/5 entre ${prevLabel} et ${latestLabel} (risque de décrochage).`;
        }

        results.push({
          id: `plef-drop-${soul.id}-${latest.year}-${latest.month}`,
          type: 'plef-drop',
          severity: 'high',
          title,
          message,
          date: todayIso,
        });
      }
    }
  }

  // #2 : Stagnation prolongée sur 3 mois consécutifs (même score < 15/20 ou tous ≤ 8/20)
  if (soulEntries.length >= 3) {
    const m1 = soulEntries[soulEntries.length - 3];
    const m2 = soulEntries[soulEntries.length - 2];
    const m3 = soulEntries[soulEntries.length - 1];
    const isConsecutive3 =
      getMonthIndex(m2.year, m2.month) - getMonthIndex(m1.year, m1.month) === 1 &&
      getMonthIndex(m3.year, m3.month) - getMonthIndex(m2.year, m2.month) === 1;

    if (isConsecutive3) {
      const t1 = getPlefTotal(m1);
      const t2 = getPlefTotal(m2);
      const t3 = getPlefTotal(m3);
      const sameScore = t1 === t2 && t2 === t3 && t3 < 15;
      const allLow = t1 <= 8 && t2 <= 8 && t3 <= 8;

      if (sameScore || allLow) {
        const m1Label = formatMonthYearFr(m1.year, m1.month);
        const m3Label = formatMonthYearFr(m3.year, m3.month);
        results.push({
          id: `plef-stagnation-${soul.id}-${m3.year}-${m3.month}`,
          type: 'plef-stagnation',
          severity: 'medium',
          title: sameScore
            ? `Stagnation PLEF (${t3}/20 sur 3 mois)`
            : 'Score PLEF bas sur 3 mois',
          message: sameScore
            ? `Stagnation PLEF à ${t3}/20 sur 3 mois consécutifs (${m1Label} à ${m3Label}) : ajuster l’accompagnement ou faire le point avec le Chef d’équipe.`
            : `Score PLEF resté ≤ 8/20 sur 3 mois consécutifs (${t1}/20, ${t2}/20, ${t3}/20 de ${m1Label} à ${m3Label}) : point conseillé avec le Chef d’équipe.`,
          date: todayIso,
        });
      }
    }
  }

  // #4 : Saisie mensuelle manquante en fin de mois (à partir du 25)
  if (soul.followUpState === 'ouvert' && today.getDate() >= 25) {
    const hasCurrentMonthEntry = soulEntries.some(
      (entry) => entry.year === currentYear && entry.month === currentMonth
    );
    const registrationDate = getLocalDate(soul.receptionDate || soul.createdAt);
    const daysSinceRegistration = registrationDate
      ? getDayNumber(today) - getDayNumber(registrationDate)
      : Number.POSITIVE_INFINITY;

    if (!hasCurrentMonthEntry && daysSinceRegistration >= 2) {
      const currentMonthLabel = formatMonthYearFr(currentYear, currentMonth);
      results.push({
        id: `plef-missing-${soul.id}-${currentYear}-${currentMonth}`,
        type: 'plef-missing',
        severity: 'medium',
        title: `Saisie PLEF manquante (${currentMonthLabel})`,
        message: `Aucune note PLEF enregistrée pour ${currentMonthLabel} : pensez à compléter le suivi avant la fin du mois.`,
        date: todayIso,
      });
    }
  }

  return results;
};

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
          severity: 'high',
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
        severity: 'medium',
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
          severity: 'medium',
          soulId: soul.id,
          soulName,
          date: toIsoDate(today),
          message: `Fréquence de contact ${frequency} : une relance est à prévoir (seuil attendu : 3/M).`,
        });
      }
    }

    computePlefAlertsForSoul(soul, followUps, today).forEach((plefAlert) => {
      alerts.push({
        id: plefAlert.id,
        type: plefAlert.type,
        severity: plefAlert.severity,
        soulId: soul.id,
        soulName,
        date: plefAlert.date,
        message: plefAlert.message,
      });
    });
  });

  return alerts.sort((a, b) => a.date.localeCompare(b.date) || a.soulName.localeCompare(b.soulName));
};
