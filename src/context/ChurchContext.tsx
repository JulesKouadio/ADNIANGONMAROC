import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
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
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { CLOSURE_REASONS } from '../data/churchConstants';
import {
  AccountRole,
  AccompanimentTeam,
  CustomAlert,
  DiscipleshipInfo,
  FollowUpState,
  FollowUpReminder,
  HostSubRole,
  HostUser,
  HumanSex,
  MonthlyFollowUp,
  NewSoul,
  ReportEditRequest,
  ReportEditUnlock,
  ReminderRecurrence,
  RexApproval,
  SuspensionHistoryEntry,
} from '../types';
import {
  formatDateFr,
  formatLongDateFr,
  formatShortDateFr,
  parseDateObject,
  parseDateTimestamp,
} from '../utils/date';
import {
  formatPhone10Digits,
  generateNoPhoneCode,
  hashPassword,
  isGeneratedNoPhone,
  normalizePhone,
} from '../utils/crypto';

const SESSION_HOST_ID_KEY = 'ad_niangon_maroc_session_host_id';
const normalizeUser = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
import {
  getDiscipleshipQualityErrors,
  requiresQualityObservation,
} from '../utils/discipleship';
import {
  hasActiveReportEditAccess,
  isReportEditDeadlinePassed,
} from '../utils/reportEditing';
import { canReviewRex } from '../utils/rexApproval';
import { canOpenFollowUp } from '../utils/followUpPermissions';
import { getNextReminderDate } from '../utils/followUpReminders';

const normalizeTeamLabel = (value?: string) => (value || '').trim().toLowerCase();
const isHostMatchingTeam = (
  host: Pick<HostUser, 'teamId' | 'teamName'>,
  teamId?: string,
  teamName?: string
): boolean => {
  if (teamId && host.teamId === teamId) return true;
  if (!host.teamId && teamName && normalizeTeamLabel(host.teamName) === normalizeTeamLabel(teamName)) {
    return true;
  }
  return false;
};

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
    throw new Error(`Le profil de l’hôte ${id} est invalide.`);
  }
  return {
    id,
    username: raw.username,
    passwordHash: typeof raw.passwordHash === 'string' ? raw.passwordHash : undefined,
    mustSetPassword: raw.mustSetPassword,
    lastName: raw.lastName,
    firstNames: raw.firstNames,
    phone: raw.phone,
    gender: raw.gender === 'Masculin' || raw.gender === 'Féminin' ? raw.gender : undefined,
    birthDateShort: typeof raw.birthDateShort === 'string' ? raw.birthDateShort : undefined,
    commune: typeof raw.commune === 'string' ? raw.commune : undefined,
    quartier: typeof raw.quartier === 'string' ? raw.quartier : undefined,
    gps: typeof raw.gps === 'string' ? raw.gps : undefined,
    location: typeof raw.location === 'string' ? raw.location : undefined,
    role: raw.role as AccountRole,
    subRole: raw.subRole as HostSubRole,
    teamId: typeof raw.teamId === 'string' ? raw.teamId : undefined,
    teamName: typeof raw.teamName === 'string' ? raw.teamName : undefined,
    status: raw.status,
    suspendedWithTeam: Boolean(raw.suspendedWithTeam),
    suspensionCount: typeof raw.suspensionCount === 'number' ? raw.suspensionCount : 0,
    reinstatementCount: typeof raw.reinstatementCount === 'number' ? raw.reinstatementCount : 0,
    lastSuspendedAt: typeof raw.lastSuspendedAt === 'string' ? raw.lastSuspendedAt : undefined,
    lastReinstatedAt: typeof raw.lastReinstatedAt === 'string' ? raw.lastReinstatedAt : undefined,
    lastSuspensionReason:
      typeof raw.lastSuspensionReason === 'string' ? raw.lastSuspensionReason : undefined,
    lastReinstatementReason:
      typeof raw.lastReinstatementReason === 'string' ? raw.lastReinstatementReason : undefined,
    suspensionHistory: Array.isArray(raw.suspensionHistory)
      ? (raw.suspensionHistory as SuspensionHistoryEntry[])
      : [],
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
  const rawPhone = String(raw.phoneNumber || '').trim();
  const safePhone = rawPhone || '00 00 00 00 00';
  const safeNormPhone = normalizePhone(raw.normalizedPhone || safePhone) || '0000000000';
  const rawDiscipolat = raw.discipolat || raw.discipulat;

  return {
    id,
    accueilMode: raw.accueilMode === 'express' || raw.accueilMode === 'long' ? raw.accueilMode : 'long',
    welcomeContextType: raw.welcomeContextType || 'Culte',
    welcomeMeetingDay: raw.welcomeMeetingDay || '',
    receptionDate: raw.receptionDate || nowShort,
    gender: raw.gender,
    birthDateShort: raw.birthDateShort || '',
    ageBracket: raw.ageBracket || '',
    lastName: raw.lastName || '',
    firstNames: raw.firstNames || '',
    phoneReachable:
      raw.phoneReachable !== undefined
        ? Boolean(raw.phoneReachable)
        : !isGeneratedNoPhone(safePhone),
    phoneOwnerType: raw.phoneOwnerType,
    thirdPartyRelation: raw.thirdPartyRelation,
    phoneNumber: safePhone,
    normalizedPhone: safeNormPhone,
    secondaryPhoneOwnerType: raw.secondaryPhoneOwnerType,
    secondaryThirdPartyRelation: raw.secondaryThirdPartyRelation,
    secondaryPhoneNumber: raw.secondaryPhoneNumber || '',
    commune: raw.commune || 'Yopougon',
    quartier: raw.quartier || raw.neighborhood || 'Maroc',
    secteur: raw.secteur || raw.neighborhood || 'Maroc Antenne',
    addressLandmark: raw.addressLandmark || '',
    gps: raw.gps || '',
    stayDuration: raw.stayDuration || 'Permanent',
    canReceiveVisit: raw.canReceiveVisit !== undefined ? Boolean(raw.canReceiveVisit) : true,
    availability: raw.availability,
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
    recordedByName: raw.recordedByName || "Hôte d'accueil",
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
    discipolat: rawDiscipolat ? { ...defaultDiscipolat, ...rawDiscipolat } : defaultDiscipolat,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

interface ChurchContextType {
  hosts: HostUser[];
  teams: AccompanimentTeam[];
  souls: NewSoul[];
  followUps: MonthlyFollowUp[];
  alerts: CustomAlert[];
  followUpReminders: FollowUpReminder[];
  currentHost: HostUser | null;
  loading: boolean;
  syncError: string | null;
  clearSyncError: () => void;

  // Auth & Password self-management
  checkLoginStatus: (username: string) => {
    exists: boolean;
    mustSetPassword: boolean;
    suspended: boolean;
    fullName?: string;
    subRole?: string;
  };
  setupFirstPassword: (username: string, newPassword: string) => Promise<HostUser>;
  login: (username: string, password: string) => Promise<HostUser>;
  logout: () => void;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  recoverPassword: (input: {
    username: string;
    lastName: string;
    phone: string;
    newPassword: string;
  }) => Promise<void>;

  // Host & Team mutations
  createHost: (input: {
    username: string;
    password: string;
    lastName: string;
    firstNames: string;
    phone: string;
    gender?: HumanSex;
    birthDateShort?: string;
    commune?: string;
    quartier?: string;
    gps?: string;
    location?: string;
    role: AccountRole;
    subRole: HostSubRole;
    teamId?: string;
    createdAt?: string;
  }) => Promise<string>;
  updateHost: (
    hostId: string,
    updates: Partial<Omit<HostUser, 'id'>> & { newPassword?: string }
  ) => Promise<void>;
  deleteHost: (hostId: string) => Promise<void>;
  suspendHost: (hostId: string, reason: string) => Promise<void>;
  reinstateHost: (hostId: string, reason: string) => Promise<void>;
  transferPrincipalAuthority: (targetHostId: string) => Promise<void>;
  createTeam: (name: string, leaderId: string) => Promise<string>;
  updateTeam: (
    teamId: string,
    updates: { name?: string; leaderId?: string; status?: 'active' | 'suspended' }
  ) => Promise<void>;
  suspendTeam: (teamId: string, reason: string) => Promise<void>;
  reinstateTeam: (teamId: string, reason: string) => Promise<void>;
  assignHostToTeam: (hostId: string, teamId: string) => Promise<void>;

  // Soul mutations
  findSoulByPhone: (phone: string, excludeSoulId?: string) => NewSoul | undefined;
  generateProvisionalPhone: () => string;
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
  unlockAllLockedReportsForSoul: (soulId: string) => Promise<number>;
  reviewRex: (id: string, approve: boolean) => Promise<void>;
  deleteMonthlyFollowUp: (id: string) => Promise<void>;
  createFollowUpReminder: (data: {
    date: string;
    description: string;
    soulId?: string;
    recurrence: ReminderRecurrence;
    whatsappPhone?: string;
  }) => Promise<string>;
  completeFollowUpReminder: (id: string) => Promise<void>;
  deactivateFollowUpReminder: (id: string) => Promise<void>;

  // Custom Alerts
  createCustomAlert: (input: {
    soulId: string;
    soulName: string;
    teamId?: string;
    title: string;
    dueDateIso: string;
    dueTime: string;
  }) => Promise<string>;
  toggleCustomAlertDone: (alertId: string) => Promise<void>;
  deleteCustomAlert: (alertId: string) => Promise<void>;

  // Export
  exportSoulsToCsv: (list?: NewSoul[]) => void;
}

const ChurchContext = createContext<ChurchContextType | null>(null);

export const ChurchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [hosts, setHosts] = useState<HostUser[]>([]);
  const [teams, setTeams] = useState<AccompanimentTeam[]>([]);
  const [souls, setSouls] = useState<NewSoul[]>([]);
  const [followUps, setFollowUps] = useState<MonthlyFollowUp[]>([]);
  const [alerts, setAlerts] = useState<CustomAlert[]>([]);
  const [followUpReminders, setFollowUpReminders] = useState<FollowUpReminder[]>([]);

  const [hostsLoaded, setHostsLoaded] = useState(false);
  const [teamsLoaded, setTeamsLoaded] = useState(false);
  const [soulsLoaded, setSoulsLoaded] = useState(false);
  const [followUpsLoaded, setFollowUpsLoaded] = useState(false);
  const [alertsLoaded, setAlertsLoaded] = useState(false);
  const [followUpRemindersLoaded, setFollowUpRemindersLoaded] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [loggedHostId, setLoggedHostId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SESSION_HOST_ID_KEY);
    } catch {
      return null;
    }
  });

  // Sync hosts directly from Firestore (pre-Cloud-Functions flow)
  useEffect(() => {
    setHostsLoaded(false);
    const unsub = onSnapshot(
      collection(db, 'hosts'),
      (snapshot) => {
        try {
          const fetched = snapshot.docs.map((document) =>
            hostFromData(document.id, document.data() as Record<string, unknown>)
          );
          fetched.sort((a, b) => a.lastName.localeCompare(b.lastName));
          setHosts(fetched);
          setHostsLoaded(true);
        } catch (error) {
          setSyncError(
            `Erreur de synchronisation (Hôtes) : ${error instanceof Error ? error.message : String(error)}`
          );
          setHostsLoaded(true);
        }
      },
      (error) => {
        setSyncError(`Erreur de synchronisation (Hôtes) : ${error.message}`);
        setHostsLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  // Sync teams
  useEffect(() => {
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
        setSyncError(`Erreur de synchronisation (Équipes) : ${error.message}`);
        setTeamsLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  // Sync souls
  useEffect(() => {
    setSoulsLoaded(false);
    const fictionalSoulIds = ['soul_seed_1', 'soul_seed_2', 'soul_seed_3'];
    const unsub = onSnapshot(
      collection(db, 'newSouls'),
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
        setSyncError(`Erreur de synchronisation (Âmes) : ${error.message}`);
        setSoulsLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  // Sync monthly follow-ups
  useEffect(() => {
    setFollowUpsLoaded(false);
    const unsub = onSnapshot(
      collection(db, 'followUps'),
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
        setSyncError(`Erreur de synchronisation (Suivis mensuels) : ${error.message}`);
        setFollowUpsLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  // Sync custom alerts
  useEffect(() => {
    setAlertsLoaded(false);
    const unsub = onSnapshot(
      collection(db, 'alerts'),
      (snapshot) => {
        const fetched: CustomAlert[] = snapshot.docs.map((d) => ({
          ...(d.data() as CustomAlert),
          id: d.id,
        }));
        fetched.sort((a, b) =>
          `${a.dueDateIso} ${a.dueTime}`.localeCompare(`${b.dueDateIso} ${b.dueTime}`)
        );
        setAlerts(fetched);
        setAlertsLoaded(true);
      },
      (error) => {
        console.warn('Synchronisation des alertes indisponible:', error.message);
        setAlerts([]);
        setAlertsLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  // Sync reminders (gracefully degrades if live rules don't include followUpReminders yet)
  useEffect(() => {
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
        console.warn('Synchronisation des rappels indisponible:', error.message);
        setFollowUpReminders([]);
        setFollowUpRemindersLoaded(true);
      }
    );
    return () => unsub();
  }, [loggedHostId]);

  const currentHost = useMemo(() => {
    if (!loggedHostId) return null;
    const found = hosts.find((h) => h.id === loggedHostId);
    if (!found || found.status === 'suspended') {
      return null;
    }
    return found;
  }, [hosts, loggedHostId]);

  // Clear local session if the host profile is deleted or suspended.
  useEffect(() => {
    if (hostsLoaded && loggedHostId) {
      const found = hosts.find((h) => h.id === loggedHostId);
      if (!found || found.status === 'suspended') {
        setLoggedHostId(null);
        try {
          localStorage.removeItem(SESSION_HOST_ID_KEY);
        } catch {}
      }
    }
  }, [hostsLoaded, hosts, loggedHostId]);

  const loading = !(
    hostsLoaded &&
    teamsLoaded &&
    soulsLoaded &&
    followUpsLoaded &&
    alertsLoaded &&
    followUpRemindersLoaded
  );

  const clearSyncError = () => setSyncError(null);

  const login = async (username: string, password: string): Promise<HostUser> => {
    const clean = normalizeUser(username);
    let liveHosts = hosts;
    try {
      const snap = await getDocs(collection(db, 'hosts'));
      if (!snap.empty) {
        liveHosts = snap.docs.map((d) =>
          hostFromData(d.id, d.data() as Record<string, unknown>)
        );
        liveHosts.sort((a, b) => a.lastName.localeCompare(b.lastName));
        setHosts(liveHosts);
      }
    } catch (err) {
      console.warn('Could not refresh hosts during login, using cached snapshot:', err);
    }
    const matched = liveHosts.find((h) => normalizeUser(h.username) === clean);
    if (!matched) {
      throw new Error("Nom d'utilisateur ou mot de passe incorrect.");
    }
    if (matched.status === 'suspended') {
      throw new Error(
        'Votre compte est actuellement suspendu. Veuillez contacter le Responsable.'
      );
    }
    const pwHash = await hashPassword(password.trim());
    if (!matched.passwordHash || pwHash !== matched.passwordHash) {
      throw new Error("Nom d'utilisateur ou mot de passe incorrect.");
    }
    setLoggedHostId(matched.id);
    try {
      localStorage.setItem(SESSION_HOST_ID_KEY, matched.id);
    } catch {}
    return matched;
  };

  const checkLoginStatus = (username: string) => {
    const clean = normalizeUser(username);
    const matched = hosts.find((h) => normalizeUser(h.username) === clean);
    if (!matched) {
      return { exists: false, mustSetPassword: false, suspended: false };
    }
    return {
      exists: true,
      mustSetPassword: Boolean(matched.mustSetPassword),
      suspended: matched.status === 'suspended',
      fullName: `${matched.firstNames} ${matched.lastName}`,
      subRole: matched.subRole,
    };
  };

  const setupFirstPassword = async (username: string, newPassword: string): Promise<HostUser> => {
    const clean = normalizeUser(username);
    const matched = hosts.find((h) => normalizeUser(h.username) === clean);
    if (!matched) {
      throw new Error("Nom d'utilisateur introuvable.");
    }
    if (matched.status === 'suspended') {
      throw new Error('Ce compte est suspendu. Contactez un Responsable.');
    }
    if (newPassword.trim().length < 4) {
      throw new Error('Le mot de passe doit contenir au moins 4 caractères.');
    }
    const pwHash = await hashPassword(newPassword.trim());
    const nowIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'hosts', matched.id), {
        passwordHash: pwHash,
        mustSetPassword: false,
        updatedAt: nowIso,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `hosts/${matched.id}`);
    }
    setLoggedHostId(matched.id);
    try {
      localStorage.setItem(SESSION_HOST_ID_KEY, matched.id);
    } catch {}
    return { ...matched, passwordHash: pwHash, mustSetPassword: false };
  };

  const logout = () => {
    setLoggedHostId(null);
    try {
      localStorage.removeItem(SESSION_HOST_ID_KEY);
    } catch {}
  };

  const changeOwnPassword = async (currentPassword: string, newPassword: string) => {
    if (!currentHost) throw new Error('Non connecté.');
    const curHash = await hashPassword(currentPassword.trim());
    if (!currentHost.passwordHash || curHash !== currentHost.passwordHash) {
      throw new Error('Le mot de passe actuel est incorrect.');
    }
    if (newPassword.trim().length < 4) {
      throw new Error('Le nouveau mot de passe doit contenir au moins 4 caractères.');
    }
    const nextHash = await hashPassword(newPassword.trim());
    try {
      await updateDoc(doc(db, 'hosts', currentHost.id), {
        passwordHash: nextHash,
        mustSetPassword: false,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `hosts/${currentHost.id}`);
    }
  };

  const recoverPassword: ChurchContextType['recoverPassword'] = async ({
    username,
    lastName,
    phone,
    newPassword,
  }) => {
    if (newPassword.trim().length < 4) {
      throw new Error('Le nouveau mot de passe doit contenir au moins 4 caractères.');
    }
    const snap = await getDocs(collection(db, 'hosts'));
    const liveHosts = snap.docs.map((d) =>
      hostFromData(d.id, d.data() as Record<string, unknown>)
    );
    const cleanUser = normalizeUser(username);
    const cleanLast = lastName.trim().toUpperCase();
    const normPhone = normalizePhone(phone);
    const matched = liveHosts.find(
      (h) =>
        normalizeUser(h.username) === cleanUser &&
        h.lastName.trim().toUpperCase() === cleanLast &&
        normalizePhone(h.phone) === normPhone
    );
    if (!matched) {
      throw new Error(
        "Aucune correspondance trouvée avec ce nom d'utilisateur, nom de famille et numéro de téléphone. Contactez un Responsable si besoin."
      );
    }
    if (matched.status === 'suspended') {
      throw new Error('Ce compte est suspendu. Veuillez contacter un Responsable.');
    }
    const nextHash = await hashPassword(newPassword.trim());
    try {
      await updateDoc(doc(db, 'hosts', matched.id), {
        passwordHash: nextHash,
        mustSetPassword: false,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `hosts/${matched.id}`);
    }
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
    if (input.password.trim().length < 4) {
      throw new Error('Le mot de passe doit comporter au moins 4 caractères.');
    }

    const canLeadTeam = input.role === "Chef d'équipe" || input.role === 'Responsable';
    const team = input.teamId ? teams.find((item) => item.id === input.teamId) : undefined;
    if (canLeadTeam && team?.leaderId) {
      const existingLeader = hosts.find((host) => host.id === team.leaderId);
      throw new Error(
        `Cette équipe possède déjà un Chef d'équipe${existingLeader ? ` (${existingLeader.firstNames} ${existingLeader.lastName})` : ''}.`
      );
    }

    const hostId = 'host_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const nowIso = new Date().toISOString();
    const parsedCreatedAt = input.createdAt ? parseDateObject(input.createdAt) : null;
    const createdAtIso = parsedCreatedAt ? parsedCreatedAt.toISOString() : nowIso;
    const pwHash = await hashPassword(input.password.trim());
    const formattedPhone = formatPhone10Digits(input.phone);
    const phoneToSave =
      normalizePhone(formattedPhone).length === 10 ? formattedPhone : input.phone.trim();
    const communeTrim = input.commune?.trim() || '';
    const quartierTrim = input.quartier?.trim() || '';
    const computedLocation =
      communeTrim && quartierTrim
        ? `${communeTrim} · ${quartierTrim}`
        : input.location?.trim() || '';

    const payload: HostUser = stripUndefined({
      id: hostId,
      username: cleanUsername,
      passwordHash: pwHash,
      mustSetPassword: false,
      lastName: input.lastName.trim().toUpperCase(),
      firstNames: input.firstNames.trim(),
      phone: phoneToSave,
      gender: input.gender,
      birthDateShort: input.birthDateShort,
      commune: communeTrim || undefined,
      quartier: quartierTrim || undefined,
      gps: input.gps?.trim() || undefined,
      location: computedLocation,
      role: input.role,
      subRole: input.subRole,
      teamId: input.teamId || '',
      teamName: team?.name || '',
      status: 'active',
      suspensionCount: 0,
      reinstatementCount: 0,
      suspensionHistory: [],
      createdAt: createdAtIso,
      updatedAt: nowIso,
    });

    try {
      await setDoc(doc(db, 'hosts', hostId), payload);
      if (canLeadTeam && team) {
        await updateDoc(doc(db, 'teams', team.id), {
          leaderId: hostId,
          leaderName: `${payload.firstNames} ${payload.lastName}`,
          leaderPhone: payload.phone,
          updatedAt: nowIso,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `hosts/${hostId}`);
    }
    return hostId;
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

    let nextPasswordHash = target.passwordHash;
    if (updates.newPassword && updates.newPassword.trim().length > 0) {
      if (updates.newPassword.trim().length < 4) {
        throw new Error('Le nouveau mot de passe doit contenir au moins 4 caractères.');
      }
      nextPasswordHash = await hashPassword(updates.newPassword.trim());
    }

    const nowIso = new Date().toISOString();
    const { newPassword: _newPassword, createdAt: nextCreatedAtRaw, ...restUpdates } = updates;
    const parsedCreatedAt = nextCreatedAtRaw ? parseDateObject(nextCreatedAtRaw) : null;
    const nextCreatedAt = parsedCreatedAt ? parsedCreatedAt.toISOString() : target.createdAt;
    const nextCommune = updates.commune !== undefined ? updates.commune : target.commune;
    const nextQuartier = updates.quartier !== undefined ? updates.quartier : target.quartier;
    const nextLocation =
      nextCommune && nextQuartier
        ? `${nextCommune} · ${nextQuartier}`
        : updates.location !== undefined
        ? updates.location
        : target.location || '';
    const merged: HostUser = stripUndefined({
      ...target,
      ...restUpdates,
      location: nextLocation,
      passwordHash: nextPasswordHash,
      mustSetPassword: false,
      teamId: nextTeamId || '',
      teamName: nextTeam ? nextTeam.name : updates.teamName !== undefined ? updates.teamName : '',
      createdAt: nextCreatedAt,
      updatedAt: nowIso,
    });

    const canLeadTeam = nextRole === "Chef d'équipe" || nextRole === 'Responsable';
    try {
      await setDoc(doc(db, 'hosts', hostId), merged);
      if (canLeadTeam && nextTeam && !nextTeam.leaderId) {
        await updateDoc(doc(db, 'teams', nextTeam.id), {
          leaderId: hostId,
          leaderName: `${merged.firstNames} ${merged.lastName}`,
          leaderPhone: merged.phone,
          updatedAt: nowIso,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `hosts/${hostId}`);
    }
  };

  const deleteHost: ChurchContextType['deleteHost'] = async (hostId) => {
    if (!currentHost || (currentHost.role !== 'Responsable' && currentHost.role !== "Chef d'équipe")) {
      throw new Error("Droits insuffisants pour supprimer un hôte d'accueil.");
    }

    const target = hosts.find((h) => h.id === hostId);
    if (!target) throw new Error('Hôte introuvable.');
    if (target.subRole === 'Responsable principal') {
      throw new Error('Impossible de supprimer le Responsable principal.');
    }
    if (target.id === currentHost.id) {
      throw new Error('Vous ne pouvez pas supprimer votre propre compte.');
    }
    if (
      currentHost.role === "Chef d'équipe" &&
      (!isHostMatchingTeam(target, currentHost.teamId, currentHost.teamName) ||
        (target.role !== 'Accompagnateur' && target.role !== 'Invité'))
    ) {
      throw new Error(
        "Un Chef d'équipe ne peut supprimer que les Accompagnateurs ou Invités de sa propre équipe."
      );
    }

    const ledTeam = teams.find((team) => team.leaderId === hostId);
    if (ledTeam) {
      throw new Error(
        `Impossible de supprimer cet hôte : il dirige l'équipe « ${ledTeam.name} ». Réattribuez d'abord cette équipe.`
      );
    }

    try {
      await deleteDoc(doc(db, 'hosts', hostId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `hosts/${hostId}`);
    }
  };

  const suspendHost = async (hostId: string, reason: string) => {
    if (!reason.trim()) throw new Error('Un motif est obligatoire pour suspendre un hôte.');
    const target = hosts.find((h) => h.id === hostId);
    if (!target) throw new Error('Hôte introuvable.');
    if (target.subRole === 'Responsable principal') {
      throw new Error('Impossible de suspendre le Responsable principal.');
    }
    const dateLong = formatLongDateFr(new Date());
    const byName = currentHost ? `${currentHost.firstNames} ${currentHost.lastName}` : 'Responsable';
    const entry: SuspensionHistoryEntry = {
      action: 'suspended',
      reason: reason.trim(),
      dateLong,
      byName,
    };
    const nextHistory = [...(target.suspensionHistory || []), entry].slice(-50);
    await updateHost(hostId, {
      status: 'suspended',
      suspendedWithTeam: false,
      suspensionCount: (target.suspensionCount || 0) + 1,
      lastSuspendedAt: dateLong,
      lastSuspensionReason: reason.trim(),
      suspensionHistory: nextHistory,
    });
  };

  const reinstateHost = async (hostId: string, reason: string) => {
    if (!reason.trim()) throw new Error('Un motif est obligatoire pour rétablir un hôte.');
    const target = hosts.find((h) => h.id === hostId);
    if (!target) throw new Error('Hôte introuvable.');
    const dateLong = formatLongDateFr(new Date());
    const byName = currentHost ? `${currentHost.firstNames} ${currentHost.lastName}` : 'Responsable';
    const entry: SuspensionHistoryEntry = {
      action: 'reinstated',
      reason: reason.trim(),
      dateLong,
      byName,
    };
    const nextHistory = [...(target.suspensionHistory || []), entry].slice(-50);
    await updateHost(hostId, {
      status: 'active',
      suspendedWithTeam: false,
      reinstatementCount: (target.reinstatementCount || 0) + 1,
      lastReinstatedAt: dateLong,
      lastReinstatementReason: reason.trim(),
      suspensionHistory: nextHistory,
    });
  };

  const transferPrincipalAuthority = async (targetHostId: string) => {
    const target = hosts.find((h) => h.id === targetHostId);
    if (!target) throw new Error("Hôte cible introuvable.");
    if (target.status === 'suspended') {
      throw new Error("Impossible de léguer l'autorité à un compte suspendu.");
    }
    const nowIso = new Date().toISOString();
    const batch = writeBatch(db);
    hosts.forEach((host) => {
      if (host.subRole === 'Responsable principal' && host.id !== targetHostId) {
        batch.update(doc(db, 'hosts', host.id), {
          role: 'Responsable',
          subRole: 'Responsable adjoint',
          updatedAt: nowIso,
        });
      }
    });
    batch.update(doc(db, 'hosts', targetHostId), {
      role: 'Responsable',
      subRole: 'Responsable principal',
      updatedAt: nowIso,
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `hosts/${targetHostId}`);
    }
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
      await updateHost(leader.id, { teamId, teamName: teamPayload.name });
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
          await updateHost(oldLeader.id, { teamId: '', teamName: '' });
        }
      }

      await updateHost(nextLeader.id, { teamId, teamName: nextTeam.name });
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
      secteur: data.secteur || data.quartier || '',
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

    const allowedKeys = new Set([
      'id', 'accueilMode', 'welcomeContextType', 'welcomeMeetingDay', 'receptionDate',
      'gender', 'birthDateShort', 'ageBracket', 'lastName', 'firstNames',
      'phoneReachable', 'phoneOwnerType', 'thirdPartyRelation', 'phoneNumber', 'normalizedPhone',
      'secondaryPhoneOwnerType', 'secondaryThirdPartyRelation', 'secondaryPhoneNumber',
      'commune', 'quartier', 'secteur', 'addressLandmark', 'gps', 'stayDuration',
      'canReceiveVisit', 'availability', 'visitDay', 'visitTime', 'visitRefusalReason',
      'nextContactDate',
      'arrivalContext', 'arrivalSubContext', 'arrivalReferrerName',
      'isChristian', 'isAssemblyMember', 'isBaptized', 'isActiveInDepartment',
      'consentToContact', 'consentToContactDateLong', 'consentToRecord',
      'recordedById', 'recordedByName', 'recordedByPhone', 'observation',
      'assignedTeamId', 'assignedTeamName', 'assignedAccompagnateurId', 'assignedAccompagnateurName',
      'followUpState', 'closureReason', 'closureReasonOther', 'closedByName', 'closedAtDateLong',
      'openedByName', 'openedAtDateLong', 'discipolat', 'createdAt', 'updatedAt',
    ]);
    const requiredKeys: (keyof NewSoul)[] = [
      'accueilMode', 'welcomeContextType', 'receptionDate', 'lastName', 'firstNames',
      'phoneNumber', 'normalizedPhone', 'commune', 'quartier',
      'isChristian', 'consentToContact', 'consentToContactDateLong', 'consentToRecord',
      'recordedByName', 'followUpState', 'createdAt', 'updatedAt',
    ];
    const extraKeys = Object.keys(payload).filter((k) => !allowedKeys.has(k));
    if (extraKeys.length > 0) {
      throw new Error(`Champ(s) non autorisé(s) détecté(s) : ${extraKeys.join(', ')}.`);
    }
    const missingKeys = requiredKeys.filter((k) => !(k in payload));
    if (missingKeys.length > 0) {
      throw new Error(`Champ(s) obligatoire(s) manquant(s) : ${missingKeys.join(', ')}.`);
    }
    const stringMax: Partial<Record<keyof NewSoul, number>> = {
      welcomeMeetingDay: 30, receptionDate: 40, birthDateShort: 50, ageBracket: 60,
      lastName: 100, firstNames: 150, phoneNumber: 30, normalizedPhone: 30,
      secondaryPhoneNumber: 30, commune: 100, quartier: 100, secteur: 100,
      addressLandmark: 300, gps: 120, stayDuration: 30, visitDay: 150, visitTime: 150,
      visitRefusalReason: 300, nextContactDate: 40, arrivalContext: 50,
      arrivalSubContext: 80, arrivalReferrerName: 150, consentToContactDateLong: 60,
      recordedById: 128, recordedByName: 150, recordedByPhone: 30, observation: 1500,
      createdAt: 50, updatedAt: 50,
    };
    for (const [key, max] of Object.entries(stringMax) as [keyof NewSoul, number][]) {
      const val = payload[key];
      if (val !== undefined && (typeof val !== 'string' || val.length > max)) {
        throw new Error(
          `Le champ « ${String(key)} » est invalide ou dépasse ${max} caractères.`
        );
      }
    }

    try {
      await setDoc(doc(db, 'newSouls', soulId), payload);
    } catch (err) {
      console.error('Payload rejeté (newSouls/' + soulId + '):', payload);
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
      secteur: updates.secteur !== undefined ? updates.secteur : existing.secteur || updates.quartier || existing.quartier || '',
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

    const existingSoul = souls.find((s) => s.id === soulId);
    const team = targetHost.teamId ? teams.find((t) => t.id === targetHost.teamId) : undefined;
    await updateSoulFields(soulId, {
      assignedTeamId: team?.id || existingSoul?.assignedTeamId || currentHost.teamId || '',
      assignedTeamName: team?.name || existingSoul?.assignedTeamName || currentHost.teamName || '',
      assignedAccompagnateurId: targetHost.id,
      assignedAccompagnateurName: `${targetHost.firstNames} ${targetHost.lastName}`,
    });
  };

  const openSoulFollowUp = async (soulId: string) => {
    if (!currentHost) {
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
    if (!currentHost) {
      throw new Error('Connectez-vous pour fermer un suivi.');
    }
    if (currentHost.role !== 'Responsable') {
      throw new Error('Seul le Responsable peut fermer un suivi.');
    }
    const soul = souls.find((s) => s.id === soulId);
    if (!soul) throw new Error('Âme introuvable.');
    if (soul.discipolat?.quality === 'Intégré') {
      throw new Error(
        "Un suivi ne peut pas être fermé pour une âme de qualité « Intégré » : l'accompagnement spirituel est implicite et à vie."
      );
    }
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
    if (!currentHost) {
      throw new Error('Connectez-vous pour modifier le parcours de discipolat.');
    }
    if (soul.assignedAccompagnateurId && soul.assignedAccompagnateurId !== currentHost.id) {
      throw new Error(
        'Accès en lecture seule : seul l’accompagnateur assigné peut modifier ce parcours de discipolat.'
      );
    }
    if (
      !soul.assignedAccompagnateurId &&
      currentHost.role !== 'Responsable' &&
      !(currentHost.role === "Chef d'équipe" && currentHost.teamId && soul.assignedTeamId === currentHost.teamId)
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
    const soul = souls.find((item) => item.id === data.soulId);
    if (
      soul?.assignedAccompagnateurId &&
      currentHost &&
      soul.assignedAccompagnateurId !== currentHost.id
    ) {
      throw new Error(
        'Accès en lecture seule : seul l’accompagnateur assigné peut modifier ce tableau de bord.'
      );
    }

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
        'Le délai de modification est expiré. Veuillez demander verbalement à votre Chef d’équipe de déverrouiller ce rapport (7 jours).'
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
    if (!entry) {
      throw new Error('Aucun rapport enregistré à déverrouiller.');
    }
    const soul = souls.find((s) => s.id === entry.soulId);
    const entryBelongsToTeam =
      entry.teamId === currentHost.teamId || soul?.assignedTeamId === currentHost.teamId;
    if (!entryBelongsToTeam || !isReportEditDeadlinePassed(entry.year, entry.month)) {
      throw new Error('Le Chef d’équipe peut déverrouiller uniquement les rapports verrouillés de son équipe.');
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const reportEditUnlock: ReportEditUnlock = {
      teamId: entry.teamId || currentHost.teamId,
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

  const unlockAllLockedReportsForSoul: ChurchContextType['unlockAllLockedReportsForSoul'] = async (
    soulId
  ) => {
    if (!currentHost || currentHost.role !== "Chef d'équipe" || !currentHost.teamId) {
      throw new Error('Seul un Chef d’équipe actif peut déverrouiller les rapports.');
    }
    const soul = souls.find((s) => s.id === soulId);
    if (!soul || soul.assignedTeamId !== currentHost.teamId) {
      throw new Error('Cette âme n’appartient pas à votre équipe.');
    }

    const now = new Date();
    const lockedEntries = followUps.filter(
      (entry) =>
        entry.soulId === soulId &&
        isReportEditDeadlinePassed(entry.year, entry.month, now)
    );
    if (lockedEntries.length === 0) {
      throw new Error('Aucun mois verrouillé à déverrouiller pour cette âme.');
    }

    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const batch = writeBatch(db);
    lockedEntries.forEach((entry) => {
      const reportEditUnlock: ReportEditUnlock = {
        teamId: entry.teamId || currentHost.teamId!,
        accompagnateurId: entry.accompagnateurId,
        grantedById: currentHost.id,
        grantedByName: `${currentHost.firstNames} ${currentHost.lastName}`,
        grantedAt: now.toISOString(),
        accessExpiresAt: expiresAt.toISOString(),
        accessExpiresAtMillis: expiresAt.getTime(),
      };
      batch.update(doc(db, 'followUps', entry.id), {
        reportEditUnlock,
        updatedAt: now.toISOString(),
      });
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `followUps/${soulId}`);
    }
    return lockedEntries.length;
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
    const entry = followUps.find((item) => item.id === id);
    const soul = entry ? souls.find((item) => item.id === entry.soulId) : undefined;
    const ownerId = soul?.assignedAccompagnateurId || entry?.accompagnateurId;
    if (ownerId && currentHost && ownerId !== currentHost.id) {
      throw new Error(
        'Accès en lecture seule : seul l’accompagnateur assigné peut supprimer cette ligne.'
      );
    }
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

    const rawWhatsapp = data.whatsappPhone !== undefined ? data.whatsappPhone.trim() : (currentHost.phone || '').trim();
    const formattedWhatsapp = rawWhatsapp ? formatPhone10Digits(rawWhatsapp) : '';
    const digitsOnly = normalizePhone(formattedWhatsapp);
    if (rawWhatsapp && digitsOnly.length < 8) {
      throw new Error('Veuillez saisir un numéro WhatsApp valide pour recevoir l’alerte.');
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
      whatsappPhone: formattedWhatsapp || undefined,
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

  const suspendTeam = async (teamId: string, reason: string) => {
    if (!reason.trim()) throw new Error('Un motif est obligatoire pour suspendre une équipe.');
    const existing = teams.find((t) => t.id === teamId);
    if (!existing) throw new Error('Équipe introuvable.');
    const nowIso = new Date().toISOString();
    const dateLong = formatLongDateFr(new Date());
    const byName = currentHost ? `${currentHost.firstNames} ${currentHost.lastName}` : 'Responsable';
    const entry: SuspensionHistoryEntry = {
      action: 'suspended',
      reason: reason.trim(),
      dateLong,
      byName,
    };
    const nextTeam: AccompanimentTeam = stripUndefined({
      ...existing,
      status: 'suspended',
      suspensionCount: (existing.suspensionCount || 0) + 1,
      lastSuspendedAt: dateLong,
      lastSuspensionReason: reason.trim(),
      suspensionHistory: [...(existing.suspensionHistory || []), entry].slice(-50),
      updatedAt: nowIso,
    });
    try {
      await setDoc(doc(db, 'teams', teamId), nextTeam);
      const members = hosts.filter(
        (h) => h.teamId === teamId && h.subRole !== 'Responsable principal'
      );
      for (const m of members) {
        if (m.status === 'active') {
          const memberEntry: SuspensionHistoryEntry = {
            action: 'suspended',
            reason: `Suspension équipe (${existing.name}) : ${reason.trim()}`,
            dateLong,
            byName,
          };
          await setDoc(
            doc(db, 'hosts', m.id),
            stripUndefined({
              ...m,
              status: 'suspended',
              suspendedWithTeam: true,
              suspensionCount: (m.suspensionCount || 0) + 1,
              lastSuspendedAt: dateLong,
              lastSuspensionReason: memberEntry.reason,
              suspensionHistory: [...(m.suspensionHistory || []), memberEntry].slice(-50),
              updatedAt: nowIso,
            })
          );
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `teams/${teamId}`);
    }
  };

  const reinstateTeam = async (teamId: string, reason: string) => {
    if (!reason.trim()) throw new Error('Un motif est obligatoire pour rétablir une équipe.');
    const existing = teams.find((t) => t.id === teamId);
    if (!existing) throw new Error('Équipe introuvable.');
    const nowIso = new Date().toISOString();
    const dateLong = formatLongDateFr(new Date());
    const byName = currentHost ? `${currentHost.firstNames} ${currentHost.lastName}` : 'Responsable';
    const entry: SuspensionHistoryEntry = {
      action: 'reinstated',
      reason: reason.trim(),
      dateLong,
      byName,
    };
    const nextTeam: AccompanimentTeam = stripUndefined({
      ...existing,
      status: 'active',
      reinstatementCount: (existing.reinstatementCount || 0) + 1,
      lastReinstatedAt: dateLong,
      lastReinstatementReason: reason.trim(),
      suspensionHistory: [...(existing.suspensionHistory || []), entry].slice(-50),
      updatedAt: nowIso,
    });
    try {
      await setDoc(doc(db, 'teams', teamId), nextTeam);
      const members = hosts.filter(
        (h) => h.teamId === teamId && h.status === 'suspended' && h.suspendedWithTeam
      );
      for (const m of members) {
        const memberEntry: SuspensionHistoryEntry = {
          action: 'reinstated',
          reason: `Rétablissement équipe (${existing.name}) : ${reason.trim()}`,
          dateLong,
          byName,
        };
        await setDoc(
          doc(db, 'hosts', m.id),
          stripUndefined({
            ...m,
            status: 'active',
            suspendedWithTeam: false,
            reinstatementCount: (m.reinstatementCount || 0) + 1,
            lastReinstatedAt: dateLong,
            lastReinstatementReason: memberEntry.reason,
            suspensionHistory: [...(m.suspensionHistory || []), memberEntry].slice(-50),
            updatedAt: nowIso,
          })
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `teams/${teamId}`);
    }
  };

  const assignHostToTeam = async (hostId: string, teamId: string) => {
    const target = hosts.find((h) => h.id === hostId);
    if (!target) throw new Error('Hôte introuvable.');
    if (!teamId) {
      const leadingTeam = teams.find((t) => t.leaderId === hostId);
      if (leadingTeam) {
        throw new Error(
          `${target.firstNames} ${target.lastName} est Chef de l'équipe "${leadingTeam.name}". Changez d'abord le Chef d'équipe.`
        );
      }
      await updateHost(hostId, { teamId: '', teamName: '' });
      return;
    }
    const team = teams.find((t) => t.id === teamId);
    if (!team) throw new Error('Équipe introuvable.');
    await updateHost(hostId, { teamId: team.id, teamName: team.name });
  };

  const generateProvisionalPhone = () => {
    return generateNoPhoneCode(souls.map((s) => s.normalizedPhone));
  };

  const createCustomAlert: ChurchContextType['createCustomAlert'] = async (input) => {
    if (!currentHost) throw new Error('Non connecté.');
    if (!input.title.trim()) throw new Error("Le libellé de l'alerte est obligatoire.");

    const alertId = 'alert_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const nowIso = new Date().toISOString();
    const payload: CustomAlert = stripUndefined({
      id: alertId,
      soulId: input.soulId,
      soulName: input.soulName,
      hostId: currentHost.id,
      hostName: `${currentHost.firstNames} ${currentHost.lastName}`,
      teamId: input.teamId || currentHost.teamId || '',
      title: input.title.trim(),
      dueDateIso: input.dueDateIso,
      dueTime: input.dueTime,
      isDone: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    try {
      await setDoc(doc(db, 'alerts', alertId), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `alerts/${alertId}`);
    }
    return alertId;
  };

  const toggleCustomAlertDone = async (alertId: string) => {
    const target = alerts.find((a) => a.id === alertId);
    if (!target) return;
    try {
      await updateDoc(doc(db, 'alerts', alertId), {
        isDone: !target.isDone,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `alerts/${alertId}`);
    }
  };

  const deleteCustomAlert = async (alertId: string) => {
    try {
      await deleteDoc(doc(db, 'alerts', alertId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `alerts/${alertId}`);
    }
  };

  return (
    <ChurchContext.Provider
      value={{
        hosts,
        teams,
        souls,
        followUps,
        alerts,
        followUpReminders,
        currentHost,
        loading,
        syncError,
        clearSyncError,
        checkLoginStatus,
        setupFirstPassword,
        login,
        logout,
        changeOwnPassword,
        recoverPassword,
        createHost,
        updateHost,
        deleteHost,
        suspendHost,
        reinstateHost,
        transferPrincipalAuthority,
        createTeam,
        updateTeam,
        suspendTeam,
        reinstateTeam,
        assignHostToTeam,
        findSoulByPhone,
        generateProvisionalPhone,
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
        unlockAllLockedReportsForSoul,
        reviewRex,
        deleteMonthlyFollowUp,
        createFollowUpReminder,
        completeFollowUpReminder,
        deactivateFollowUpReminder,
        createCustomAlert,
        toggleCustomAlertDone,
        deleteCustomAlert,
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
