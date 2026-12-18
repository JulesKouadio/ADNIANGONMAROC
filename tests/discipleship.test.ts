import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DiscipleshipInfo } from '../src/types';
import { CLOSURE_REASONS } from '../src/data/churchConstants';
import {
  getDiscipleshipQualityErrors,
  requiresQualityObservation,
} from '../src/utils/discipleship';

const initialInfo: DiscipleshipInfo = {
  status: 'En attente',
  quality: 'Nouveau',
  basicCourse: 'Non',
  catechism: 'Non',
  isBaptized: false,
};

const withInfo = (updates: Partial<DiscipleshipInfo>): DiscipleshipInfo => ({
  ...initialInfo,
  ...updates,
});

test('requires a reason for changes among the early qualities only', () => {
  assert.equal(requiresQualityObservation('Nouveau', 'Régulier'), true);
  assert.equal(requiresQualityObservation('Habitué', 'Régulier'), true);
  assert.equal(requiresQualityObservation('Nouveau', 'Catéchumène'), false);
});

test('enforces the Catéchumène course requirements', () => {
  assert.deepEqual(
    getDiscipleshipQualityErrors(withInfo({ quality: 'Catéchumène' }), 'Nouveau'),
    ['Le Cours de base doit être « Validé ».', 'Le Catéchisme doit être « En cours » pour le statut Catéchumène.']
  );
  assert.deepEqual(
    getDiscipleshipQualityErrors(
      withInfo({ quality: 'Catéchumène', basicCourse: 'Validé', catechism: 'En cours' }),
      'Nouveau'
    ),
    []
  );
});

test('requires valid baptism or a confirmed renewal for Néophyte', () => {
  const validCourses = {
    quality: 'Néophyte' as const,
    basicCourse: 'Validé' as const,
    catechism: 'Validé' as const,
    isBaptized: true,
  };
  assert.ok(
    getDiscipleshipQualityErrors(
      withInfo({ ...validCourses, baptismValidity: 'Invalide' }),
      'Catéchumène'
    ).some((error) => error.includes('renouvellement'))
  );
  assert.deepEqual(
    getDiscipleshipQualityErrors(
      withInfo({ ...validCourses, baptismValidity: 'Invalide', hasRenewal: true }),
      'Catéchumène'
    ),
    []
  );
  assert.deepEqual(
    getDiscipleshipQualityErrors(
      withInfo({ ...validCourses, baptismValidity: 'Valide' }),
      'Catéchumène'
    ),
    []
  );
});

test('requires Néophyte status and a dated department for Intégré', () => {
  const integrated = withInfo({
    quality: 'Intégré',
    basicCourse: 'Validé',
    catechism: 'Validé',
    isBaptized: true,
    baptismValidity: 'Valide',
    department: 'Louange',
    departmentDateShort: '18/12/2026',
  });
  assert.ok(
    getDiscipleshipQualityErrors(integrated, 'Catéchumène').some((error) =>
      error.includes('Néophyte')
    )
  );
  assert.deepEqual(getDiscipleshipQualityErrors(integrated, 'Néophyte'), []);
});

test('offers only the approved follow-up closure reasons', () => {
  assert.deepEqual(CLOSURE_REASONS, [
    'Déjà Chrétienne, Baptisée et Intégrée',
    'Déjà sous tutelle spirituelle compétente',
    'Recommandée à un nouvel Accompagnateur',
    'Injoignable',
    'Non consentante',
    'Autre',
  ]);
});
