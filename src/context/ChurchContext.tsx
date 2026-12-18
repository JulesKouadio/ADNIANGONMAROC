import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { onIdTokenChanged, signInWithCustomToken, signOut } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';
import { auth, db, functions, handleFirestoreError, OperationType } from '../firebase';
import { CLOSURE_REASONS } from '../data/churchConstants';
import {
  AccountRole,
  AccompanimentTeam,
  DiscipleshipInfo,
  FollowUpState,
  FollowUpReminder,
  HostSubRole,
  HostUser,
  MonthlyFollowUp,
  NewSoul,
  ReportEditRequest,
  ReportEditUnlock,
  ReminderRecurrence,
  RexApproval,
} from '../types';
import {
  formatDateFr,
  formatLongDateFr,
  formatShortDateFr,
  parseDateTimestamp,
} from '../utils/date';
import { normalizePhone } from '../utils/crypto';
import {
  getDiscipleshipQualityErrors,
  requiresQualityObservation,
} from '../utils/discipleship';
import {
  isPreviousReportMonth,
  hasActiveReportEditAccess,
  isReportEditDeadlinePassed,
} from '../utils/reportEditing';
import { canReviewRex } from '../utils/rexApproval';
import { canOpenFollowUp } from '../utils/followUpPermissions';
import { getNextReminderDate } from '../utils/followUpReminders';

function stripUndefined<T extends Record<string, any>>(obj: T): T {
  const result: Record<string, any> = {};
  Object.keys(obj).forEach((key) => {
    const val = obj[key];
    if (val !== undefined) {
      if (val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
        result[key] = stripUndefined(val);
      } else {
        result[key] = val;
      }
    }
  });
  return result as T;
}

function hostFromData(id: string, raw: Record<string, unknown>): HostUser {
  const accountRoles: AccountRole[] = ['Responsable', "Chef d'équipe", 'Accompagnateur', 'Invité'];
  const hostSubRoles: HostSubRole[] = [
    'Responsable principal',
    'Responsable adjoint',
    "Chef d'équipe",
    'Accompagnateur',
    'Invité',
  ];
  if (
    typeof raw.username !== 'string' ||
    typeof raw.lastName !== 'string' ||
    typeof raw.firstNames !== 'string' ||
    typeof raw.phone !== 'string' ||
    typeof raw.mustSetPassword !== 'boolean' ||
    typeof raw.role !== 'string' ||
    !accountRoles.includes(raw.role as AccountRole) ||
    typeof raw.subRole !== 'string' ||
    !hostSubRoles.includes(raw.subRole as HostSubRole) ||
    (raw.status !== 'active' && raw.status !== 'suspended') ||
    typeof raw.createdAt !== 'string' ||
    typeof raw.updatedAt !== 'string'
  ) {
    throw new Error(`Le profil Firebase de l’hôte ${id} est invalide.`);
  }
  return {
    id,
    username: raw.username,
    mustSetPassword: raw.mustSetPassword,
    lastName: raw.lastName,
    firstNames: raw.firstNames,
    phone: raw.phone,
    location: typeof raw.location === 'string' ? raw.location : undefined,
    role: raw.role as AccountRole,
    subRole: raw.subRole as HostSubRole,
    teamId: typeof raw.teamId === 'string' ? raw.teamId : undefined,
    teamName: typeof raw.teamName === 'string' ? raw.teamName : undefined,
    status: raw.status,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function normalizeLegacySoul(raw: any, id: string): NewSoul {
  const nowShort = formatShortDateFr(new Date());
  const defaultDiscipolat: DiscipleshipInfo = {
    status: 'En attente',
    quality: 'Nouveau',
    basicCourse: 'Non',
    catechism: 'Non',
    isBaptized: false,
  };

  return {
    id,
    accueilMode: raw.accueilMode === 'express' || raw.accueilMode === 'long' ? raw.accueilMode : 'long',
    welcomeContextType: raw.welcomeContextType || 'Culte',
    welcomeMeetingDay: raw.welcomeMeetingDay || '',
    receptionDate: raw.receptionDate || nowShort,
    gender: raw.gender,
    lastName: raw.lastName || '',
    firstNames: raw.firstNames || '',
    phoneNumber: raw.phoneNumber || '',
    normalizedPhone: raw.normalizedPhone || normalizePhone(raw.phoneNumber || ''),
    commune: raw.commune || 'Yopougon',
    quartier: raw.quartier || raw.neighborhood || 'Maroc',
    secteur: raw.secteur || raw.neighborhood || 'Maroc Antenne',
    addressLandmark: raw.addressLandmark || '',
    gps: raw.gps || '',
    stayDuration: raw.stayDuration || 'Permanent',
    canReceiveVisit: raw.canReceiveVisit !== undefined ? Boolean(raw.canReceiveVisit) : true,
    visitDay: raw.visitDay || '',
    visitTime: raw.visitTime || '',
    visitRefusalReason: raw.visitRefusalReason || '',
    nextContactDate: raw.nextContactDate || '',
    arrivalContext: raw.arrivalContext || 'Librement',
    arrivalSubContext: raw.arrivalSubContext || '',
    arrivalReferrerName: raw.arrivalReferrerName || raw.knownPersonName || '',
    isChristian: raw.isChristian !== undefined ? Boolean(raw.isChristian) : false,
    isAssemblyMember: raw.isAssemblyMember,
    isBaptized: raw.isBaptized,
    isActiveInDepartment: raw.isActiveInDepartment,
    consentToContact: raw.consentToContact !== undefined ? Boolean(raw.consentToContact) : true,
    consentToContactDateLong: raw.consentToContactDateLong || formatLongDateFr(raw.createdAt || new Date()),
    consentToRecord: raw.consentToRecord !== undefined ? Boolean(raw.consentToRecord) : true,
    recordedById: raw.recordedById || '',
    recordedByName: raw.recordedByName || 'Hôte d\'accueil',
    recordedByPhone: raw.recordedByPhone || '',
    observation: raw.observation || '',
    assignedTeamId: raw.assignedTeamId || '',
    assignedTeamName: raw.assignedTeamName || raw.prayerCell || '',
    assignedAccompagnateurId: raw.assignedAccompagnateurId || '',
    assignedAccompagnateurName: raw.assignedAccompagnateurName || '',
    followUpState: raw.followUpState || (raw.followUpStatus ? 'ouvert' : 'en_attente_decision'),
    closureReason: raw.closureReason || '',
    closureReasonOther: raw.closureReasonOther || '',
    closedByName: raw.closedByName || '',
    closedAtDateLong: raw.closedAtDateLong || '',
    openedByName: raw.openedByName || '',
    openedAtDateLong: raw.openedAtDateLong || '',
    discipolat: raw.discipolat ? { ...defaultDiscipolat, ...raw.discipolat } : defaultDiscipolat,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

interface ChurchContextType {
  hosts: HostUser[];
  teams: AccompanimentTeam[];
  souls: NewSoul[];
  followUps: MonthlyFollowUp[];
  followUpReminders: FollowUpReminder[];
  currentHost: HostUser | null;
  loading: boolean;
  syncError: string | null;
  clearSyncError: () => void;

  // Auth
  login: (username: string, password: string) => Promise<HostUser>;
  logout: () => Promise<void>;

  // Host & Team mutations
  createHost: (input: {
    username: string;
    password: string;
    lastName: string;
    firstNames: string;
    phone: string;
    location: string;
    role: AccountRole;
    subRole: HostSubRole;
    teamId?: string;
  }) => Promise<string>;
  updateHost: (
    hostId: string,
    updates: Partial<Omit<HostUser, 'id' | 'createdAt'>> & { newPassword?: string }
  ) => Promise<void>;
  deleteHost: (hostId: string) => Promise<void>;
  transferPrincipalAuthority: (targetHostId: string) => Promise<void>;
  createTeam: (name: string, leaderId: string) => Promise<string>;
  updateTeam: (
    teamId: string,
    updates: { name?: string; leaderId?: string; status?: 'active' | 'suspended' }
  ) => Promise<void>;

  // Soul mutations
  findSoulByPhone: (phone: string, excludeSoulId?: string) => NewSoul | undefined;
  addNewSoul: (
    data: Omit<NewSoul, 'id' | 'createdAt' | 'updatedAt' | 'normalizedPhone' | 'followUpState'>
  ) => Promise<string>;
  updateSoul: (id: string, data: Partial<NewSoul>) => Promise<void>;
  deleteSoul: (id: string) => Promise<void>;
  assignSoulToTeam: (soulId: string, teamId: string) => Promise<void>;
  assignSoulToAccompagnateur: (soulId: string, hostId: string) => Promise<void>;
  openSoulFollowUp: (soulId: string) => Promise<void>;
  closeSoulFollowUp: (soulId: string, reason: string, reasonOther?: string) => Promise<void>;
  updateSoulDiscipleship: (soulId: string, discipolat: DiscipleshipInfo) => Promise<void>;

  // Monthly follow-up mutations (PLEF, REX, Reports)
  upsertMonthlyFollowUp: (
    data: Omit<MonthlyFollowUp, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<string>;
  requestLateReportEdit: (
    data: Omit<MonthlyFollowUp, 'id' | 'createdAt' | 'updatedAt' | 'reportEditRequest'>,
    reason: string
  ) => Promise<string>;
  reviewLateReportEditRequest: (id: string, approve: boolean) => Promise<void>;
  unlockPreviousMonthReport: (id: string) => Promise<void>;
  reviewRex: (id: string, approve: boolean) => Promise<void>;
  deleteMonthlyFollowUp: (id: string) => Promise<void>;
  createFollowUpReminder: (data: {
    date: string;
    description: string;
    soulId?: string;
    recurrence: ReminderRecurrence;
  }) => Promise<string>;
  completeFollowUpReminder: (id: string) => Promise<void>;
  deactivateFollowUpReminder: (id: string) => Promise<void>;

  // Export
  exportSoulsToCsv: (list?: NewSoul[]) => void;
}

const ChurchContext = createContext<ChurchContextType | null>(null);

export const ChurchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [hosts, setHosts] = useState<HostUser[]>([]);
  const [teams, setTeams] = useState<AccompanimentTeam[]>([]);
  const [souls, setSouls] = useState<NewSoul[]>([]);
  const [followUps, setFollowUps] = useState<MonthlyFollowUp[]>([]);
  const [followUpReminders, setFollowUpReminders] = useState<FollowUpReminder[]>([]);

  const [hostsLoaded, setHostsLoaded] = useState(false);
  const [teamsLoaded, setTeamsLoaded] = useState(false);
  const [soulsLoaded, setSoulsLoaded] = useState(false);
  const [followUpsLoaded, setFollowUpsLoaded] = useState(false);
  const [followUpRemindersLoaded, setFollowUpRemindersLoaded] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [loggedHostId, setLoggedHostId] = useState<string | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [authClaims, setAuthClaims] = useState<{ role?: AccountRole; teamId?: string } | null>(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      if (!user) {
        if (active) {
          setLoggedHostId(null);
          setAuthClaims(null);
          setAuthLoaded(true);
        }
        return;
      }

      try {
        const token = await user.getIdTokenResult();
        if (!active) return;
        const role = token.claims.role;
        setLoggedHostId(user.uid);
        setAuthClaims({
          role:
            role === 'Responsable' ||
            role === "Chef d'équipe" ||
            role === 'Accompagnateur' ||
            role === 'Invité'
              ? role
              : undefined,
          teamId: typeof token.claims.teamId === 'string' ? token.claims.teamId : '',
        });
        setAuthLoaded(true);
      } catch (error) {
        if (active) {
          setSyncError(error instanceof Error ? error.message : 'Impossible de vérifier la session Firebase.');
          setAuthLoaded(true);
        }
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Only subscribe to host profiles visible to the authenticated role.
  useEffect(() => {
    if (!authLoaded) return;
    if (!loggedHostId || !authClaims?.role) {
      setHosts([]);
      setHostsLoaded(true);
      return;
    }

    setHostsLoaded(false);
    const handleSnapshot = (snapshot: {
      docs: Array<{ id: string; data: () => Record<string, unknown> }>;
    }) => {
      try {
        const fetched = snapshot.docs.map((document) => hostFromData(document.id, document.data()));
        fetched.sort((a, b) => a.lastName.localeCompare(b.lastName));
        setHosts(fetched);
        setHostsLoaded(true);
      } catch (error) {
        setSyncError(`Erreur de synchronisation Firebase (Hôtes) : ${error instanceof Error ? error.message : String(error)}`);
        setHostsLoaded(true);
      }
    };
    const handleError = (error: Error) => {
      setSyncError(`Erreur de synchronisation Firebase (Hôtes) : ${error.message}`);
      setHostsLoaded(true);
    };

    if (authClaims.role === 'Responsable') {
      return onSnapshot(collection(db, 'hosts'), handleSnapshot, handleError);
    }
    if (authClaims.role === "Chef d'équipe" && authClaims.teamId) {
      return onSnapshot(
        query(collection(db, 'hosts'), where('teamId', '==', authClaims.teamId)),
        handleSnapshot,
        handleError
      );
    }
    return onSnapshot(
      doc(db, 'hosts', loggedHostId),
      (snapshot) => {
        try {
          setHosts(snapshot.exists() ? [hostFromData(snapshot.id, snapshot.data())] : []);
          setHostsLoaded(true);
        } catch (error) {
          setSyncError(`Erreur de synchronisation Firebase (Hôtes) : ${error instanceof Error ? error.message : String(error)}`);
          setHostsLoaded(true);
        }
      },
      handleError
    );
  }, [authLoaded, loggedHostId, authClaims]);

  // Sync teams
  useEffect(() => {
    if (!authLoaded) return;
    if (!loggedHostId) {
      setTeams([]);
      setTeamsLoaded(true);
      return;
    }
    setTeamsLoaded(false);
    const unsub = onSnapshot(
      collection(db, 'teams'),
      (snapshot) => {
        const fetched: AccompanimentTeam[] = snapshot.docs.map((d) => ({
          ...(d.data() as AccompanimentTeam),
          id: d.id,
        }));
        fetched.sort((a, b) => a.name.localeCompare(b.name));
        setTeams(fetched);
        setTeamsLoaded(true);
      },
      (error) => {
        setSyncError(`Erreur de synchronisation Firebase (Équipes) : ${error.message}`);
        setTeamsLoaded(true);
      }
    );
    return () => unsub();
  }, [authLoaded, loggedHostId]);

  // Scope soul snapshots to the signed-in role.
  useEffect(() => {
    if (!authLoaded) return;
    if (!loggedHostId || !authClaims?.role) {
      setSouls([]);
      setSoulsLoaded(true);
      return;
    }
    setSoulsLoaded(false);
    const fictionalSoulIds = ['soul_seed_1', 'soul_seed_2', 'soul_seed_3'];
    const soulsCollection = collection(db, 'newSouls');
    const soulsQuery =
      authClaims.role === 'Responsable'
        ? soulsCollection
        : authClaims.role === "Chef d'équipe" && authClaims.teamId
          ? query(soulsCollection, where('assignedTeamId', '==', authClaims.teamId))
          : authClaims.role === 'Accompagnateur'
            ? query(soulsCollection, where('assignedAccompagnateurId', '==', loggedHostId))
            : null;
    if (!soulsQuery) {
      setSouls([]);
      setSoulsLoaded(true);
      return;
    }
    const unsub = onSnapshot(
      soulsQuery,
      (snapshot) => {
        const fetched: NewSoul[] = snapshot.docs
          .filter((d) => !fictionalSoulIds.includes(d.id))
          .map((d) => normalizeLegacySoul(d.data(), d.id));
        fetched.sort(
          (a, b) =>
            parseDateTimestamp(b.receptionDate || b.createdAt) -
            parseDateTimestamp(a.receptionDate || a.createdAt)
        );
        setSouls(fetched);
        setSoulsLoaded(true);
      },
      (error) => {
        setSyncError(`Erreur de synchronisation Firebase (Âmes) : ${error.message}`);
        setSoulsLoaded(true);
      }
    );
    return () => unsub();
  }, [authLoaded, loggedHostId, authClaims]);

  // Scope monthly follow-ups to the signed-in role.
  useEffect(() => {
    if (!authLoaded) return;
    if (!loggedHostId || !authClaims?.role) {
      setFollowUps([]);
      setFollowUpsLoaded(true);
      return;
    }
    setFollowUpsLoaded(false);
    const followUpsCollection = collection(db, 'followUps');
    const followUpsQuery =
      authClaims.role === 'Responsable'
        ? followUpsCollection
        : authClaims.role === "Chef d'équipe" && authClaims.teamId
          ? query(followUpsCollection, where('teamId', '==', authClaims.teamId))
          : authClaims.role === 'Accompagnateur'
            ? query(followUpsCollection, where('accompagnateurId', '==', loggedHostId))
            : null;
    if (!followUpsQuery) {
      setFollowUps([]);
      setFollowUpsLoaded(true);
      return;
    }
    const unsub = onSnapshot(
      followUpsQuery,
      (snapshot) => {
        const fetched: MonthlyFollowUp[] = snapshot.docs.map((d) => ({
          ...(d.data() as MonthlyFollowUp),
          id: d.id,
        }));
        fetched.sort((a, b) => {
          if (b.year !== a.year) return b.year - a.year;
          return b.month - a.month;
        });
        setFollowUps(fetched);
        setFollowUpsLoaded(true);
      },
      (error) => {
        setSyncError(`Erreur de synchronisation Firebase (Suivis mensuels) : ${error.message}`);
        setFollowUpsLoaded(true);
      }
    );
    return () => unsub();
  }, [authLoaded, loggedHostId, authClaims]);

  useEffect(() => {
    if (!authLoaded) return;
    if (!loggedHostId) {
      setFollowUpReminders([]);
      setFollowUpRemindersLoaded(true);
      return;
    }
    setFollowUpRemindersLoaded(false);
    const unsub = onSnapshot(
      query(collection(db, 'followUpReminders'), where('hostId', '==', loggedHostId)),
      (snapshot) => {
        const fetched: FollowUpReminder[] = snapshot.docs.map((d) => ({
          ...(d.data() as FollowUpReminder),
          id: d.id,
        }));
        fetched.sort((a, b) => a.date.localeCompare(b.date));
        setFollowUpReminders(fetched);
        setFollowUpRemindersLoaded(true);
      },
      (error) => {
        setSyncError(`Erreur de synchronisation Firebase (Alertes de relance) : ${error.message}`);
        setFollowUpRemindersLoaded(true);
      }
    );
    return () => unsub();
  }, [authLoaded, loggedHostId]);

  const currentHost = useMemo(() => {
    if (!loggedHostId) return null;
    const found = hosts.find((h) => h.id === loggedHostId);
    if (!found || found.status === 'suspended') {
      return null;
    }
    return found;
  }, [hosts, loggedHostId]);

  // Revoke the local session as soon as the profile is no longer active.
  useEffect(() => {
    if (hostsLoaded && loggedHostId && authClaims?.role) {
      const found = hosts.find((h) => h.id === loggedHostId);
      if (!found || found.status === 'suspended') {
        void signOut(auth);
      }
    }
  }, [hostsLoaded, hosts, loggedHostId, authClaims]);

  const loading =
    !authLoaded ||
    Boolean(
      loggedHostId &&
        !(hostsLoaded && teamsLoaded && soulsLoaded && followUpsLoaded && followUpRemindersLoaded)
    );

  const clearSyncError = () => setSyncError(null);

  const login = async (username: string, password: string): Promise<HostUser> => {
    const authenticate = httpsCallable<
      { username: string; password: string },
      { customToken: string; host: HostUser }
    >(functions, 'loginWithUsername');
    const result = await authenticate({ username, password });
    const session = await signInWithCustomToken(auth, result.data.customToken);
    if (session.user.uid !== result.data.host.id) {
      await signOut(auth);
      throw new Error('La session Firebase ne correspond pas au profil authentifié.');
    }
    return result.data.host;
  };

  const logout = async () => {
    await signOut(auth);
  };

  // Host & Team mutations
  const createHost: ChurchContextType['createHost'] = async (input) => {
    const cleanUsername = input.username.trim();
    if ((input.role === 'Invité') !== (input.subRole === 'Invité')) {
      throw new Error('Le rôle et le profil « Invité » doivent correspondre.');
    }
    if (input.subRole === 'Invité') {
      if (!currentHost || currentHost.role !== 'Responsable') {
        throw new Error('Seul un Responsable peut créer un profil « Invité ».');
      }
      if (!input.teamId || !teams.some((team) => team.id === input.teamId)) {
        throw new Error('Un profil « Invité » doit être assigné à une équipe.');
      }
    }
    if (!cleanUsername) throw new Error("Le nom d'utilisateur est obligatoire.");
    if (hosts.some((h) => h.username.trim().toLowerCase() === cleanUsername.toLowerCase())) {
      throw new Error(`Le nom d'utilisateur "${cleanUsername}" est déjà utilisé.`);
    }
    if (input.password.trim().length < 8) {
      throw new Error('Le mot de passe doit comporter au moins 8 caractères.');
    }

    // Constraint: Only one Chef d'équipe per team
    if (
      (input.role === "Chef d'équipe" || input.role === 'Responsable') &&
      input.teamId
    ) {
      const team = teams.find((item) => item.id === input.teamId);
      const existingLeader = team?.leaderId
        ? hosts.find((host) => host.id === team.leaderId)
        : undefined;
      if (team?.leaderId) {
        throw new Error(
          `Cette équipe possède déjà un Chef d'équipe${existingLeader ? ` (${existingLeader.firstNames} ${existingLeader.lastName})` : ''}.`
        );
      }
    }

    const createProfile = httpsCallable<
      {
        username: string;
        password: string;
        lastName: string;
        firstNames: string;
        phone: string;
        location: string;
        role: AccountRole;
        subRole: HostSubRole;
        teamId?: string;
      },
      { id: string }
    >(functions, 'createHost');
    const result = await createProfile({
      ...input,
      username: cleanUsername,
      password: input.password.trim(),
      lastName: input.lastName.trim().toUpperCase(),
      firstNames: input.firstNames.trim(),
      phone: input.phone.trim(),
      location: input.location.trim(),
    });
    return result.data.id;
  };

  const updateHost: ChurchContextType['updateHost'] = async (hostId, updates) => {
    const target = hosts.find((h) => h.id === hostId);
    if (!target) throw new Error('Hôte introuvable.');

    if (updates.username) {
      const duplicate = hosts.find(
        (h) => h.id !== hostId && h.username.trim().toLowerCase() === updates.username!.trim().toLowerCase()
      );
      if (duplicate) {
        throw new Error(`Le nom d'utilisateur "${updates.username}" est déjà pris.`);
      }
    }

    const nextRole = updates.role || target.role;
    const nextSubRole = updates.subRole || target.subRole;
    const nextTeamId = updates.teamId !== undefined ? updates.teamId : target.teamId;
    const nextTeam = nextTeamId ? teams.find((t) => t.id === nextTeamId) : undefined;

    if ((nextRole === 'Invité') !== (nextSubRole === 'Invité')) {
      throw new Error('Le rôle et le profil « Invité » doivent correspondre.');
    }
    if (target.subRole === 'Invité' || nextSubRole === 'Invité') {
      if (!currentHost || currentHost.role !== 'Responsable') {
        throw new Error('Seul un Responsable peut modifier un profil « Invité ».');
      }
      if (target.subRole === 'Invité' && nextSubRole !== 'Invité' && nextSubRole !== 'Accompagnateur') {
        throw new Error('Un profil « Invité » peut uniquement devenir Accompagnateur.');
      }
      if (
        (target.subRole === 'Invité' || nextSubRole === 'Invité') &&
        (!nextTeamId || !nextTeam)
      ) {
        throw new Error('Un profil « Invité » doit être assigné à une équipe.');
      }
    }

    if (
      (nextRole === "Chef d'équipe" || nextRole === 'Responsable') &&
      nextTeamId
    ) {
      const teamAlreadyHasOtherLeader = teams.find(
        (t) => t.id === nextTeamId && t.leaderId && t.leaderId !== hostId
      );
      if (teamAlreadyHasOtherLeader) {
        throw new Error(
          `L'équipe "${teamAlreadyHasOtherLeader.name}" est déjà dirigée par ${teamAlreadyHasOtherLeader.leaderName}.`
        );
      }
    }

    if (updates.newPassword && updates.newPassword.trim().length > 0) {
      if (updates.newPassword.trim().length < 8) {
        throw new Error('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      }
    }

    const updateProfile = httpsCallable(functions, 'updateHostProfile');
    const profileUpdates: Record<string, unknown> = {
      hostId,
      newPassword: updates.newPassword?.trim() || '',
    };
    for (const field of [
      'username',
      'lastName',
      'firstNames',
      'phone',
      'location',
      'role',
      'subRole',
      'teamId',
      'status',
    ] as const) {
      if (updates[field] !== undefined) profileUpdates[field] = updates[field];
    }
    await updateProfile(profileUpdates);
    if (hostId === currentHost?.id) await auth.currentUser?.getIdToken(true);
  };

  const deleteHost: ChurchContextType['deleteHost'] = async (hostId) => {
    if (!currentHost || currentHost.role !== 'Responsable') {
      throw new Error('Seul un Responsable peut supprimer un hôte.');
    }

    const target = hosts.find((h) => h.id === hostId);
    if (!target) throw new Error('Hôte introuvable.');
    if (target.subRole === 'Responsable principal') {
      throw new Error('Impossible de supprimer le Responsable principal.');
    }
    if (target.id === currentHost.id) {
      throw new Error('Vous ne pouvez pas supprimer votre propre compte.');
    }

    const ledTeam = teams.find((team) => team.leaderId === hostId);
    if (ledTeam) {
      throw new Error(
        `Impossible de supprimer cet hôte : il dirige l'équipe « ${ledTeam.name} ». Réattribuez d'abord cette équipe.`
      );
    }

    const removeProfile = httpsCallable(functions, 'deleteHost');
    await removeProfile({ hostId });
  };

  const transferPrincipalAuthority = async (targetHostId: string) => {
    const target = hosts.find((h) => h.id === targetHostId);
    if (!target) throw new Error("Hôte cible introuvable.");
    if (target.status === 'suspended') {
      throw new Error("Impossible de léguer l'autorité à un compte suspendu.");
    }
    const transferAuthority = httpsCallable(functions, 'transferPrincipalAuthority');
    await transferAuthority({ targetHostId });
    await auth.currentUser?.getIdToken(true);
  };

  const createTeam = async (name: string, leaderId: string): Promise<string> => {
    const cleanName = name.trim();
    if (!cleanName) throw new Error("Le nom de l'équipe est obligatoire.");
    const leader = hosts.find((h) => h.id === leaderId);
    if (!leader || (leader.role !== "Chef d'équipe" && leader.role !== 'Responsable')) {
      throw new Error("Vous devez sélectionner un Chef d'équipe ou un Responsable.");
    }
    if (leader.status === 'suspended') {
      throw new Error("Ce Chef d'équipe est suspendu.");
    }
    const alreadyLeading = teams.find((t) => t.leaderId === leaderId);
    if (alreadyLeading) {
      throw new Error(
        `Ce Chef d'équipe dirige déjà l'équipe "${alreadyLeading.name}". Un Chef d'équipe ne peut pas être assigné à plus d'une équipe.`
      );
    }

    const teamId = 'team_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const nowIso = new Date().toISOString();
    const teamPayload: AccompanimentTeam = stripUndefined({
      id: teamId,
      name: cleanName,
      leaderId: leader.id,
      leaderName: `${leader.firstNames} ${leader.lastName}`,
      leaderPhone: leader.phone,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    try {
      await setDoc(doc(db, 'teams', teamId), teamPayload);
      await updateHost(leader.id, { teamId });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `teams/${teamId}`);
    }
    return teamId;
  };

  const updateTeam: ChurchContextType['updateTeam'] = async (teamId, updates) => {
    const existing = teams.find((t) => t.id === teamId);
    if (!existing) throw new Error("Équipe introuvable.");

    const nextLeaderId = updates.leaderId ?? existing.leaderId;
    const nextLeader = hosts.find((h) => h.id === nextLeaderId);
    if (
      !nextLeader ||
      (nextLeader.role !== "Chef d'équipe" && nextLeader.role !== 'Responsable')
    ) {
      throw new Error("Le responsable d'équipe doit être un Chef d'équipe ou un Responsable.");
    }
    const otherTeamLed = teams.find((t) => t.id !== teamId && t.leaderId === nextLeaderId);
    if (otherTeamLed) {
      throw new Error(
        `Ce Chef d'équipe dirige déjà "${otherTeamLed.name}". Un Chef d'équipe ne peut diriger qu'une seule équipe.`
      );
    }

    const nowIso = new Date().toISOString();
    const nextTeam: AccompanimentTeam = stripUndefined({
      ...existing,
      name: updates.name !== undefined ? updates.name.trim() : existing.name,
      leaderId: nextLeader.id,
      leaderName: `${nextLeader.firstNames} ${nextLeader.lastName}`,
      leaderPhone: nextLeader.phone,
      status: updates.status ?? existing.status,
      updatedAt: nowIso,
    });

    try {
      await setDoc(doc(db, 'teams', teamId), nextTeam);

      if (existing.leaderId !== nextLeader.id) {
        const oldLeader = hosts.find((h) => h.id === existing.leaderId);
        if (oldLeader) {
          await updateHost(oldLeader.id, { teamId: '' });
        }
      }

      await updateHost(nextLeader.id, { teamId });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `teams/${teamId}`);
    }
  };

  // Soul methods
  const findSoulByPhone = (phone: string, excludeSoulId?: string) => {
    const norm = normalizePhone(phone);
    if (!norm) return undefined;
    return souls.find((s) => s.id !== excludeSoulId && s.normalizedPhone === norm);
  };

  const addNewSoul: ChurchContextType['addNewSoul'] = async (data) => {
    const normPhone = normalizePhone(data.phoneNumber);
    if (!normPhone) throw new Error('Le numéro de téléphone est obligatoire.');
    const existingDuplicate = findSoulByPhone(data.phoneNumber);
    if (existingDuplicate) {
      throw new Error(
        `Une fiche existe déjà pour le numéro ${data.phoneNumber} (${existingDuplicate.firstNames} ${existingDuplicate.lastName}).`
      );
    }

    const soulId = 'soul_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const nowIso = new Date().toISOString();

    const payload: NewSoul = stripUndefined({
      ...data,
      id: soulId,
      normalizedPhone: normPhone,
      followUpState: 'en_attente_decision',
      discipolat: data.discipolat || {
        status: 'En attente',
        quality: 'Nouveau',
        basicCourse: 'Non',
        catechism: 'Non',
        isBaptized: false,
      },
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    try {
      await setDoc(doc(db, 'newSouls', soulId), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `newSouls/${soulId}`);
    }
    return soulId;
  };

  const updateSoul = async (id: string, updates: Partial<NewSoul>) => {
    const existing = souls.find((s) => s.id === id);
    if (!existing) throw new Error("Fiche d'âme introuvable.");

    if (updates.phoneNumber) {
      const dup = findSoulByPhone(updates.phoneNumber, id);
      if (dup) {
        throw new Error(
          `Ce numéro appartient déjà à ${dup.firstNames} ${dup.lastName}.`
        );
      }
    }

    const nowIso = new Date().toISOString();
    const merged: NewSoul = stripUndefined({
      ...existing,
      ...updates,
      normalizedPhone: updates.phoneNumber
        ? normalizePhone(updates.phoneNumber)
        : existing.normalizedPhone,
      updatedAt: nowIso,
    });

    try {
      await setDoc(doc(db, 'newSouls', id), merged);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `newSouls/${id}`);
    }
  };

  const updateSoulFields = async (id: string, updates: Partial<NewSoul>) => {
    if (!souls.some((soul) => soul.id === id)) {
      throw new Error("Fiche d'âme introuvable.");
    }

    const nowIso = new Date().toISOString();
    try {
      await updateDoc(
        doc(db, 'newSouls', id),
        stripUndefined({ ...updates, updatedAt: nowIso })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `newSouls/${id}`);
    }
  };

  const deleteSoul = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'newSouls', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `newSouls/${id}`);
    }
  };

  const assignSoulToTeam = async (soulId: string, teamId: string) => {
    if (!currentHost || currentHost.role !== 'Responsable') {
      throw new Error("Seul un Responsable peut assigner une âme à une équipe.");
    }
    const team = teams.find((t) => t.id === teamId);
    await updateSoulFields(soulId, {
      assignedTeamId: team?.id || '',
      assignedTeamName: team?.name || '',
      // Reset accompagnateur if team changed and previous accompagnateur is not in new team
      assignedAccompagnateurId: '',
      assignedAccompagnateurName: '',
    });
  };

  const assignSoulToAccompagnateur = async (soulId: string, hostId: string) => {
    if (!currentHost) throw new Error('Non connecté.');
    const targetHost = hosts.find((h) => h.id === hostId);
    if (!targetHost) throw new Error('Accompagnateur introuvable.');

    if (currentHost.role === "Chef d'équipe") {
      if (targetHost.id !== currentHost.id && targetHost.teamId !== currentHost.teamId) {
        throw new Error(
          "Un Chef d'équipe ne peut assigner une âme qu'à un Accompagnateur de son équipe ou à lui-même."
        );
      }
    } else if (currentHost.role !== 'Responsable') {
      throw new Error("Droits insuffisants pour assigner une âme.");
    }

    const team = targetHost.teamId ? teams.find((t) => t.id === targetHost.teamId) : undefined;
    await updateSoulFields(soulId, {
      assignedTeamId: team?.id || currentHost.teamId || '',
      assignedTeamName: team?.name || currentHost.teamName || '',
      assignedAccompagnateurId: targetHost.id,
      assignedAccompagnateurName: `${targetHost.firstNames} ${targetHost.lastName}`,
    });
  };

  const openSoulFollowUp = async (soulId: string) => {
    if (!currentHost || !auth.currentUser || auth.currentUser.uid !== currentHost.id) {
      throw new Error('Connectez-vous pour ouvrir un suivi.');
    }
    const soul = souls.find((item) => item.id === soulId);
    if (!soul) throw new Error('Âme introuvable.');
    if (!canOpenFollowUp(currentHost, soul)) {
      throw new Error('Vous ne pouvez ouvrir le suivi que dans votre périmètre.');
    }
    await updateSoulFields(soulId, {
      followUpState: 'ouvert',
      openedByName: `${currentHost.firstNames} ${currentHost.lastName}`,
      openedAtDateLong: formatLongDateFr(new Date()),
    });
  };

  const closeSoulFollowUp = async (soulId: string, reason: string, reasonOther?: string) => {
    if (!currentHost || !auth.currentUser || auth.currentUser.uid !== currentHost.id) {
      throw new Error('Connectez-vous pour fermer un suivi.');
    }
    if (currentHost.role !== 'Responsable') {
      throw new Error('Seul le Responsable peut fermer un suivi.');
    }
    const soul = souls.find((s) => s.id === soulId);
    if (!soul) throw new Error('Âme introuvable.');
    if (soul.accueilMode !== 'long') {
      throw new Error(
        "Impossible de fermer ce dossier : l'Accueil long de l'enregistrement doit d'abord être complété."
      );
    }
    if (!CLOSURE_REASONS.includes(reason)) {
      throw new Error('Veuillez sélectionner un motif de fermeture.');
    }
    if (reason === 'Autre' && (!reasonOther || !reasonOther.trim())) {
      throw new Error('Veuillez préciser le motif de fermeture dans le champ prévu.');
    }

    await updateSoulFields(soulId, {
      followUpState: 'ferme',
      closureReason: reason,
      closureReasonOther: reason === 'Autre' ? reasonOther?.trim() : '',
      closedByName: `${currentHost.firstNames} ${currentHost.lastName}`,
      closedAtDateLong: formatLongDateFr(new Date()),
    });
  };

  const updateSoulDiscipleship = async (soulId: string, discipolat: DiscipleshipInfo) => {
    const soul = souls.find((item) => item.id === soulId);
    if (!soul) throw new Error('Âme introuvable.');
    if (!currentHost || !auth.currentUser || auth.currentUser.uid !== currentHost.id) {
      throw new Error('Connectez-vous pour modifier le parcours de discipolat.');
    }
    if (
      currentHost.role !== 'Responsable' &&
      !(
        (currentHost.role === 'Accompagnateur' || currentHost.role === "Chef d'équipe") &&
        soul.assignedAccompagnateurId === currentHost.id
      )
    ) {
      throw new Error('Seul le Responsable ou l’accompagnateur assigné peut modifier ce parcours.');
    }
    if (
      discipolat.status === '1er Contact' &&
      !discipolat.firstContactDateLong?.trim()
    ) {
      throw new Error('La date du premier contact doit être saisie.');
    }

    const previous = soul.discipolat || {
      status: 'En attente',
      quality: 'Nouveau',
      basicCourse: 'Non',
      catechism: 'Non',
      isBaptized: false,
    };
    const requirementErrors = getDiscipleshipQualityErrors(discipolat, previous.quality);
    if (requirementErrors.length > 0) {
      throw new Error(requirementErrors.join(' '));
    }

    const previousQualityHistory = previous.qualityHistory || [];
    const nextQualityHistory = discipolat.qualityHistory || [];
    const qualityChanged = previous.quality !== discipolat.quality;
    if (nextQualityHistory.length !== previousQualityHistory.length + (qualityChanged ? 1 : 0)) {
      throw new Error("L'historique des changements de qualité est invalide.");
    }
    if (qualityChanged) {
      const change = nextQualityHistory[previousQualityHistory.length];
      if (
        !change ||
        change.from !== previous.quality ||
        change.to !== discipolat.quality ||
        !change.dateShort ||
        change.dateShort === '-'
      ) {
        throw new Error('Une date courte est obligatoire pour chaque changement de qualité.');
      }
      if (
        requiresQualityObservation(change.from, change.to) &&
        !change.observation?.trim()
      ) {
        throw new Error('Une observation est obligatoire pour ce changement de qualité.');
      }
    }

    const previousCourseHistory = previous.courseHistory || [];
    const nextCourseHistory = discipolat.courseHistory || [];
    const courseChanges = [
      previous.basicCourse !== discipolat.basicCourse
        ? {
            course: 'Cours de base' as const,
            from: previous.basicCourse,
            to: discipolat.basicCourse,
          }
        : null,
      previous.catechism !== discipolat.catechism
        ? {
            course: 'Catéchisme' as const,
            from: previous.catechism,
            to: discipolat.catechism,
          }
        : null,
    ].filter((change) => change !== null);
    const newCourseChanges = nextCourseHistory.slice(previousCourseHistory.length);
    if (newCourseChanges.length !== courseChanges.length) {
      throw new Error("L'historique des changements de cours est invalide.");
    }
    for (const expected of courseChanges) {
      const change = newCourseChanges.find(
        (item) =>
          item.course === expected.course &&
          item.from === expected.from &&
          item.to === expected.to &&
          Boolean(item.dateShort) &&
          item.dateShort !== '-'
      );
      if (!change) {
        throw new Error('Une date courte est obligatoire pour chaque changement de cours.');
      }
    }

    await updateSoulFields(soulId, { discipolat });
  };

  // Monthly follow-ups
  const upsertMonthlyFollowUp: ChurchContextType['upsertMonthlyFollowUp'] = async (data) => {
    const id = data.id || `fu_${data.soulId}_${data.year}_${data.month}`;
    const existing = followUps.find((f) => f.id === id);
    const nowIso = new Date().toISOString();

    const rexChanged = (data.rex || '').trim() !== (existing?.rex || '').trim();
    const hasRex = Boolean(data.rex && data.rex.trim());
    const reportChanged = (data.report || '').trim() !== (existing?.report || '').trim();
    const hasReport = Boolean(data.report && data.report.trim());
    const now = new Date(nowIso);

    if (
      isReportEditDeadlinePassed(data.year, data.month, now) &&
      reportChanged &&
      (!existing ||
        existing.accompagnateurId !== currentHost?.id ||
        !hasActiveReportEditAccess(existing, currentHost.id, now))
    ) {
      throw new Error(
        'Le délai de modification est expiré. Demandez au Responsable une ouverture temporaire du rapport.'
      );
    }

    const payload: MonthlyFollowUp = stripUndefined({
      ...data,
      id,
      rex: data.rex?.trim() || '',
      rexDateShort: hasRex
        ? rexChanged || !existing?.rexDateShort
          ? formatShortDateFr(new Date())
          : existing.rexDateShort
        : '',
      rexApproval: hasRex
        ? rexChanged || !existing?.rexApproval || existing.rexApproval.status === 'rejected'
          ? { status: 'pending', submittedAt: nowIso }
          : existing.rexApproval
        : undefined,
      report: data.report?.trim() || '',
      reportSubmittedAt: hasReport
        ? existing?.reportSubmittedAt || existing?.reportUpdatedAt || nowIso
        : '',
      reportUpdatedAt: hasReport
        ? reportChanged || !existing?.reportUpdatedAt
          ? nowIso
          : existing.reportUpdatedAt
        : '',
      reportEditRequest: existing?.reportEditRequest,
      reportEditUnlock: existing?.reportEditUnlock,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    });

    try {
      await setDoc(doc(db, 'followUps', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `followUps/${id}`);
    }
    return id;
  };

  const requestLateReportEdit: ChurchContextType['requestLateReportEdit'] = async (
    data,
    reason
  ) => {
    if (!currentHost) {
      throw new Error('Connectez-vous pour demander la modification d’un rapport.');
    }

    const now = new Date();
    if (!isReportEditDeadlinePassed(data.year, data.month, now)) {
      throw new Error('La période normale de modification du rapport est encore ouverte.');
    }

    const id = `fu_${data.soulId}_${data.year}_${data.month}`;
    const existing = followUps.find((entry) => entry.id === id);
    const soul = souls.find((entry) => entry.id === data.soulId);
    if (!soul) throw new Error('Âme introuvable pour cette demande.');

    const ownerId = existing?.accompagnateurId || soul.assignedAccompagnateurId;
    if (ownerId !== currentHost.id) {
      throw new Error('Seul l’accompagnateur responsable de ce rapport peut demander sa modification.');
    }

    if (existing?.reportEditRequest?.status === 'pending') {
      throw new Error('Une demande est déjà en attente pour ce rapport.');
    }
    if (hasActiveReportEditAccess(existing, currentHost.id, now)) {
      throw new Error('Une période de modification est déjà ouverte pour ce rapport.');
    }

    const nowIso = now.toISOString();
    const reportEditRequest: ReportEditRequest = {
      requestedById: currentHost.id,
      requestedByName: `${currentHost.firstNames} ${currentHost.lastName}`,
      requestedAt: nowIso,
      reason: reason.trim(),
      status: 'pending',
    };
    const base = existing || {
      ...data,
      id,
      report: '',
      reportSubmittedAt: '',
      reportUpdatedAt: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const payload: MonthlyFollowUp = stripUndefined({
      ...base,
      id,
      report: existing?.report || '',
      reportSubmittedAt:
        existing?.reportSubmittedAt || existing?.reportUpdatedAt || '',
      reportUpdatedAt: existing?.reportUpdatedAt || '',
      reportEditRequest,
      reportEditUnlock: existing?.reportEditUnlock,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    });

    try {
      await setDoc(doc(db, 'followUps', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `followUps/${id}`);
    }
    return id;
  };

  const reviewLateReportEditRequest: ChurchContextType['reviewLateReportEditRequest'] = async (
    id,
    approve
  ) => {
    if (currentHost?.role !== 'Responsable') {
      throw new Error('Seul un Responsable peut traiter les demandes de modification tardive.');
    }

    const entry = followUps.find((item) => item.id === id);
    const request = entry?.reportEditRequest;
    if (!entry || !request || request.status !== 'pending') {
      throw new Error('Cette demande n’est plus en attente.');
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const nextRequest: ReportEditRequest = {
      ...request,
      status: approve ? 'approved' : 'rejected',
      reviewedById: currentHost.id,
      reviewedByName: `${currentHost.firstNames} ${currentHost.lastName}`,
      reviewedAt: nowIso,
      ...(approve
        ? {
            accessGrantedAt: nowIso,
            accessExpiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(),
            accessExpiresAtMillis: now.getTime() + 7 * 24 * 60 * 60 * 1000,
          }
        : {}),
    };

    try {
      await updateDoc(doc(db, 'followUps', id), {
        reportEditRequest: nextRequest,
        updatedAt: nowIso,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `followUps/${id}`);
    }
  };

  const unlockPreviousMonthReport: ChurchContextType['unlockPreviousMonthReport'] = async (
    id
  ) => {
    if (!currentHost || currentHost.role !== "Chef d'équipe" || !currentHost.teamId) {
      throw new Error('Seul un Chef d’équipe actif peut déverrouiller un rapport.');
    }

    const entry = followUps.find((item) => item.id === id);
    if (!entry || !entry.report?.trim()) {
      throw new Error('Aucun rapport enregistré à déverrouiller.');
    }
    if (
      entry.teamId !== currentHost.teamId ||
      !isPreviousReportMonth(entry.year, entry.month)
    ) {
      throw new Error('Le Chef d’équipe peut déverrouiller uniquement le rapport du mois précédent de son équipe.');
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const reportEditUnlock: ReportEditUnlock = {
      teamId: currentHost.teamId,
      accompagnateurId: entry.accompagnateurId,
      grantedById: currentHost.id,
      grantedByName: `${currentHost.firstNames} ${currentHost.lastName}`,
      grantedAt: now.toISOString(),
      accessExpiresAt: expiresAt.toISOString(),
      accessExpiresAtMillis: expiresAt.getTime(),
    };

    try {
      await updateDoc(doc(db, 'followUps', id), {
        reportEditUnlock,
        updatedAt: now.toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `followUps/${id}`);
    }
  };

  const reviewRex: ChurchContextType['reviewRex'] = async (id, approve) => {
    const reviewer = currentHost;
    if (!reviewer) throw new Error('Connectez-vous pour valider un REX.');

    const nowIso = new Date().toISOString();

    try {
      await runTransaction(db, async (transaction) => {
        const reference = doc(db, 'followUps', id);
        const snapshot = await transaction.get(reference);
        if (!snapshot.exists()) throw new Error('Ce REX n’existe plus.');

        const entry = { ...snapshot.data(), id: snapshot.id } as MonthlyFollowUp;
        if (
          !entry.rex?.trim() ||
          (entry.rexApproval && entry.rexApproval.status !== 'pending')
        ) {
          throw new Error('Ce REX n’est plus en attente de validation.');
        }
        if (!canReviewRex(entry, reviewer, hosts, teams)) {
          throw new Error(
            'La validation est réservée au Chef d’équipe concerné, ou à un Responsable si aucun Chef actif n’est disponible.'
          );
        }

        const approval: RexApproval = {
          submittedAt: entry.rexApproval?.submittedAt || entry.updatedAt || nowIso,
          status: approve ? 'approved' : 'rejected',
          reviewedById: reviewer.id,
          reviewedByName: `${reviewer.firstNames} ${reviewer.lastName}`,
          reviewedAt: nowIso,
        };
        transaction.update(reference, { rexApproval: approval, updatedAt: nowIso });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `followUps/${id}`);
    }
  };

  const deleteMonthlyFollowUp = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'followUps', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `followUps/${id}`);
    }
  };

  const createFollowUpReminder: ChurchContextType['createFollowUpReminder'] = async (data) => {
    if (!currentHost) {
      throw new Error('Connectez-vous pour créer une alerte de relance.');
    }

    const date = data.date.trim();
    const description = data.description.trim();
    const dateParts = date.split('-').map(Number);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      dateParts.length !== 3 ||
      !dateParts.every(Number.isFinite) ||
      dateParts[0] < 1000 ||
      dateParts[1] < 1 ||
      dateParts[1] > 12 ||
      dateParts[2] < 1
    ) {
      throw new Error('Veuillez choisir une date valide pour cette alerte.');
    }
    const selectedDate = new Date(dateParts[0], dateParts[1] - 1, dateParts[2]);
    if (
      selectedDate.getFullYear() !== dateParts[0] ||
      selectedDate.getMonth() !== dateParts[1] - 1 ||
      selectedDate.getDate() !== dateParts[2]
    ) {
      throw new Error('Veuillez choisir une date valide pour cette alerte.');
    }
    if (!description || description.length > 1000) {
      throw new Error('La description de l’alerte doit contenir entre 1 et 1000 caractères.');
    }
    if (!['none', 'daily', 'weekly', 'monthly'].includes(data.recurrence)) {
      throw new Error('Fréquence de récurrence invalide.');
    }

    const linkedSoul = data.soulId ? souls.find((soul) => soul.id === data.soulId) : undefined;
    if (data.soulId && !linkedSoul) {
      throw new Error('L’âme associée à cette alerte est introuvable.');
    }

    const reminderRef = doc(collection(db, 'followUpReminders'));
    const nowIso = new Date().toISOString();
    const reminder: FollowUpReminder = stripUndefined({
      id: reminderRef.id,
      hostId: currentHost.id,
      hostName: `${currentHost.firstNames} ${currentHost.lastName}`,
      soulId: linkedSoul?.id,
      soulName: linkedSoul ? `${linkedSoul.firstNames} ${linkedSoul.lastName}` : undefined,
      date,
      description,
      recurrence: data.recurrence,
      recurrenceDayOfMonth:
        data.recurrence === 'monthly' ? dateParts[2] : undefined,
      completed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    try {
      await setDoc(reminderRef, reminder);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `followUpReminders/${reminderRef.id}`);
    }
    return reminderRef.id;
  };

  const completeFollowUpReminder = async (id: string) => {
    if (!currentHost) {
      throw new Error('Connectez-vous pour terminer une alerte de relance.');
    }
    const reminder = followUpReminders.find((item) => item.id === id);
    if (!reminder || reminder.hostId !== currentHost.id) {
      throw new Error('Cette alerte de relance est introuvable ou ne vous appartient pas.');
    }
    if (reminder.completed) return;

    const nowIso = new Date().toISOString();
    const recurrence = reminder.recurrence || 'none';
    try {
      if (recurrence === 'none') {
        await updateDoc(doc(db, 'followUpReminders', id), {
          completed: true,
          completedAt: nowIso,
          updatedAt: nowIso,
        });
      } else {
        await updateDoc(doc(db, 'followUpReminders', id), {
          date: getNextReminderDate(
            reminder.date,
            recurrence,
            new Date(),
            reminder.recurrenceDayOfMonth
          ),
          completed: false,
          lastCompletedAt: nowIso,
          updatedAt: nowIso,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `followUpReminders/${id}`);
    }
  };

  const deactivateFollowUpReminder = async (id: string) => {
    if (!currentHost) {
      throw new Error('Connectez-vous pour désactiver une alerte de relance.');
    }
    const reminder = followUpReminders.find((item) => item.id === id);
    if (!reminder || reminder.hostId !== currentHost.id) {
      throw new Error('Cette alerte de relance est introuvable ou ne vous appartient pas.');
    }
    if (reminder.completed) return;

    const nowIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'followUpReminders', id), {
        completed: true,
        completedAt: nowIso,
        updatedAt: nowIso,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `followUpReminders/${id}`);
    }
  };

  const exportSoulsToCsv = (list: NewSoul[] = souls) => {
    if (list.length === 0) {
      return;
    }

    const headers = [
      'Mode Enregistrement',
      'Contexte Accueil',
      'Date Réception',
      'Genre',
      'Nom',
      'Prénoms',
      'Téléphone',
      'Commune',
      'Quartier',
      'Secteur',
      'Repère',
      'GPS',
      'Durée',
      'Contexte Arrivée',
      'Chrétien',
      'Membre',
      'Baptisé',
      'Actif Département',
      'Visite Possible',
      'Jour Visite',
      'Heure Visite',
      'Date prochain contact',
      'Accord Contact (Date longue)',
      'Équipe Assignée',
      'Accompagnateur Assigné',
      'État Suivi',
      'Statut Discipolat',
      'Qualité Discipolat',
      'Cours de base',
      'Catéchisme',
      'Département',
      'Enregistré par',
      'Observation',
    ];

    const esc = (v: unknown) => {
      if (v === undefined || v === null || v === '') return '""';
      return `"${String(v).replace(/"/g, '""')}"`;
    };

    const rows = list.map((s) => [
      esc(s.accueilMode === 'long' ? 'Accueil long' : 'Accueil express'),
      esc(
        s.welcomeContextType +
          (s.welcomeMeetingDay ? ` (${s.welcomeMeetingDay})` : '')
      ),
      esc(s.receptionDate),
      esc(s.gender || '-'),
      esc(s.lastName),
      esc(s.firstNames),
      esc(s.phoneNumber),
      esc(s.commune),
      esc(s.quartier),
      esc(s.secteur),
      esc(s.addressLandmark || '-'),
      esc(s.gps || '-'),
      esc(s.stayDuration || '-'),
      esc(
        s.arrivalContext
          ? `${s.arrivalContext}${s.arrivalSubContext ? ` (${s.arrivalSubContext})` : ''}${
              s.arrivalReferrerName ? ` - ${s.arrivalReferrerName}` : ''
            }`
          : '-'
      ),
      esc(s.isChristian ? 'Oui' : 'Non'),
      esc(s.isAssemblyMember === undefined ? '-' : s.isAssemblyMember ? 'Oui' : 'Non'),
      esc(s.isBaptized === undefined ? '-' : s.isBaptized ? 'Oui' : 'Non'),
      esc(s.isActiveInDepartment === undefined ? '-' : s.isActiveInDepartment ? 'Oui' : 'Non'),
      esc(s.canReceiveVisit === undefined ? '-' : s.canReceiveVisit ? 'Oui' : 'Non'),
      esc(s.visitDay || '-'),
      esc(s.visitTime || '-'),
      esc(s.nextContactDate || '-'),
      esc(s.consentToContactDateLong),
      esc(s.assignedTeamName || 'Non assignée'),
      esc(s.assignedAccompagnateurName || 'Non assigné'),
      esc(s.followUpState),
      esc(s.discipolat?.status || 'En attente'),
      esc(s.discipolat?.quality || 'Nouveau'),
      esc(s.discipolat?.basicCourse || 'Non'),
      esc(s.discipolat?.catechism || 'Non'),
      esc(s.discipolat?.department || '-'),
      esc(s.recordedByName),
      esc(s.observation || '-'),
    ]);

    const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `registre_ames_${formatDateFr(new Date()).replace(/\//g, '-')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <ChurchContext.Provider
      value={{
        hosts,
        teams,
        souls,
        followUps,
        followUpReminders,
        currentHost,
        loading,
        syncError,
        clearSyncError,
        login,
        logout,
        createHost,
        updateHost,
        deleteHost,
        transferPrincipalAuthority,
        createTeam,
        updateTeam,
        findSoulByPhone,
        addNewSoul,
        updateSoul,
        deleteSoul,
        assignSoulToTeam,
        assignSoulToAccompagnateur,
        openSoulFollowUp,
        closeSoulFollowUp,
        updateSoulDiscipleship,
        upsertMonthlyFollowUp,
        requestLateReportEdit,
        reviewLateReportEditRequest,
        unlockPreviousMonthReport,
        reviewRex,
        deleteMonthlyFollowUp,
        createFollowUpReminder,
        completeFollowUpReminder,
        deactivateFollowUpReminder,
        exportSoulsToCsv,
      }}
    >
      {children}
    </ChurchContext.Provider>
  );
};

export const useChurch = () => {
  const ctx = useContext(ChurchContext);
  if (!ctx) throw new Error('useChurch must be used within a ChurchProvider');
  return ctx;
};
