import { AccompanimentTeam, HostUser, MonthlyFollowUp } from '../types';

export const canReviewRex = (
  entry: MonthlyFollowUp,
  reviewer: HostUser | null,
  hosts: HostUser[],
  teams: AccompanimentTeam[]
): boolean => {
  if (!reviewer || reviewer.status !== 'active') return false;

  const team = teams.find(
    (candidate) => candidate.id === entry.teamId && candidate.status === 'active'
  );
  const teamLeader = team
    ? hosts.find(
        (host) =>
          host.id === team.leaderId &&
          host.role === "Chef d'équipe" &&
          host.status === 'active'
      )
    : undefined;

  if (teamLeader) return teamLeader.id === reviewer.id;
  return reviewer.role === 'Responsable';
};
