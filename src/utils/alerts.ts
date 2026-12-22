import { CustomAlert, HostUser, MonthlyFollowUp, NewSoul } from '../types';
import { frequencyToMonthlyScore } from '../data/churchConstants';
import { getDayNameFr, getTomorrowDayNameFr, parseDateObject } from './date';
import { computePlefAlertsForSoul } from './followUpAlerts';

export type AutomatedAlertType =
  | 'first_contact_j3'
  | 'availability_24h'
  | 'friday_low_freq'
  | 'plef_drop'
  | 'plef_stagnation'
  | 'plef_missing';

export interface AutomatedRelanceAlert {
  id: string;
  type: AutomatedAlertType;
  severity: 'high' | 'medium';
  soulId: string;
  soulName: string;
  soulPhone: string;
  teamName?: string;
  accompagnateurId?: string;
  accompagnateurName?: string;
  title: string;
  detail: string;
}

export const isSoulVisibleForHostFollowUp = (
  soul: NewSoul,
  host: HostUser | null
): boolean => {
  if (!host) return false;
  if (host.role === 'Responsable') return true;
  if (host.role === "Chef d'équipe") {
    return (
      (Boolean(host.teamId) && soul.assignedTeamId === host.teamId) ||
      soul.assignedAccompagnateurId === host.id
    );
  }
  if (host.role === 'Accompagnateur') {
    return soul.assignedAccompagnateurId === host.id;
  }
  return false;
};

export const isCustomAlertVisibleForHost = (
  alert: CustomAlert,
  host: HostUser | null,
  souls: NewSoul[]
): boolean => {
  if (!host) return false;
  if (host.role === 'Responsable') return true;
  if (host.role === "Chef d'équipe") {
    if (alert.hostId === host.id) return true;
    if (host.teamId && alert.teamId === host.teamId) return true;
    const soul = souls.find((s) => s.id === alert.soulId);
    return Boolean(soul && host.teamId && soul.assignedTeamId === host.teamId);
  }
  if (host.role === 'Accompagnateur') {
    if (alert.hostId === host.id) return true;
    const soul = souls.find((s) => s.id === alert.soulId);
    return Boolean(soul && soul.assignedAccompagnateurId === host.id);
  }
  return false;
};

export const computeAutomatedAlerts = (
  souls: NewSoul[],
  followUps: MonthlyFollowUp[],
  currentHost: HostUser | null,
  now: Date = new Date()
): AutomatedRelanceAlert[] => {
  if (!currentHost || currentHost.role === 'Invité') return [];

  const result: AutomatedRelanceAlert[] = [];
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const tomorrowDay = getTomorrowDayNameFr(now);
  const isFriday = now.getDay() === 5;
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const openVisibleSouls = souls.filter(
    (s) => s.followUpState === 'ouvert' && isSoulVisibleForHostFollowUp(s, currentHost)
  );

  for (const soul of openVisibleSouls) {
    const soulFullName = `${soul.firstNames} ${soul.lastName}`;
    const recDate = parseDateObject(soul.receptionDate) || parseDateObject(soul.createdAt);

    // 1. 1er Contact : Alerter au 3è jour après l'Enregistrement (jour d'enregistrement = jour 1 => diff >= 2 jours)
    const status = soul.discipolat?.status || 'En attente';
    if (status !== '1er Contact' && recDate) {
      const recMid = new Date(
        recDate.getFullYear(),
        recDate.getMonth(),
        recDate.getDate()
      ).getTime();
      const diffDays = Math.floor((todayMid - recMid) / 86400000);
      if (diffDays >= 2) {
        result.push({
          id: `auto_j3_${soul.id}`,
          type: 'first_contact_j3',
          severity: 'high',
          soulId: soul.id,
          soulName: soulFullName,
          soulPhone: soul.phoneNumber,
          teamName: soul.assignedTeamName,
          accompagnateurId: soul.assignedAccompagnateurId,
          accompagnateurName: soul.assignedAccompagnateurName,
          title: `1er Contact en attente (${diffDays + 1}è jour)`,
          detail: `Reçu(e) le ${soul.receptionDate} sans 1er Contact enregistré.`,
        });
      }
    }

    // 2. Disponibilité : Alerter 24h avant le jour communiqué par l'âme
    if (soul.canReceiveVisit !== false) {
      const allSlots = [
        ...(soul.availability?.weekSlots || []),
        ...(soul.availability?.weekendSlots || []),
      ];
      const matchingSlot = allSlots.find((slot) => slot.day === tomorrowDay);
      const legacyMatches =
        allSlots.length === 0 &&
        soul.visitDay &&
        (soul.visitDay === tomorrowDay ||
          (soul.visitDay === 'En semaine' &&
            ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'].includes(tomorrowDay)) ||
          (soul.visitDay === 'Samedi ou Dimanche' &&
            ['Samedi', 'Dimanche'].includes(tomorrowDay)));

      if (matchingSlot || legacyMatches) {
        const intervalTxt = matchingSlot
          ? `${matchingSlot.day} de ${matchingSlot.startTime} à ${matchingSlot.endTime}`
          : `${tomorrowDay} (${soul.visitTime || 'Horaire non précisé'})`;
        result.push({
          id: `auto_avail_${soul.id}`,
          type: 'availability_24h',
          severity: 'medium',
          soulId: soul.id,
          soulName: soulFullName,
          soulPhone: soul.phoneNumber,
          teamName: soul.assignedTeamName,
          accompagnateurId: soul.assignedAccompagnateurId,
          accompagnateurName: soul.assignedAccompagnateurName,
          title: `Disponibilité demain (${tomorrowDay})`,
          detail: `Créneau communiqué : ${intervalTxt}.`,
        });
      }
    }

    // 3. Vendredi : Alerter chaque vendredi tant que Fréquence de contact < 3/M
    if (isFriday) {
      const soulFus = followUps
        .filter((f) => f.soulId === soul.id)
        .sort((a, b) => (b.year !== a.year ? b.year - a.year : b.month - a.month));
      const thisMonthFu = soulFus.find(
        (f) => f.year === currentYear && f.month === currentMonth
      );
      const refFu = thisMonthFu || soulFus[0];
      const score = refFu ? frequencyToMonthlyScore(refFu.contactFrequency) : 0;

      if (score < 3) {
        result.push({
          id: `auto_fri_${soul.id}`,
          type: 'friday_low_freq',
          severity: 'medium',
          soulId: soul.id,
          soulName: soulFullName,
          soulPhone: soul.phoneNumber,
          teamName: soul.assignedTeamName,
          accompagnateurId: soul.assignedAccompagnateurId,
          accompagnateurName: soul.assignedAccompagnateurName,
          title: `Relance Vendredi — Fréquence < 3/M (${refFu?.contactFrequency || '0/M'})`,
          detail: `Aujourd'hui ${getDayNameFr(now)} : maintenir au moins 3 contacts/mois.`,
        });
      }
    }

    // 4. Alertes PLEF (chute brutale, stagnation 3 mois, saisie manquante à partir du 25)
    computePlefAlertsForSoul(soul, followUps, now).forEach((plefAlert) => {
      const mappedType: AutomatedAlertType =
        plefAlert.type === 'plef-drop'
          ? 'plef_drop'
          : plefAlert.type === 'plef-stagnation'
            ? 'plef_stagnation'
            : 'plef_missing';
      result.push({
        id: `auto_${plefAlert.id}`,
        type: mappedType,
        severity: plefAlert.severity,
        soulId: soul.id,
        soulName: soulFullName,
        soulPhone: soul.phoneNumber,
        teamName: soul.assignedTeamName,
        accompagnateurId: soul.assignedAccompagnateurId,
        accompagnateurName: soul.assignedAccompagnateurName,
        title: plefAlert.title,
        detail: plefAlert.message,
      });
    });
  }

  return result;
};
