import { DiscipleshipInfo, DiscipleshipQuality } from '../types';

const EARLY_QUALITIES: DiscipleshipQuality[] = ['Nouveau', 'Habitué', 'Régulier'];

export const requiresQualityObservation = (
  from: DiscipleshipQuality,
  to: DiscipleshipQuality
) => from !== to && EARLY_QUALITIES.includes(from) && EARLY_QUALITIES.includes(to);

export const getDiscipleshipQualityErrors = (
  info: DiscipleshipInfo,
  previousQuality: DiscipleshipQuality
): string[] => {
  const errors: string[] = [];

  if (info.quality === 'Catéchumène' || info.quality === 'Néophyte' || info.quality === 'Intégré') {
    if (info.basicCourse !== 'Validé') {
      errors.push('Le Cours de base doit être « Validé ».');
    }
  }

  if (info.quality === 'Catéchumène' && info.catechism !== 'En cours') {
    errors.push('Le Catéchisme doit être « En cours » pour le statut Catéchumène.');
  }

  if (info.quality === 'Néophyte' || info.quality === 'Intégré') {
    if (info.catechism !== 'Validé') {
      errors.push('Le Catéchisme doit être « Validé » pour le statut Néophyte.');
    }

    const baptismIsValid = info.isBaptized && info.baptismValidity === 'Valide';
    const invalidBaptismRenewed =
      info.isBaptized && info.baptismValidity === 'Invalide' && info.hasRenewal === true;

    if (!baptismIsValid && !invalidBaptismRenewed) {
      errors.push('Le baptême doit être valide ou son renouvellement doit être confirmé.');
    }
  }

  if (info.quality === 'Intégré') {
    if (previousQuality !== 'Néophyte' && previousQuality !== 'Intégré') {
      errors.push('La personne doit d’abord avoir le statut « Néophyte ».');
    }
    if (!info.department?.trim()) {
      errors.push('Un département doit être attribué pour le statut Intégré.');
    }
    if (!info.departmentDateShort || info.departmentDateShort === '-') {
      errors.push('La date courte d’intégration au département est obligatoire.');
    }
  }

  return errors;
};
