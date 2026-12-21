import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

const projectId = 'demo-adniangonmaroc';
const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
let testEnv;

const profile = (role, subRole, teamId = '') => ({
  role,
  subRole,
  teamId,
  status: 'active',
});

const userDb = (uid, role, subRole, teamId = '') =>
  testEnv.authenticatedContext(uid, { role, subRole, teamId }).firestore();

const validSoul = (overrides = {}) => ({
  id: 'soul-fixture',
  accueilMode: 'express',
  welcomeContextType: 'Culte',
  welcomeMeetingDay: '',
  receptionDate: '18/12/2026',
  gender: 'Masculin',
  birthDateShort: '',
  ageBracket: '',
  lastName: 'Test',
  firstNames: 'Soul',
  phoneReachable: true,
  phoneOwnerType: 'Personnel',
  phoneNumber: '00000000',
  normalizedPhone: '00000000',
  secondaryPhoneNumber: '',
  commune: 'Abidjan',
  quartier: 'Test',
  secteur: 'Test',
  addressLandmark: '',
  gps: '',
  stayDuration: '',
  canReceiveVisit: false,
  availability: {},
  visitDay: '',
  visitTime: '',
  visitRefusalReason: '',
  nextContactDate: '2026-12-19',
  arrivalContext: 'Librement',
  arrivalSubContext: '',
  arrivalReferrerName: '',
  isChristian: false,
  isAssemblyMember: false,
  isBaptized: false,
  isActiveInDepartment: false,
  consentToContact: true,
  consentToContactDateLong: '2026-12-18T00:00:00.000Z',
  consentToRecord: true,
  recordedById: 'fixture-host',
  recordedByName: 'Fixture Host',
  recordedByPhone: '',
  observation: '',
  discipolat: {},
  followUpState: 'en_attente_decision',
  createdAt: '2026-12-18T00:00:00.000Z',
  updatedAt: '2026-12-18T00:00:00.000Z',
  ...overrides,
});

const validFollowUp = (overrides = {}) => ({
  soulId: 'soul-a',
  soulName: 'Test Soul',
  teamId: 'team-a',
  teamName: 'Team A',
  accompagnateurId: 'accomp-a',
  accompagnateurName: 'Accompagnateur A',
  year: 2026,
  month: 12,
  contactFrequency: '0/M',
  plefP: 0,
  plefL: 0,
  plefE: 0,
  plefF: 0,
  createdAt: '2026-12-18T00:00:00.000Z',
  updatedAt: '2026-12-18T00:00:00.000Z',
  ...overrides,
});

async function seedData() {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const previousMonth = new Date(currentYear, now.getMonth() - 1, 1);
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, 'hosts', 'responsable'), profile('Responsable', 'Responsable principal')),
      setDoc(doc(db, 'hosts', 'responsable-team'), profile('Responsable', 'Responsable adjoint', 'team-a')),
      setDoc(doc(db, 'hosts', 'chef-a'), profile("Chef d'équipe", "Chef d'équipe", 'team-a')),
      setDoc(doc(db, 'hosts', 'accomp-a'), profile('Accompagnateur', 'Accompagnateur', 'team-a')),
      setDoc(doc(db, 'hosts', 'accomp-b'), profile('Accompagnateur', 'Accompagnateur', 'team-b')),
      setDoc(doc(db, 'hosts', 'accomp-unassigned'), profile('Accompagnateur', 'Accompagnateur')),
      setDoc(doc(db, 'hosts', 'invite'), profile('Invité', 'Invité', 'team-a')),
      setDoc(doc(db, 'newSouls', 'soul-a'), {
        assignedTeamId: 'team-a',
        assignedAccompagnateurId: 'accomp-a',
      }),
      setDoc(doc(db, 'newSouls', 'soul_1793539456352_fgrk3'), {
        assignedTeamId: 'team-a',
        assignedAccompagnateurId: '',
        followUpState: 'en_attente_decision',
      }),
      setDoc(doc(db, 'newSouls', 'soul-b'), {
        assignedTeamId: 'team-b',
        assignedAccompagnateurId: 'accomp-b',
      }),
      setDoc(doc(db, 'followUps', 'follow-up-a'), {
        soulId: 'soul-a',
        teamId: 'team-a',
        accompagnateurId: 'accomp-a',
        plefP: 2,
        rexApproval: { status: 'pending', submittedAt: '2026-12-01T10:00:00.000Z' },
      }),
      setDoc(doc(db, 'followUps', 'follow-up-b'), {
        soulId: 'soul-b',
        teamId: 'team-b',
        accompagnateurId: 'accomp-b',
        plefP: 2,
        rexApproval: { status: 'pending', submittedAt: '2026-12-01T10:00:00.000Z' },
      }),
      setDoc(doc(db, 'followUps', 'follow-up-current'), {
        soulId: 'soul-a',
        teamId: 'team-a',
        accompagnateurId: 'accomp-a',
        year: currentYear,
        month: currentMonth,
        report: 'Rapport courant',
      }),
      setDoc(doc(db, 'followUps', 'follow-up-previous'), {
        soulId: 'soul-a',
        teamId: 'team-a',
        accompagnateurId: 'accomp-a',
        year: previousMonth.getFullYear(),
        month: previousMonth.getMonth() + 1,
        report: 'Rapport précédent',
        reportEditRequest: {
          status: 'pending',
          requestedById: 'accomp-a',
          requestedByName: 'Accompagnateur A',
          requestedAt: new Date().toISOString(),
          reason: 'Correction requise',
        },
      }),
      setDoc(doc(db, 'followUps', 'follow-up-previous-b'), {
        soulId: 'soul-b',
        teamId: 'team-b',
        accompagnateurId: 'accomp-b',
        year: previousMonth.getFullYear(),
        month: previousMonth.getMonth() + 1,
        report: 'Rapport précédent équipe B',
        reportEditRequest: {
          status: 'pending',
          requestedById: 'accomp-b',
          requestedByName: 'Accompagnateur B',
          requestedAt: new Date().toISOString(),
          reason: 'Correction requise',
        },
      }),
      setDoc(doc(db, 'hostCredentials', 'accomp-a'), { passwordHash: 'private' }),
    ]);
  });
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seedData();
});

after(async () => {
  await testEnv.cleanup();
});

test('denies access to unauthenticated clients', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'newSouls', 'soul-a')));
  await assertFails(
    updateDoc(doc(db, 'newSouls', 'soul_1793539456352_fgrk3'), {
      assignedAccompagnateurId: 'accomp-a',
    })
  );
  await assertFails(
    updateDoc(doc(db, 'newSouls', 'soul-a'), {
      followUpState: 'ouvert',
      openedAtDateLong: '18/12/2026 10h00',
    })
  );
});

test('a Responsable can open and close any follow-up', async () => {
  const responsableDb = userDb('responsable', 'Responsable', 'Responsable principal');
  await assertSucceeds(
    updateDoc(doc(responsableDb, 'newSouls', 'soul-a'), {
      followUpState: 'ouvert',
      openedByName: 'Responsable',
      openedAtDateLong: '18/12/2026 10h00',
    })
  );
  await assertFails(
    updateDoc(doc(responsableDb, 'newSouls', 'soul-b'), {
      followUpState: 'ferme',
      closureReason: 'Déménagement hors zone',
      closureReasonOther: '',
      closedByName: 'Responsable',
      closedAtDateLong: '18/12/2026 10h15',
    })
  );
  await assertFails(
    updateDoc(doc(responsableDb, 'newSouls', 'soul-b'), {
      followUpState: 'ferme',
      closureReason: 'Autre',
      closureReasonOther: '',
      closedByName: 'Responsable',
      closedAtDateLong: '18/12/2026 10h15',
    })
  );

  const accompanierDb = userDb('accomp-a', 'Accompagnateur', 'Accompagnateur', 'team-a');
  await assertFails(
    updateDoc(doc(accompanierDb, 'newSouls', 'soul-a'), {
      followUpState: 'ferme',
      closureReason: 'Injoignable',
      closedAtDateLong: '18/12/2026 10h15',
    })
  );

  await assertSucceeds(
    updateDoc(doc(responsableDb, 'newSouls', 'soul-a'), {
      followUpState: 'ferme',
      closureReason: 'Injoignable',
      closedByName: 'Responsable',
      closedAtDateLong: '18/12/2026 10h15',
    })
  );
});

test('an Accompagnateur can open but not close their assigned follow-up', async () => {
  const db = userDb('accomp-a', 'Accompagnateur', 'Accompagnateur', 'team-a');
  await assertSucceeds(
    updateDoc(doc(db, 'newSouls', 'soul-a'), {
      followUpState: 'ouvert',
      openedByName: 'Accompagnateur A',
      openedAtDateLong: '18/12/2026 10h00',
    })
  );
  await assertFails(
    updateDoc(doc(db, 'newSouls', 'soul-a'), {
      followUpState: 'ferme',
      closureReason: 'Injoignable',
      closureReasonOther: '',
      closedByName: 'Accompagnateur A',
      closedAtDateLong: '18/12/2026 10h15',
    })
  );
  await assertFails(
    updateDoc(doc(db, 'newSouls', 'soul-b'), {
      followUpState: 'ouvert',
      openedByName: 'Accompagnateur A',
      openedAtDateLong: '18/12/2026 10h00',
    })
  );
});

test('a Chef d’équipe can open only follow-ups in their team', async () => {
  const db = userDb('chef-a', "Chef d'équipe", "Chef d'équipe", 'team-a');
  await assertSucceeds(
    updateDoc(doc(db, 'newSouls', 'soul-a'), {
      followUpState: 'ouvert',
      openedByName: 'Chef A',
      openedAtDateLong: '18/12/2026 10h00',
    })
  );
  await assertFails(
    updateDoc(doc(db, 'newSouls', 'soul-a'), {
      followUpState: 'ferme',
      closureReason: 'Injoignable',
      closureReasonOther: '',
      closedByName: 'Chef A',
      closedAtDateLong: '18/12/2026 10h15',
    })
  );
  await assertFails(
    updateDoc(doc(db, 'newSouls', 'soul-b'), {
      followUpState: 'ouvert',
      openedByName: 'Chef A',
      openedAtDateLong: '18/12/2026 10h00',
    })
  );
});

test('allows an authenticated Responsable to update the reported soul', async () => {
  const db = userDb('responsable', 'Responsable', 'Responsable principal');
  const soulRef = doc(db, 'newSouls', 'soul_1793539456352_fgrk3');
  await assertSucceeds(
    updateDoc(soulRef, {
      assignedAccompagnateurId: 'accomp-a',
      assignedAccompagnateurName: 'Accompagnateur A',
      updatedAt: '2026-12-18T16:00:00.000Z',
    })
  );
  await assertSucceeds(
    updateDoc(soulRef, {
      followUpState: 'ouvert',
      openedByName: 'Responsable',
      openedAtDateLong: '18/12/2026',
      updatedAt: '2026-12-18T16:01:00.000Z',
    })
  );
});

test('lets an Invité register a soul but not assign it', async () => {
  const db = userDb('invite', 'Invité', 'Invité', 'team-a');
  await assertSucceeds(
    setDoc(doc(db, 'newSouls', 'guest-created'),
      validSoul({ recordedById: 'invite' }))
  );
  await assertFails(
    updateDoc(doc(db, 'newSouls', 'guest-created'), {
      assignedAccompagnateurId: 'accomp-a',
    })
  );
  await assertFails(
    setDoc(doc(db, 'newSouls', 'invalid-created'),
      validSoul({ recordedById: 'invite', isChristian: 'yes' }))
  );
});

test('blocks reception registration for an Accompagnateur without a team', async () => {
  const db = userDb('accomp-unassigned', 'Accompagnateur', 'Accompagnateur');
  await assertFails(
    setDoc(doc(db, 'newSouls', 'unassigned-created'),
      validSoul({ recordedById: 'accomp-unassigned' }))
  );
});

test('lets a Chef d’équipe assign an Accompagnateur only within their team', async () => {
  const db = userDb('chef-a', "Chef d'équipe", "Chef d'équipe", 'team-a');
  await assertSucceeds(
    updateDoc(doc(db, 'newSouls', 'soul-a'), {
      assignedAccompagnateurName: 'Accompagnateur A',
    })
  );
  await assertFails(
    updateDoc(doc(db, 'newSouls', 'soul-a'), {
      assignedAccompagnateurId: 'accomp-b',
    })
  );
});

test('lets a Chef d’équipe assign a Responsable in their team for accompaniment', async () => {
  const db = userDb('chef-a', "Chef d'équipe", "Chef d'équipe", 'team-a');
  await assertSucceeds(
    updateDoc(doc(db, 'newSouls', 'soul-a'), {
      assignedAccompagnateurId: 'responsable-team',
      assignedAccompagnateurName: 'Responsable adjoint',
    })
  );
});

test('lets a Chef d’équipe list an Invité assigned to their team', async () => {
  const db = userDb('chef-a', "Chef d'équipe", "Chef d'équipe", 'team-a');
  const snapshot = await assertSucceeds(
    getDocs(query(collection(db, 'hosts'), where('teamId', '==', 'team-a')))
  );
  assert.ok(snapshot.docs.some((host) => host.data().role === 'Invité'));
});

test('allows only the assigned accompanier to update a soul’s discipleship', async () => {
  const ownerDb = userDb('accomp-a', 'Accompagnateur', 'Accompagnateur', 'team-a');
  await assertSucceeds(
    updateDoc(doc(ownerDb, 'newSouls', 'soul-a'), {
      discipolat: {
        status: '1er Contact',
        firstContactDateLong: '18/12/2026',
        quality: 'Nouveau',
        basicCourse: 'Non',
        catechism: 'Non',
        isBaptized: false,
      },
    })
  );

  await assertFails(
    updateDoc(doc(ownerDb, 'newSouls', 'soul-a'), { discipolat: 'invalid' })
  );
  await assertFails(
    updateDoc(doc(ownerDb, 'newSouls', 'soul-a'), { isChristian: 'yes' })
  );

  const otherDb = userDb('accomp-b', 'Accompagnateur', 'Accompagnateur', 'team-b');
  await assertFails(
    updateDoc(doc(otherDb, 'newSouls', 'soul-a'), {
      discipolat: { quality: 'Régulier' },
    })
  );
});

test('limits an Accompagnateur to their own follow-ups', async () => {
  const db = userDb('accomp-a', 'Accompagnateur', 'Accompagnateur', 'team-a');
  await assertSucceeds(getDoc(doc(db, 'followUps', 'follow-up-a')));
  await assertFails(getDoc(doc(db, 'followUps', 'follow-up-b')));
  await assertSucceeds(updateDoc(doc(db, 'followUps', 'follow-up-a'), { plefP: 3 }));
  await assertFails(updateDoc(doc(db, 'followUps', 'follow-up-b'), { plefP: 3 }));
});

test('lets an Accompagnateur create a follow-up only for an assigned soul', async () => {
  const db = userDb('accomp-a', 'Accompagnateur', 'Accompagnateur', 'team-a');
  await assertSucceeds(
    setDoc(doc(db, 'followUps', 'follow-up-new'), validFollowUp())
  );
  await assertFails(
    setDoc(doc(db, 'followUps', 'follow-up-invalid'), validFollowUp({ plefP: '2' }))
  );
  await assertFails(
    setDoc(doc(db, 'followUps', 'follow-up-for-other'), validFollowUp({
      soulId: 'soul-b',
      soulName: 'Soul B',
      teamId: 'team-b',
      teamName: 'Team B',
    }))
  );
});

test('locks previous-month report updates but leaves the current month editable', async () => {
  const db = userDb('accomp-a', 'Accompagnateur', 'Accompagnateur', 'team-a');
  await assertSucceeds(
    updateDoc(doc(db, 'followUps', 'follow-up-current'), { report: 'Rapport modifié' })
  );
  await assertFails(
    updateDoc(doc(db, 'followUps', 'follow-up-previous'), { report: 'Rapport modifié' })
  );
});

test('prevents bypassing the report lock by deleting or recreating the previous-month report', async () => {
  const db = userDb('accomp-a', 'Accompagnateur', 'Accompagnateur', 'team-a');
  await assertFails(deleteDoc(doc(db, 'followUps', 'follow-up-previous')));
  await assertFails(
    setDoc(doc(db, 'followUps', 'follow-up-recreated'), validFollowUp({
      year: new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).getFullYear(),
      month: new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).getMonth() + 1,
      report: 'Nouveau rapport pass\u00e9',
    }))
  );
  await assertFails(
    setDoc(doc(db, 'followUps', 'follow-up-forged-access'), validFollowUp({
      year: new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).getFullYear(),
      month: new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).getMonth() + 1,
      report: '',
      reportEditRequest: {
        status: 'approved',
        requestedById: 'accomp-a',
        requestedByName: 'Accompagnateur A',
        requestedAt: new Date().toISOString(),
        reason: 'Correction requise',
        accessExpiresAtMillis: Date.now() + 6 * 24 * 60 * 60 * 1000,
      },
    }))
  );
});

test('allows only the team Chef to unlock the previous month for seven days', async () => {
  const chefDb = userDb('chef-a', "Chef d'équipe", "Chef d'équipe", 'team-a');
  const reportEditUnlock = {
    teamId: 'team-a',
    accompagnateurId: 'accomp-a',
    grantedById: 'chef-a',
    grantedByName: 'Chef A',
    grantedAt: new Date().toISOString(),
    accessExpiresAt: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
    accessExpiresAtMillis: Date.now() + 6 * 24 * 60 * 60 * 1000,
  };
  await assertSucceeds(
    updateDoc(doc(chefDb, 'followUps', 'follow-up-previous'), { reportEditUnlock })
  );

  const ownerDb = userDb('accomp-a', 'Accompagnateur', 'Accompagnateur', 'team-a');
  await assertSucceeds(
    updateDoc(doc(ownerDb, 'followUps', 'follow-up-previous'), { report: 'Rapport révisé' })
  );

  await assertFails(
    updateDoc(doc(chefDb, 'followUps', 'follow-up-current'), { reportEditUnlock })
  );
  await assertFails(
    updateDoc(doc(chefDb, 'followUps', 'follow-up-previous-b'), {
      reportEditUnlock: { ...reportEditUnlock, teamId: 'team-b' },
    })
  );
  await assertFails(
    updateDoc(doc(chefDb, 'followUps', 'follow-up-previous'), {
      reportEditUnlock: {
        ...reportEditUnlock,
        accessExpiresAtMillis: Date.now() + 8 * 24 * 60 * 60 * 1000,
      },
    })
  );

  const responsableDb = userDb('responsable', 'Responsable', 'Responsable principal');
  await assertFails(
    updateDoc(doc(responsableDb, 'followUps', 'follow-up-previous'), { reportEditUnlock })
  );
});

test('denies a report edit after a Chef d’équipe unlock expires', async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), 'followUps', 'follow-up-previous'), {
      reportEditUnlock: {
        teamId: 'team-a',
        accompagnateurId: 'accomp-a',
        grantedById: 'chef-a',
        grantedByName: 'Chef A',
        grantedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
        accessExpiresAt: new Date(Date.now() - 1000).toISOString(),
        accessExpiresAtMillis: Date.now() - 1000,
      },
    });
  });

  const ownerDb = userDb('accomp-a', 'Accompagnateur', 'Accompagnateur', 'team-a');
  await assertFails(
    updateDoc(doc(ownerDb, 'followUps', 'follow-up-previous'), { report: 'Rapport tardif' })
  );
});

test('keeps the Responsable approval route and rejects expired approvals', async () => {
  const responsableDb = userDb('responsable', 'Responsable', 'Responsable principal');
  const ownerDb = userDb('accomp-a', 'Accompagnateur', 'Accompagnateur', 'team-a');
  const accessExpiresAtMillis = Date.now() + 6 * 24 * 60 * 60 * 1000;
  await assertSucceeds(
    updateDoc(doc(responsableDb, 'followUps', 'follow-up-previous'), {
      reportEditRequest: {
        status: 'approved',
        requestedById: 'accomp-a',
        requestedByName: 'Accompagnateur A',
        requestedAt: new Date().toISOString(),
        reason: 'Correction requise',
        reviewedById: 'responsable',
        reviewedByName: 'Responsable',
        reviewedAt: new Date().toISOString(),
        accessExpiresAtMillis,
      },
    })
  );
  await assertSucceeds(
    updateDoc(doc(ownerDb, 'followUps', 'follow-up-previous'), { report: 'Rapport corrigé' })
  );

  await assertFails(
    updateDoc(doc(responsableDb, 'followUps', 'follow-up-previous-b'), {
      reportEditRequest: {
        status: 'approved',
        requestedById: 'accomp-b',
        reviewedById: 'responsable',
        accessExpiresAtMillis: Date.now() + 8 * 24 * 60 * 60 * 1000,
      },
    })
  );
});

test('lets a Responsable accompany an assigned soul without losing manager access', async () => {
  const db = userDb('responsable', 'Responsable', 'Responsable principal');
  await assertSucceeds(
    updateDoc(doc(db, 'newSouls', 'soul-a'), {
      assignedAccompagnateurId: 'responsable',
    })
  );
  await assertSucceeds(
    setDoc(doc(db, 'followUps', 'follow-up-responsable'), validFollowUp({
      accompagnateurId: 'responsable',
      accompagnateurName: 'Responsable',
      plefP: 2,
    }))
  );
  await assertSucceeds(getDoc(doc(db, 'followUps', 'follow-up-b')));
});

test('lets a Chef d’équipe review REX only for their own team', async () => {
  const db = userDb('chef-a', "Chef d'équipe", "Chef d'équipe", 'team-a');
  const approval = {
    status: 'approved',
    submittedAt: '2026-12-01T10:00:00.000Z',
    reviewedById: 'chef-a',
    reviewedByName: 'Chef A',
    reviewedAt: '2026-12-02T10:00:00.000Z',
  };
  await assertSucceeds(getDoc(doc(db, 'followUps', 'follow-up-a')));
  await assertFails(getDoc(doc(db, 'followUps', 'follow-up-b')));
  await assertSucceeds(
    updateDoc(doc(db, 'followUps', 'follow-up-a'), {
      rexApproval: approval,
      updatedAt: '2026-12-02T10:00:00.000Z',
    })
  );
  await assertFails(
    updateDoc(doc(db, 'followUps', 'follow-up-b'), {
      rexApproval: approval,
      updatedAt: '2026-12-02T10:00:00.000Z',
    })
  );
});

test('lets the Responsable read all follow-ups but keeps credentials private', async () => {
  const db = userDb('responsable', 'Responsable', 'Responsable principal');
  await assertSucceeds(getDoc(doc(db, 'followUps', 'follow-up-a')));
  await assertSucceeds(getDoc(doc(db, 'followUps', 'follow-up-b')));
  await assertFails(getDoc(doc(db, 'hostCredentials', 'accomp-a')));
  await assertFails(
    updateDoc(doc(db, 'hosts', 'accomp-a'), { role: 'Responsable' })
  );
});
