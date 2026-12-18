import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AccountRole, HostSubRole, HostUser } from '../src/types';
import { canViewIndividualHostStats } from '../src/utils/statisticsAccess';

const makeHost = (
  id: string,
  role: AccountRole,
  teamId?: string
): HostUser => {
  const subRole: HostSubRole =
    role === 'Responsable'
      ? 'Responsable principal'
      : role === "Chef d'équipe"
        ? "Chef d'équipe"
        : role === 'Accompagnateur'
          ? 'Accompagnateur'
          : 'Invité';
  return {
    id,
    username: id,
    mustSetPassword: false,
    lastName: id,
    firstNames: id,
    phone: '',
    role,
    subRole,
    teamId,
    status: 'active',
    createdAt: '',
    updatedAt: '',
  };
};

test('individual statistics are visible to the host, their Chef, and Responsables', () => {
  const guest = makeHost('guest-a', 'Invité', 'team-a');
  const accompanier = makeHost('accomp-a', 'Accompagnateur', 'team-a');
  const chef = makeHost('chef-a', "Chef d'équipe", 'team-a');
  const otherChef = makeHost('chef-b', "Chef d'équipe", 'team-b');
  const responsable = makeHost('responsable', 'Responsable');

  assert.equal(canViewIndividualHostStats(guest, guest), true);
  assert.equal(canViewIndividualHostStats(chef, guest), true);
  assert.equal(canViewIndividualHostStats(responsable, guest), true);
  assert.equal(canViewIndividualHostStats(accompanier, guest), false);
  assert.equal(canViewIndividualHostStats(otherChef, guest), false);
});

test('a Chef can see their own individual statistics and their team only', () => {
  const chef = makeHost('chef-a', "Chef d'équipe", 'team-a');
  const teammate = makeHost('accomp-a', 'Accompagnateur', 'team-a');
  const otherTeammate = makeHost('accomp-b', 'Accompagnateur', 'team-b');
  const teammateChef = makeHost('chef-c', "Chef d'équipe", 'team-a');
  const responsable = makeHost('responsable-team', 'Responsable', 'team-a');

  assert.equal(canViewIndividualHostStats(chef, chef), true);
  assert.equal(canViewIndividualHostStats(chef, teammate), true);
  assert.equal(canViewIndividualHostStats(chef, otherTeammate), false);
  assert.equal(canViewIndividualHostStats(chef, teammateChef), false);
  assert.equal(canViewIndividualHostStats(chef, responsable), false);
});
