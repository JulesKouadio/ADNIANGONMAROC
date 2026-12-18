import { HostUser, NewSoul } from '../types';

export const canOpenFollowUp = (
  host: Pick<HostUser, 'id' | 'role' | 'teamId'> | null | undefined,
  soul: Pick<NewSoul, 'assignedTeamId' | 'assignedAccompagnateurId'>
): boolean => {
  if (!host) return false;
  if (host.role === 'Responsable') return true;
  if (
    host.role === "Chef d'équipe" &&
    ((Boolean(host.teamId) && soul.assignedTeamId === host.teamId) ||
      soul.assignedAccompagnateurId === host.id)
  ) {
    return true;
  }
  return (
    host.role === 'Accompagnateur' &&
    soul.assignedAccompagnateurId === host.id
  );
};
