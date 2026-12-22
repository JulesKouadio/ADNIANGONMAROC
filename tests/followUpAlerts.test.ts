import assert from 'node:assert/strict';
import test from 'node:test';
import { computePlefAlertsForSoul } from '../src/utils/followUpAlerts';
import { MonthlyFollowUp, NewSoul } from '../src/types';

const makeSoul = (overrides: Partial<NewSoul> = {}): NewSoul => ({
  id: 'soul_test_1',
  accueilMode: 'express',
  welcomeContextType: 'Culte',
  receptionDate: '01/01/2026',
  lastName: 'KOUADIO',
  firstNames: 'Jean',
  gender: 'Masculin',
  phoneNumber: '0700000000',
  normalizedPhone: '0700000000',
  birthDateShort: '01/01/1995',
  commune: 'Yopougon',
  quartier: 'Niangon',
  secteur: 'Niangon',
  isChristian: false,
  isBaptized: false,
  consentToContact: true,
  consentToContactDateLong: 'Jeudi 01 janvier 2026',
  consentToRecord: true,
  recordedById: 'host_1',
  recordedByName: 'Hôte Test',
  canReceiveVisit: true,
  followUpState: 'ouvert',
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
  ...overrides,
});

const makeFollowUp = (
  year: number,
  month: number,
  p: number,
  l: number,
  e: number,
  f: number,
  overrides: Partial<MonthlyFollowUp> = {}
): MonthlyFollowUp => ({
  id: `fu_${year}_${month}`,
  soulId: 'soul_test_1',
  soulName: 'Jean KOUADIO',
  accompagnateurId: 'host_1',
  accompagnateurName: 'Accompagnateur Test',
  year,
  month,
  contactFrequency: '3/M',
  plefP: p,
  plefL: l,
  plefE: e,
  plefF: f,
  createdAt: `${year}-${String(month).padStart(2, '0')}-15T10:00:00.000Z`,
  updatedAt: `${year}-${String(month).padStart(2, '0')}-15T10:00:00.000Z`,
  ...overrides,
});

test('alerts on brutal total PLEF drop (>= 3 pts) between consecutive months', () => {
  const soul = makeSoul();
  const followUps = [
    makeFollowUp(2026, 10, 3, 3, 3, 2), // 11/20
    makeFollowUp(2026, 11, 2, 2, 2, 2), // 8/20 (-3 pts)
  ];

  const alerts = computePlefAlertsForSoul(soul, followUps, new Date(2026, 10, 20));
  const drop = alerts.find((a) => a.type === 'plef-drop');
  assert.ok(drop, 'expected a plef-drop alert');
  assert.equal(drop.severity, 'high');
  assert.match(drop.message, /11\/20 à 8\/20/);
});

test('alerts when Vie d’église (E) drops to 0 or 1 even if total drop < 3', () => {
  const soul = makeSoul();
  const followUps = [
    makeFollowUp(2026, 10, 2, 2, 3, 1), // 8/20, E=3
    makeFollowUp(2026, 11, 3, 2, 1, 1), // 7/20 (-1 pt), E=1
  ];

  const alerts = computePlefAlertsForSoul(soul, followUps, new Date(2026, 10, 20));
  const drop = alerts.find((a) => a.type === 'plef-drop');
  assert.ok(drop, 'expected a plef-drop alert for E dropping to 1');
  assert.equal(drop.severity, 'high');
  assert.match(drop.message, /Vie d’église/);
});

test('alerts on 3-month stagnation at the same score below 15/20, but skips mature scores >= 15/20', () => {
  const soul = makeSoul();
  const stagnant = [
    makeFollowUp(2026, 9, 3, 3, 3, 1), // 10
    makeFollowUp(2026, 10, 3, 3, 3, 1), // 10
    makeFollowUp(2026, 11, 3, 3, 3, 1), // 10
  ];
  const stagnantAlerts = computePlefAlertsForSoul(soul, stagnant, new Date(2026, 10, 20));
  assert.ok(
    stagnantAlerts.some((a) => a.type === 'plef-stagnation'),
    'expected stagnation alert at 10/20'
  );

  const mature = [
    makeFollowUp(2026, 9, 4, 4, 4, 3), // 15
    makeFollowUp(2026, 10, 4, 4, 4, 3), // 15
    makeFollowUp(2026, 11, 4, 4, 4, 3), // 15
  ];
  const matureAlerts = computePlefAlertsForSoul(soul, mature, new Date(2026, 10, 20));
  assert.equal(
    matureAlerts.some((a) => a.type === 'plef-stagnation'),
    false,
    'did not expect stagnation alert at 15/20'
  );
});

test('alerts when score remains <= 8/20 for 3 consecutive months even if fluctuating', () => {
  const soul = makeSoul();
  const lowEntries = [
    makeFollowUp(2026, 9, 2, 1, 2, 0), // 5
    makeFollowUp(2026, 10, 2, 2, 2, 1), // 7
    makeFollowUp(2026, 11, 2, 1, 3, 0), // 6
  ];
  const alerts = computePlefAlertsForSoul(soul, lowEntries, new Date(2026, 10, 20));
  assert.ok(alerts.some((a) => a.type === 'plef-stagnation'));
});

test('alerts for missing monthly PLEF entry starting on the 25th for open souls only', () => {
  const soul = makeSoul({ receptionDate: '01/10/2026' });

  // Before the 25th -> no alert
  assert.equal(
    computePlefAlertsForSoul(soul, [], new Date(2026, 11, 24)).some(
      (a) => a.type === 'plef-missing'
    ),
    false
  );

  // On the 25th with no entry -> alert
  assert.equal(
    computePlefAlertsForSoul(soul, [], new Date(2026, 11, 25)).some(
      (a) => a.type === 'plef-missing'
    ),
    true
  );

  // On the 25th with current month entry -> no alert
  assert.equal(
    computePlefAlertsForSoul(
      soul,
      [makeFollowUp(2026, 12, 2, 2, 2, 1)],
      new Date(2026, 11, 25)
    ).some((a) => a.type === 'plef-missing'),
    false
  );

  // Closed soul -> no alerts at all
  const closedSoul = makeSoul({ followUpState: 'ferme' });
  assert.equal(
    computePlefAlertsForSoul(closedSoul, [], new Date(2026, 11, 28)).length,
    0
  );

  // Newly registered soul (yesterday) -> no missing alert yet
  const newSoul = makeSoul({ receptionDate: '24/12/2026' });
  assert.equal(
    computePlefAlertsForSoul(newSoul, [], new Date(2026, 11, 25)).some(
      (a) => a.type === 'plef-missing'
    ),
    false
  );
});
