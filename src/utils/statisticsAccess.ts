import { HostUser } from '../types';

export const canViewIndividualHostStats = (
  viewer: HostUser,
  subject: HostUser
): boolean => {
  if (viewer.id === subject.id || viewer.role === 'Responsable') return true;

  const subjectIsAccompagnateurOrGuest =
    subject.role === 'Accompagnateur' || subject.role === 'Invité';
  return (
    subjectIsAccompagnateurOrGuest &&
    viewer.role === "Chef d'équipe" &&
    Boolean(viewer.teamId) &&
    viewer.teamId === subject.teamId
  );
};
