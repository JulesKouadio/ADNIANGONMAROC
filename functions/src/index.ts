import { createHash, randomBytes, scryptSync, timingSafeEqual, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth, UserRecord } from 'firebase-admin/auth';
import { DocumentData, FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

initializeApp();

const db = getFirestore();
const adminAuth = getAuth();
const PASSWORD_COLLECTION = 'hostCredentials';
const RATE_LIMIT_COLLECTION = 'authRateLimits';
const LEGACY_PASSWORD_PREFIX = 'ad_niangon_maroc_v2::';
const PASSWORD_COST_BYTES = 64;

type Role = 'Responsable' | "Chef d'équipe" | 'Accompagnateur' | 'Invité';
type SubRole =
  | 'Responsable principal'
  | 'Responsable adjoint'
  | "Chef d'équipe"
  | 'Accompagnateur'
  | 'Invité';

interface HostProfile {
  id: string;
  username: string;
  mustSetPassword: boolean;
  lastName: string;
  firstNames: string;
  phone: string;
  location?: string;
  role: Role;
  subRole: SubRole;
  teamId?: string;
  teamName?: string;
  status: 'active' | 'suspended';
  createdAt: string;
  updatedAt: string;
  passwordHash?: string;
}

const normalizeUsername = (value: string): string =>
  value.trim().replace(/\s+/g, ' ').toLowerCase();

const legacyHash = (password: string): string =>
  createHash('sha256').update(`${LEGACY_PASSWORD_PREFIX}${password}`).digest('hex');

const safeHexEqual = (left: string, right: string): boolean => {
  const leftBuffer = Buffer.from(left, 'hex');
  const rightBuffer = Buffer.from(right, 'hex');
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
};

const hashPassword = (password: string): string => {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, PASSWORD_COST_BYTES).toString('hex');
  return `scrypt$${salt}$${hash}`;
};

const verifyPassword = (password: string, encoded: string): boolean => {
  if (!encoded.startsWith('scrypt$')) {
    return safeHexEqual(legacyHash(password), encoded);
  }

  const [, salt, expectedHash] = encoded.split('$');
  if (!salt || !expectedHash || !/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{128}$/.test(expectedHash)) {
    return false;
  }
  const actualHash = scryptSync(password, salt, PASSWORD_COST_BYTES).toString('hex');
  return safeHexEqual(actualHash, expectedHash);
};

const normalizeHostProfile = (id: string, data: DocumentData): HostProfile => {
  const { passwordHash: _passwordHash, ...profile } = data;
  return { ...profile, id } as HostProfile;
};

const claimsForHost = (host: HostProfile) => ({
  role: host.role,
  subRole: host.subRole,
  teamId: host.teamId || '',
});

const syncAuthClaims = async (host: HostProfile): Promise<void> => {
  let user: UserRecord;
  try {
    user = await adminAuth.getUser(host.id);
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
    user = await adminAuth.createUser({ uid: host.id, disabled: host.status !== 'active' });
  }
  await adminAuth.updateUser(user.uid, { disabled: host.status !== 'active' });
  await adminAuth.setCustomUserClaims(user.uid, claimsForHost(host));
};

const migrateLegacyCredentials = async (): Promise<void> => {
  const snapshots = await db.collection('hosts').get();
  for (const hostDoc of snapshots.docs) {
    const data = hostDoc.data();
    if (typeof data.passwordHash !== 'string' || !data.passwordHash) continue;

    await db.runTransaction(async (transaction) => {
      const credentialRef = db.collection(PASSWORD_COLLECTION).doc(hostDoc.id);
      const [currentHost, credential] = await Promise.all([
        transaction.get(hostDoc.ref),
        transaction.get(credentialRef),
      ]);
      const currentHash = currentHost.get('passwordHash');
      if (!credential.exists && typeof currentHash === 'string' && currentHash) {
        transaction.create(credentialRef, {
          passwordHash: currentHash,
          updatedAt: new Date().toISOString(),
        });
      }
      if (currentHost.exists && typeof currentHash === 'string') {
        transaction.update(hostDoc.ref, {
          passwordHash: FieldValue.delete(),
          updatedAt: new Date().toISOString(),
        });
      }
    });
  }
};

const assertResponsible = async (uid: string): Promise<void> => {
  const caller = await db.collection('hosts').doc(uid).get();
  if (!caller.exists || caller.get('status') !== 'active' || caller.get('role') !== 'Responsable') {
    throw new HttpsError('permission-denied', 'Cette action est réservée au Responsable.');
  }
};

const checkLoginRate = async (ip: string, username: string): Promise<void> => {
  const key = createHash('sha256').update(`${ip}:${username}`).digest('hex');
  const ref = db.collection(RATE_LIMIT_COLLECTION).doc(key);
  const now = Date.now();
  let blocked = false;

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const windowStartedAt = Number(snapshot.get('windowStartedAt') || 0);
    const attempts = Number(snapshot.get('attempts') || 0);
    const blockedUntil = Number(snapshot.get('blockedUntil') || 0);

    if (blockedUntil > now) {
      blocked = true;
      return;
    }

    const withinWindow = now - windowStartedAt < 15 * 60 * 1000;
    const nextAttempts = withinWindow ? attempts + 1 : 1;
    const nextWindowStart = withinWindow ? windowStartedAt : now;
    transaction.set(ref, {
      windowStartedAt: nextWindowStart,
      attempts: nextAttempts,
      blockedUntil: nextAttempts > 8 ? now + 15 * 60 * 1000 : 0,
      expiresAt: new Date(now + 24 * 60 * 60 * 1000),
    });
    blocked = nextAttempts > 8;
  });
  if (blocked) {
    throw new HttpsError('resource-exhausted', 'Trop de tentatives. Réessayez plus tard.');
  }
};

export const loginWithUsername = onCall(async (request) => {
  const username =
    typeof request.data?.username === 'string' ? normalizeUsername(request.data.username) : '';
  const password = typeof request.data?.password === 'string' ? request.data.password.trim() : '';
  if (!username || !password || username.length > 60 || password.length > 256) {
    throw new HttpsError('invalid-argument', 'Nom d’utilisateur ou mot de passe incorrect.');
  }

  const ip = request.rawRequest.ip || 'unknown';
  await checkLoginRate(ip, username);

  const snapshot = await db.collection('hosts').get();
  const hostDoc = snapshot.docs.find(
    (document) => normalizeUsername(String(document.get('username') || '')) === username
  );
  if (!hostDoc || hostDoc.get('status') !== 'active') {
    throw new HttpsError('unauthenticated', 'Nom d’utilisateur ou mot de passe incorrect.');
  }

  const credentialRef = db.collection(PASSWORD_COLLECTION).doc(hostDoc.id);
  const credential = await credentialRef.get();
  const storedHash =
    (credential.exists ? credential.get('passwordHash') : undefined) ||
    hostDoc.get('passwordHash');
  if (typeof storedHash !== 'string' || !verifyPassword(password, storedHash)) {
    throw new HttpsError('unauthenticated', 'Nom d’utilisateur ou mot de passe incorrect.');
  }

  await migrateLegacyCredentials();
  await credentialRef.set({
    passwordHash: hashPassword(password),
    updatedAt: new Date().toISOString(),
  });
  await hostDoc.ref.update({
    passwordHash: FieldValue.delete(),
    updatedAt: new Date().toISOString(),
  });

  const refreshed = await hostDoc.ref.get();
  const host = normalizeHostProfile(hostDoc.id, refreshed.data() || {});
  await syncAuthClaims(host);
  const customToken = await adminAuth.createCustomToken(host.id, claimsForHost(host));
  return { customToken, host };
});

const normalizeProfileInput = (data: Record<string, unknown>) => {
  const role = data.role;
  const subRole = data.subRole;
  const teamId = typeof data.teamId === 'string' ? data.teamId.trim() : '';
  const username = typeof data.username === 'string' ? data.username.trim() : '';
  const password = typeof data.password === 'string' ? data.password.trim() : '';
  const lastName = typeof data.lastName === 'string' ? data.lastName.trim().toUpperCase() : '';
  const firstNames = typeof data.firstNames === 'string' ? data.firstNames.trim() : '';
  const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
  const location = typeof data.location === 'string' ? data.location.trim() : '';

  const validRoles: Role[] = ['Responsable', "Chef d'équipe", 'Accompagnateur', 'Invité'];
  const validSubRoles: SubRole[] = [
    'Responsable principal',
    'Responsable adjoint',
    "Chef d'équipe",
    'Accompagnateur',
    'Invité',
  ];
  if (
    !username ||
    username.length > 60 ||
    !password ||
    password.length < 8 ||
    password.length > 256 ||
    !lastName ||
    lastName.length > 100 ||
    !firstNames ||
    firstNames.length > 150 ||
    phone.length > 30 ||
    location.length > 150 ||
    !validRoles.includes(role as Role) ||
    !validSubRoles.includes(subRole as SubRole) ||
    ((role === 'Invité') !== (subRole === 'Invité'))
  ) {
    throw new HttpsError('invalid-argument', 'Les informations du profil sont invalides.');
  }
  if (subRole === 'Invité' && !teamId) {
    throw new HttpsError('invalid-argument', 'Un profil Invité doit être assigné à une équipe.');
  }
  return {
    username,
    password,
    lastName,
    firstNames,
    phone,
    location,
    role: role as Role,
    subRole: subRole as SubRole,
    teamId,
  };
};

export const createHost = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Connectez-vous pour créer un profil.');
  await assertResponsible(request.auth.uid);
  const input = normalizeProfileInput(request.data || {});

  const hostsSnapshot = await db.collection('hosts').get();
  if (
    hostsSnapshot.docs.some(
      (document) => normalizeUsername(String(document.get('username') || '')) === normalizeUsername(input.username)
    )
  ) {
    throw new HttpsError('already-exists', 'Ce nom d’utilisateur est déjà utilisé.');
  }

  const canLeadTeam = input.role === "Chef d'équipe" || input.role === 'Responsable';
  const teamRef = input.teamId ? db.collection('teams').doc(input.teamId) : undefined;
  const team = teamRef ? await teamRef.get() : undefined;
  if (input.teamId) {
    if (!team?.exists) throw new HttpsError('invalid-argument', 'Équipe introuvable.');
    if (canLeadTeam && team.get('leaderId')) {
      throw new HttpsError('already-exists', 'Cette équipe possède déjà un Chef d’équipe.');
    }
  }
  const hostId = `host_${Date.now()}_${randomUUID().replace(/-/g, '').slice(0, 8)}`;
  const now = new Date().toISOString();
  const host: HostProfile = {
    id: hostId,
    username: input.username,
    mustSetPassword: false,
    lastName: input.lastName,
    firstNames: input.firstNames,
    phone: input.phone,
    location: input.location,
    role: input.role,
    subRole: input.subRole,
    teamId: input.teamId,
    teamName: String(team?.get('name') || ''),
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  await db.runTransaction(async (transaction) => {
    if (teamRef && canLeadTeam) {
      const currentTeam = await transaction.get(teamRef);
      if (!currentTeam.exists) throw new HttpsError('invalid-argument', 'Équipe introuvable.');
      if (currentTeam.get('leaderId')) {
        throw new HttpsError('already-exists', 'Cette équipe possède déjà un Chef d’équipe.');
      }
      transaction.update(teamRef, {
        leaderId: hostId,
        leaderName: `${host.firstNames} ${host.lastName}`,
        leaderPhone: host.phone,
        updatedAt: now,
      });
    }
    transaction.create(db.collection('hosts').doc(hostId), host);
    transaction.create(db.collection(PASSWORD_COLLECTION).doc(hostId), {
      passwordHash: hashPassword(input.password),
      updatedAt: now,
    });
  });
  return { id: hostId };
});

export const updateHostProfile = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Connectez-vous pour modifier un profil.');
  const callerSnapshot = await db.collection('hosts').doc(request.auth.uid).get();
  if (!callerSnapshot.exists || callerSnapshot.get('status') !== 'active') {
    throw new HttpsError('permission-denied', 'Compte inactif.');
  }
  const callerRole = callerSnapshot.get('role') as Role;
  const hostId = typeof request.data?.hostId === 'string' ? request.data.hostId : '';
  if (!hostId) throw new HttpsError('invalid-argument', 'Profil cible manquant.');

  const hostRef = db.collection('hosts').doc(hostId);
  const hostSnapshot = await hostRef.get();
  if (!hostSnapshot.exists) throw new HttpsError('not-found', 'Hôte introuvable.');
  const target = normalizeHostProfile(hostId, hostSnapshot.data() || {});
  const input = request.data as Record<string, unknown>;
  const isResponsible = callerRole === 'Responsable';
  const isTeamLeader = callerRole === "Chef d'équipe" && target.teamId === callerSnapshot.get('teamId');
  if (!isResponsible && !isTeamLeader) {
    throw new HttpsError('permission-denied', 'Droits insuffisants pour modifier ce profil.');
  }
  if (!isResponsible && (
    input.role !== undefined ||
    input.subRole !== undefined ||
    input.teamId !== undefined ||
    input.status !== undefined ||
    input.newPassword !== undefined
  )) {
    throw new HttpsError('permission-denied', 'Seul un Responsable peut modifier ces informations.');
  }
  const isTeamAssignmentOnly =
    input.teamId !== undefined &&
    Object.keys(input).every((key) => ['hostId', 'teamId', 'newPassword'].includes(key));
  if (
    target.subRole === 'Responsable principal' &&
    hostId !== request.auth.uid &&
    !isTeamAssignmentOnly
  ) {
    throw new HttpsError('failed-precondition', 'Le Responsable principal doit être transféré explicitement.');
  }

  const nextRole = (input.role as Role | undefined) || target.role;
  const nextSubRole = (input.subRole as SubRole | undefined) || target.subRole;
  const nextTeamId = typeof input.teamId === 'string' ? input.teamId.trim() : target.teamId || '';
  const validRoles: Role[] = ['Responsable', "Chef d'équipe", 'Accompagnateur', 'Invité'];
  const validSubRoles: SubRole[] = [
    'Responsable principal',
    'Responsable adjoint',
    "Chef d'équipe",
    'Accompagnateur',
    'Invité',
  ];
  if (
    !validRoles.includes(nextRole) ||
    !validSubRoles.includes(nextSubRole) ||
    ((nextRole === 'Invité') !== (nextSubRole === 'Invité'))
  ) {
    throw new HttpsError('invalid-argument', 'Le rôle et le profil sont incompatibles.');
  }
  if ((target.subRole === 'Invité' || nextSubRole === 'Invité') && !isResponsible) {
    throw new HttpsError('permission-denied', 'Seul un Responsable peut modifier un profil Invité.');
  }
  if (target.subRole === 'Invité' && nextSubRole !== 'Invité' && nextSubRole !== 'Accompagnateur') {
    throw new HttpsError('failed-precondition', 'Un profil Invité peut uniquement devenir Accompagnateur.');
  }

  const teamSnapshot = nextTeamId ? await db.collection('teams').doc(nextTeamId).get() : undefined;
  if (nextTeamId && !teamSnapshot?.exists) {
    throw new HttpsError('invalid-argument', 'Équipe introuvable.');
  }
  if (nextSubRole === 'Invité' && !nextTeamId) {
    throw new HttpsError('invalid-argument', 'Un profil Invité doit être assigné à une équipe.');
  }
  const canLeadTeam = nextRole === "Chef d'équipe" || nextRole === 'Responsable';
  if (canLeadTeam && nextTeamId) {
    const teamLeaderId = teamSnapshot?.get('leaderId');
    if (teamLeaderId && teamLeaderId !== hostId) {
      throw new HttpsError('already-exists', 'Cette équipe possède déjà un Chef d’équipe.');
    }
  }
  const currentLedTeams = await db.collection('teams').where('leaderId', '==', hostId).get();
  const currentLedTeam = currentLedTeams.docs.find(
    (document) => document.id !== nextTeamId || !canLeadTeam
  );
  if (currentLedTeam) {
    throw new HttpsError(
      'failed-precondition',
      'Modifiez d’abord le responsable dans la gestion de l’équipe avant de changer ce profil.'
    );
  }

  const username = typeof input.username === 'string' ? input.username.trim() : target.username;
  if (!username || username.length > 60) {
    throw new HttpsError('invalid-argument', 'Nom d’utilisateur invalide.');
  }
  if (normalizeUsername(username) !== normalizeUsername(target.username)) {
    const existing = await db.collection('hosts').get();
    if (existing.docs.some(
      (document) =>
        document.id !== hostId &&
        normalizeUsername(String(document.get('username') || '')) === normalizeUsername(username)
    )) {
      throw new HttpsError('already-exists', 'Ce nom d’utilisateur est déjà utilisé.');
    }
  }

  const updates: Record<string, unknown> = {
    username,
    role: nextRole,
    subRole: nextSubRole,
    teamId: nextTeamId,
    teamName: String(teamSnapshot?.get('name') || ''),
    updatedAt: new Date().toISOString(),
  };
  for (const field of ['lastName', 'firstNames', 'phone', 'location', 'status'] as const) {
    if (input[field] !== undefined) updates[field] = input[field];
  }
  if (updates.status !== undefined && !['active', 'suspended'].includes(String(updates.status))) {
    throw new HttpsError('invalid-argument', 'Statut de profil invalide.');
  }

  const password = typeof input.newPassword === 'string' ? input.newPassword.trim() : '';
  if (password && password.length < 8) {
    throw new HttpsError('invalid-argument', 'Le nouveau mot de passe doit comporter au moins 8 caractères.');
  }
  const nextStatus = updates.status || target.status;
  if (canLeadTeam && nextTeamId && nextStatus !== 'active') {
    throw new HttpsError(
      'failed-precondition',
      'Un responsable d’équipe doit avoir un compte actif.'
    );
  }
  const passwordRef = db.collection(PASSWORD_COLLECTION).doc(hostId);
  if (password) {
    updates.passwordHash = FieldValue.delete();
    updates.mustSetPassword = false;
  }

  let updatedHost = { ...target, ...updates } as HostProfile;
  await db.runTransaction(async (transaction) => {
    const freshTarget = await transaction.get(hostRef);
    if (!freshTarget.exists) throw new HttpsError('not-found', 'Hôte introuvable.');
    const freshTeam = nextTeamId
      ? await transaction.get(db.collection('teams').doc(nextTeamId))
      : undefined;
    if (nextTeamId && !freshTeam?.exists) {
      throw new HttpsError('invalid-argument', 'Équipe introuvable.');
    }
    const freshLedTeams = await transaction.get(
      db.collection('teams').where('leaderId', '==', hostId)
    );
    if (
      freshLedTeams.docs.some(
        (document) => document.id !== nextTeamId || !canLeadTeam
      )
    ) {
      throw new HttpsError(
        'failed-precondition',
        'Modifiez d’abord le responsable dans la gestion de l’équipe avant de changer ce profil.'
      );
    }
    const freshLeaderId = freshTeam?.get('leaderId');
    if (canLeadTeam && nextTeamId && freshLeaderId && freshLeaderId !== hostId) {
      throw new HttpsError('already-exists', 'Cette équipe possède déjà un Chef d’équipe.');
    }

    const transactionUpdates = {
      ...updates,
      teamName: String(freshTeam?.get('name') || ''),
    };
    const nextHost = {
      ...normalizeHostProfile(hostId, freshTarget.data() || {}),
      ...transactionUpdates,
    } as HostProfile;
    transaction.update(hostRef, transactionUpdates);
    if (canLeadTeam && nextTeamId && freshTeam && !freshLeaderId) {
      transaction.update(freshTeam.ref, {
        leaderId: hostId,
        leaderName: `${nextHost.firstNames} ${nextHost.lastName}`,
        leaderPhone: nextHost.phone,
        updatedAt: updates.updatedAt,
      });
    } else if (canLeadTeam && nextTeamId && freshTeam && freshLeaderId === hostId) {
      transaction.update(freshTeam.ref, {
        leaderName: `${nextHost.firstNames} ${nextHost.lastName}`,
        leaderPhone: nextHost.phone,
        updatedAt: updates.updatedAt,
      });
    }
    if (password) {
      transaction.set(passwordRef, {
        passwordHash: hashPassword(password),
        updatedAt: updates.updatedAt,
      });
    }
    updatedHost = nextHost;
  });
  await syncAuthClaims(updatedHost);
  if (updates.status === 'suspended') await adminAuth.revokeRefreshTokens(hostId);
});

export const transferPrincipalAuthority = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Connectez-vous pour transférer l’autorité.');
  await assertResponsible(request.auth.uid);
  const targetHostId = typeof request.data?.targetHostId === 'string' ? request.data.targetHostId : '';
  const targetRef = db.collection('hosts').doc(targetHostId);
  const targetSnapshot = await targetRef.get();
  if (!targetHostId || !targetSnapshot.exists || targetSnapshot.get('status') !== 'active') {
    throw new HttpsError('invalid-argument', 'Le Responsable cible doit être un profil actif.');
  }

  const principals = await db.collection('hosts').where('subRole', '==', 'Responsable principal').get();
  const now = new Date().toISOString();
  const batch = db.batch();
  for (const principal of principals.docs) {
    if (principal.id !== targetHostId) {
      batch.update(principal.ref, {
        role: 'Responsable',
        subRole: 'Responsable adjoint',
        updatedAt: now,
      });
    }
  }
  batch.update(targetRef, {
    role: 'Responsable',
    subRole: 'Responsable principal',
    updatedAt: now,
  });
  await batch.commit();

  for (const principal of principals.docs) {
    if (principal.id === targetHostId) continue;
    await syncAuthClaims({
      ...normalizeHostProfile(principal.id, principal.data()),
      role: 'Responsable',
      subRole: 'Responsable adjoint',
      updatedAt: now,
    });
  }
  await syncAuthClaims({
    ...normalizeHostProfile(targetHostId, targetSnapshot.data() || {}),
    role: 'Responsable',
    subRole: 'Responsable principal',
    updatedAt: now,
  });
});

export const updateHostPassword = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Connectez-vous pour modifier un mot de passe.');
  await assertResponsible(request.auth.uid);

  const hostId = typeof request.data?.hostId === 'string' ? request.data.hostId : '';
  const password = typeof request.data?.password === 'string' ? request.data.password.trim() : '';
  if (!hostId || password.length < 8 || password.length > 256) {
    throw new HttpsError('invalid-argument', 'Le nouveau mot de passe doit comporter au moins 8 caractères.');
  }
  const hostRef = db.collection('hosts').doc(hostId);
  const hostDoc = await hostRef.get();
  if (!hostDoc.exists) throw new HttpsError('not-found', 'Hôte introuvable.');

  const now = new Date().toISOString();
  await db.collection(PASSWORD_COLLECTION).doc(hostId).set({
    passwordHash: hashPassword(password),
    updatedAt: now,
  });
  await hostRef.update({
    passwordHash: FieldValue.delete(),
    mustSetPassword: false,
    updatedAt: now,
  });
  await adminAuth.revokeRefreshTokens(hostId).catch((error: unknown) => {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
  });
});

export const deleteHost = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Connectez-vous pour supprimer un profil.');
  await assertResponsible(request.auth.uid);

  const hostId = typeof request.data?.hostId === 'string' ? request.data.hostId : '';
  if (!hostId || hostId === request.auth.uid) {
    throw new HttpsError('invalid-argument', 'Ce profil ne peut pas être supprimé.');
  }
  const hostRef = db.collection('hosts').doc(hostId);
  const host = await hostRef.get();
  if (!host.exists) throw new HttpsError('not-found', 'Hôte introuvable.');
  if (host.get('subRole') === 'Invité') {
    const caller = await db.collection('hosts').doc(request.auth.uid).get();
    if (caller.get('subRole') !== 'Responsable principal') {
      throw new HttpsError(
        'permission-denied',
        'Seul le Responsable principal peut supprimer un profil Invité.'
      );
    }
  }
  if (host.get('subRole') === 'Responsable principal') {
    throw new HttpsError('failed-precondition', 'Impossible de supprimer le Responsable principal.');
  }
  const team = await db.collection('teams').where('leaderId', '==', hostId).limit(1).get();
  if (!team.empty) {
    throw new HttpsError('failed-precondition', 'Réattribuez d’abord l’équipe dirigée par cet hôte.');
  }

  await db.runTransaction(async (transaction) => {
    transaction.delete(hostRef);
    transaction.delete(db.collection(PASSWORD_COLLECTION).doc(hostId));
  });
  await adminAuth.deleteUser(hostId).catch((error: unknown) => {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
  });
});
