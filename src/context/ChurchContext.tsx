import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AccountRole,
  AccompanimentTeam,
  CustomAlert,
  DiscipleshipInfo,
  HostSubRole,
  HostUser,
  HumanSex,
  MonthlyFollowUp,
  NewSoul,
  SuspensionHistoryEntry,
  WelcomeContextType,
} from '../types';
import {
  formatDateFr,
  formatLongDateFr,
  formatShortDateFr,
  parseDateTimestamp,
} from '../utils/date';
import {
  formatPhone10Digits,
  generateNoPhoneCode,
  hashPassword,
  isGeneratedNoPhone,
  normalizePhone,
} from '../utils/crypto';
import { WELCOME_CONTEXT_OPTIONS } from '../data/churchConstants';

const SESSION_HOST_ID_KEY = 'ad_niangon_maroc_session_host_id';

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

function normalizeLegacySoul(raw: any, id: string): NewSoul {
  const nowShort = formatShortDateFr(new Date());
  const defaultDiscipolat: DiscipleshipInfo = {
    status: 'En attente',
    quality: 'Nouveau',
    basicCourse: 'Non',
    catechism: 'Non',
    isBaptized: false,
  };

  const rawGender = raw.gender;
  const allowedGenders = ['Masculin', 'Féminin', 'HOMME', 'FEMME', 'JEUNE', 'ENFANT'];
  const safeGender = allowedGenders.includes(rawGender) ? rawGender : undefined;

  const safeWelcomeContext: WelcomeContextType = WELCOME_CONTEXT_OPTIONS.includes(
    raw.welcomeContextType
  )
    ? raw.welcomeContextType
    : 'Culte';

  const rawPhone = String(raw.phoneNumber || '').trim();
  const safePhone = rawPhone || '00 00 00 00 00';
  const safeNormPhone = normalizePhone(raw.normalizedPhone || safePhone) || '0000000000';

  const rawDiscipolat = raw.discipolat || raw.discipulat;

  return {
    id,
    accueilMode: raw.accueilMode === 'express' || raw.accueilMode === 'long' ? raw.accueilMode : 'long',
    welcomeContextType: safeWelcomeContext,
    welcomeMeetingDay: raw.welcomeMeetingDay || '',
    receptionDate: String(raw.receptionDate || nowShort).slice(0, 40),
    gender: safeGender,
    birthDateShort: raw.birthDateShort || '',
    ageBracket: raw.ageBracket || '',
    lastName: String(raw.lastName || 'INCONNU').slice(0, 100),
    firstNames: String(raw.firstNames || 'Âme').slice(0, 150),
    phoneReachable: raw.phoneReachable !== undefined ? Boolean(raw.phoneReachable) : !isGeneratedNoPhone(safePhone),
    phoneOwnerType: raw.phoneOwnerType,
    thirdPartyRelation: raw.thirdPartyRelation,
    phoneNumber: safePhone.slice(0, 30),
    normalizedPhone: safeNormPhone.slice(0, 30),
    secondaryPhoneOwnerType: raw.secondaryPhoneOwnerType,
    secondaryThirdPartyRelation: raw.secondaryThirdPartyRelation,
    secondaryPhoneNumber: raw.secondaryPhoneNumber || '',
    commune: String(raw.commune || 'Yopougon').slice(0, 100),
    quartier: String(raw.quartier || raw.neighborhood || 'Maroc').slice(0, 100),
    secteur: raw.secteur ? String(raw.secteur).slice(0, 100) : undefined,
    addressLandmark: String(raw.addressLandmark || '').slice(0, 300),
    gps: String(raw.gps || '').slice(0, 120),
    stayDuration: raw.stayDuration || 'Permanent',
    canReceiveVisit: raw.canReceiveVisit !== undefined ? Boolean(raw.canReceiveVisit) : true,
    availability: raw.availability,
    visitDay: String(raw.visitDay || '').slice(0, 150),
    visitTime: String(raw.visitTime || '').slice(0, 150),
    visitRefusalReason: String(raw.visitRefusalReason || '').slice(0, 300),
    arrivalContext: raw.arrivalContext || 'Librement',
    arrivalSubContext: raw.arrivalSubContext || '',
    arrivalReferrerName: raw.arrivalReferrerName || raw.knownPersonName || '',
    isChristian: raw.isChristian !== undefined ? Boolean(raw.isChristian) : false,
    isAssemblyMember: raw.isAssemblyMember,
    isBaptized: raw.isBaptized,
    isActiveInDepartment: raw.isActiveInDepartment,
    consentToContact: raw.consentToContact !== undefined ? Boolean(raw.consentToContact) : true,
    consentToContactDateLong: String(
      raw.consentToContactDateLong || formatLongDateFr(raw.createdAt || new Date())
    ).slice(0, 60),
    consentToRecord: raw.consentToRecord !== undefined ? Boolean(raw.consentToRecord) : true,
    recordedById: raw.recordedById || '',
    recordedByName: String(raw.recordedByName || "Hôte d'accueil").slice(0, 150),
    recordedByPhone: String(raw.recordedByPhone || '').slice(0, 30),
    observation: String(raw.observation || '').slice(0, 1500),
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
  resetHostPasswordByAdmin: (hostId: string, newDefaultPassword: string) => Promise<void>;

  // Host & Team mutations
  createHost: (input: {
    username: string;
    password: string;
    lastName: string;
    firstNames: string;
    phone: string;
    gender: HumanSex;
    birthDateShort: string;
    commune: string;
    quartier: string;
    gps?: string;
    role: AccountRole;
    subRole: HostSubRole;
    teamId?: string;
  }) => Promise<string>;
  updateHost: (
    hostId: string,
    updates: Partial<Omit<HostUser, 'id' | 'createdAt'>> & { newPassword?: string }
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
  validateRex: (followUpId: string, decision: 'approved' | 'rejected') => Promise<void>;
  deleteMonthlyFollowUp: (id: string) => Promise<void>;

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

  const [hostsLoaded, setHostsLoaded] = useState(false);
  const [teamsLoaded, setTeamsLoaded] = useState(false);
  const [soulsLoaded, setSoulsLoaded] = useState(false);
  const [followUpsLoaded, setFollowUpsLoaded] = useState(false);
  const [alertsLoaded, setAlertsLoaded] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [loggedHostId, setLoggedHostId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(SESSION_HOST_ID_KEY);
    } catch {
      return null;
    }
  });

  // Sync hosts & bootstrap first Responsable principal (JOEL GAMI / 0709411980) if empty
  useEffect(() => {
    let bootstrapped = false;
    const unsub = onSnapshot(
      collection(db, 'hosts'),
      async (snapshot) => {
        const fetched: HostUser[] = snapshot.docs.map((d) => ({
          ...(d.data() as HostUser),
          id: d.id,
        }));

        if (fetched.length === 0 && !bootstrapped) {
          bootstrapped = true;
          const nowIso = new Date().toISOString();
          const initialPwHash = await hashPassword('0709411980');
          const initialPrincipal: HostUser = {
            id: 'host_responsable_principal_1',
            username: 'JOEL GAMI',
            passwordHash: initialPwHash,
            mustSetPassword: false,
            lastName: 'GAMI',
            firstNames: 'JOEL',
            phone: '07 09 41 19 80',
            commune: 'Yopougon',
            quartier: 'Maroc',
            location: 'Yopougon · Maroc',
            role: 'Responsable',
            subRole: 'Responsable principal',
            teamId: '',
            teamName: '',
            status: 'active',
            suspensionCount: 0,
            reinstatementCount: 0,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          try {
            await setDoc(doc(db, 'hosts', initialPrincipal.id), stripUndefined(initialPrincipal));
            setHosts([initialPrincipal]);
            setHostsLoaded(true);
            return;
          } catch (err) {
            setSyncError("Impossible d'initialiser le premier responsable dans Firebase.");
            console.error(err);
          }
        } else {
          const legacyPrincipal = fetched.find(
            (h) =>
              h.id === 'host_responsable_principal_1' &&
              h.username === '0709411980' &&
              h.mustSetPassword === true &&
              !h.passwordHash
          );
          if (legacyPrincipal && !bootstrapped) {
            bootstrapped = true;
            const initialPwHash = await hashPassword('0709411980');
            try {
              await updateDoc(doc(db, 'hosts', legacyPrincipal.id), {
                username: 'JOEL GAMI',
                passwordHash: initialPwHash,
                mustSetPassword: false,
                updatedAt: new Date().toISOString(),
              });
              return;
            } catch (err) {
              console.error('Migration initial principal error:', err);
            }
          }
        }

        fetched.sort((a, b) => a.lastName.localeCompare(b.lastName));
        setHosts(fetched);
        setHostsLoaded(true);
      },
      (error) => {
        setSyncError(`Erreur de synchronisation Firebase (Hôtes) : ${error.message}`);
        setHostsLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  // Sync teams
  useEffect(() => {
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
  }, []);

  // Sync newSouls
  useEffect(() => {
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
        setSyncError(`Erreur de synchronisation Firebase (Âmes) : ${error.message}`);
        setSoulsLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  // Sync monthly follow-ups
  useEffect(() => {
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
        setSyncError(`Erreur de synchronisation Firebase (Suivis mensuels) : ${error.message}`);
        setFollowUpsLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  // Sync custom alerts
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'alerts'),
      (snapshot) => {
        const fetched: CustomAlert[] = snapshot.docs.map((d) => ({
          ...(d.data() as CustomAlert),
          id: d.id,
        }));
        fetched.sort((a, b) => `${a.dueDateIso} ${a.dueTime}`.localeCompare(`${b.dueDateIso} ${b.dueTime}`));
        setAlerts(fetched);
        setAlertsLoaded(true);
      },
      (error) => {
        setSyncError(`Erreur de synchronisation Firebase (Alertes) : ${error.message}`);
        setAlertsLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  const currentHost = useMemo(() => {
    if (!loggedHostId) return null;
    const found = hosts.find((h) => h.id === loggedHostId);
    if (!found || found.status === 'suspended') {
      return null;
    }
    return found;
  }, [hosts, loggedHostId]);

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
    alertsLoaded
  );

  const clearSyncError = () => setSyncError(null);

  const normalizeUser = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

  // Auth helpers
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
    const path = `hosts/${matched.id}`;
    try {
      await updateDoc(doc(db, 'hosts', matched.id), {
        passwordHash: pwHash,
        mustSetPassword: false,
        updatedAt: nowIso,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }

    setLoggedHostId(matched.id);
    localStorage.setItem(SESSION_HOST_ID_KEY, matched.id);
    return { ...matched, passwordHash: pwHash, mustSetPassword: false };
  };

  const login = async (username: string, password: string): Promise<HostUser> => {
    const clean = normalizeUser(username);

    let liveHosts = hosts;
    try {
      const snap = await getDocs(collection(db, 'hosts'));
      if (!snap.empty) {
        liveHosts = snap.docs.map((d) => ({ ...(d.data() as HostUser), id: d.id }));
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
      throw new Error('Votre compte est actuellement suspendu. Veuillez contacter le Responsable.');
    }

    const pwHash = await hashPassword(password.trim());
    if (pwHash !== matched.passwordHash) {
      throw new Error("Nom d'utilisateur ou mot de passe incorrect.");
    }

    setLoggedHostId(matched.id);
    localStorage.setItem(SESSION_HOST_ID_KEY, matched.id);
    return matched;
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
    if (curHash !== currentHost.passwordHash) {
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
    const liveHosts = snap.docs.map((d) => ({ ...(d.data() as HostUser), id: d.id }));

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

  const resetHostPasswordByAdmin = async (hostId: string, newDefaultPassword: string) => {
    if (!currentHost || (currentHost.role !== 'Responsable' && currentHost.role !== "Chef d'équipe")) {
      throw new Error('Droits insuffisants pour réinitialiser un mot de passe.');
    }
    const target = hosts.find((h) => h.id === hostId);
    if (!target) throw new Error('Hôte introuvable.');
    if (
      currentHost.role === "Chef d'équipe" &&
      (target.teamId !== currentHost.teamId || target.role !== 'Accompagnateur')
    ) {
      throw new Error("Un Chef d'équipe ne peut réinitialiser que les mots de passe des Accompagnateurs de son équipe.");
    }
    if (newDefaultPassword.trim().length < 4) {
      throw new Error('Le mot de passe par défaut doit contenir au moins 4 caractères.');
    }
    const nextHash = await hashPassword(newDefaultPassword.trim());
    try {
      await updateDoc(doc(db, 'hosts', hostId), {
        passwordHash: nextHash,
        mustSetPassword: false,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `hosts/${hostId}`);
    }
  };

  // Host & Team mutations
  const createHost: ChurchContextType['createHost'] = async (input) => {
    const cleanUsername = input.username.trim();
    if (!cleanUsername) throw new Error("Le nom d'utilisateur est obligatoire.");
    if (hosts.some((h) => normalizeUser(h.username) === normalizeUser(cleanUsername))) {
      throw new Error(`Le nom d'utilisateur "${cleanUsername}" est déjà utilisé.`);
    }
    if (input.password.trim().length < 4) {
      throw new Error('Le mot de passe doit comporter au moins 4 caractères.');
    }

    // Role creation authorization
    if (input.role === 'Invité' && currentHost?.role !== 'Responsable') {
      throw new Error("Seul un Responsable ou Responsable adjoint peut créer un profil « Invité ».");
    }

    // Singleton guard for Responsable principal & Responsable adjoint
    if (input.subRole === 'Responsable principal') {
      const existingPrincipal = hosts.find(
        (h) => h.subRole === 'Responsable principal' && h.status === 'active'
      );
      if (existingPrincipal) {
        throw new Error(
          `Il existe déjà un Responsable principal (${existingPrincipal.firstNames} ${existingPrincipal.lastName}). Utilisez la passation pour le remplacer.`
        );
      }
    }
    if (input.subRole === 'Responsable adjoint') {
      const existingAdjoint = hosts.find(
        (h) => h.subRole === 'Responsable adjoint' && h.status === 'active'
      );
      if (existingAdjoint) {
        throw new Error(
          `Il ne peut y avoir qu'un seul Responsable adjoint actif (${existingAdjoint.firstNames} ${existingAdjoint.lastName}).`
        );
      }
    }

    // Only one Chef d'équipe per team
    if (input.role === "Chef d'équipe" && input.teamId) {
      const existingLeader = hosts.find(
        (h) => h.role === "Chef d'équipe" && h.teamId === input.teamId && h.status === 'active'
      );
      if (existingLeader) {
        throw new Error(
          `Cette équipe possède déjà un Chef d'équipe (${existingLeader.firstNames} ${existingLeader.lastName}).`
        );
      }
    }

    const formattedPhone = formatPhone10Digits(input.phone);
    if (normalizePhone(formattedPhone).length !== 10) {
      throw new Error('Le numéro de téléphone doit contenir exactement 10 chiffres (format xx xx xx xx xx).');
    }

    const selectedTeam = input.teamId ? teams.find((t) => t.id === input.teamId) : undefined;
    const hostId = 'host_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const nowIso = new Date().toISOString();
    const pwHash = await hashPassword(input.password.trim());

    const payload: HostUser = stripUndefined({
      id: hostId,
      username: cleanUsername,
      passwordHash: pwHash,
      mustSetPassword: false,
      lastName: input.lastName.trim().toUpperCase(),
      firstNames: input.firstNames.trim(),
      phone: formattedPhone,
      gender: input.gender,
      birthDateShort: input.birthDateShort,
      commune: input.commune.trim(),
      quartier: input.quartier.trim(),
      gps: input.gps?.trim() || '',
      location: `${input.commune.trim()} · ${input.quartier.trim()}`,
      role: input.role,
      subRole: input.subRole,
      teamId: selectedTeam?.id || '',
      teamName: selectedTeam?.name || '',
      status: 'active',
      suspensionCount: 0,
      reinstatementCount: 0,
      suspensionHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    try {
      await setDoc(doc(db, 'hosts', hostId), payload);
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
        (h) => h.id !== hostId && normalizeUser(h.username) === normalizeUser(updates.username!)
      );
      if (duplicate) {
        throw new Error(`Le nom d'utilisateur "${updates.username}" est déjà pris.`);
      }
    }

    const nextRole = updates.role || target.role;
    const nextSubRole = updates.subRole || target.subRole;
    const nextTeamId = updates.teamId !== undefined ? updates.teamId : target.teamId;

    // Invité transition guards
    if (target.role === 'Invité' && nextRole !== 'Invité') {
      if (currentHost?.role !== 'Responsable') {
        throw new Error("Seul un Responsable peut modifier le statut d'un Invité.");
      }
      if (nextRole !== 'Accompagnateur') {
        throw new Error("Un Invité ne peut pas être promu directement Chef d'équipe ou Responsable.");
      }
    }

    // Singleton guard on Responsable adjoint
    if (nextSubRole === 'Responsable adjoint' && target.subRole !== 'Responsable adjoint') {
      const existingAdjoint = hosts.find(
        (h) => h.id !== hostId && h.subRole === 'Responsable adjoint' && h.status === 'active'
      );
      if (existingAdjoint) {
        throw new Error(
          `Il existe déjà un Responsable adjoint actif (${existingAdjoint.firstNames} ${existingAdjoint.lastName}).`
        );
      }
    }

    if (nextRole === "Chef d'équipe" && nextTeamId) {
      const teamAlreadyHasOtherLeader = teams.find(
        (t) => t.id === nextTeamId && t.leaderId && t.leaderId !== hostId
      );
      if (teamAlreadyHasOtherLeader) {
        throw new Error(
          `L'équipe "${teamAlreadyHasOtherLeader.name}" est déjà dirigée par ${teamAlreadyHasOtherLeader.leaderName}.`
        );
      }
    }

    let finalPhone = target.phone;
    if (updates.phone !== undefined) {
      const formatted = formatPhone10Digits(updates.phone);
      if (normalizePhone(formatted).length !== 10) {
        throw new Error('Le numéro de téléphone doit contenir 10 chiffres (xx xx xx xx xx).');
      }
      finalPhone = formatted;
    }

    const nowIso = new Date().toISOString();
    const nextTeam = nextTeamId ? teams.find((t) => t.id === nextTeamId) : undefined;
    const nextCommune = updates.commune !== undefined ? updates.commune : target.commune;
    const nextQuartier = updates.quartier !== undefined ? updates.quartier : target.quartier;
    const nextLocation =
      nextCommune && nextQuartier
        ? `${nextCommune} · ${nextQuartier}`
        : updates.location !== undefined
        ? updates.location
        : target.location || '';

    const merged: Record<string, any> = {
      ...target,
      ...updates,
      phone: finalPhone,
      location: nextLocation,
      teamId: nextTeamId || '',
      teamName: nextTeam ? nextTeam.name : updates.teamName !== undefined ? updates.teamName : target.teamName || '',
      updatedAt: nowIso,
    };
    delete merged.newPassword;

    if (updates.newPassword && updates.newPassword.trim().length > 0) {
      if (updates.newPassword.trim().length < 4) {
        throw new Error('Le nouveau mot de passe doit contenir au moins 4 caractères.');
      }
      merged.passwordHash = await hashPassword(updates.newPassword.trim());
      merged.mustSetPassword = false;
    }

    try {
      await setDoc(doc(db, 'hosts', hostId), stripUndefined(merged));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `hosts/${hostId}`);
    }
  };

  const deleteHost = async (hostId: string) => {
    if (!currentHost || (currentHost.role !== 'Responsable' && currentHost.role !== "Chef d'équipe")) {
      throw new Error("Droits insuffisants pour supprimer un hôte d'accueil.");
    }
    const target = hosts.find((h) => h.id === hostId);
    if (!target) throw new Error('Hôte introuvable.');
    if (target.id === currentHost.id) {
      throw new Error('Vous ne pouvez pas supprimer votre propre compte.');
    }
    if (target.subRole === 'Responsable principal') {
      throw new Error("Impossible de supprimer le Responsable principal. Effectuez d'abord une passation.");
    }
    if (
      currentHost.role === "Chef d'équipe" &&
      (target.teamId !== currentHost.teamId || target.role !== 'Accompagnateur')
    ) {
      throw new Error("Un Chef d'équipe ne peut supprimer que les Accompagnateurs de son propre équipe.");
    }
    const leadingTeam = teams.find((t) => t.leaderId === hostId);
    if (leadingTeam) {
      throw new Error(
        `Impossible de supprimer ${target.firstNames} ${target.lastName} car il/elle dirige l'équipe « ${leadingTeam.name} ». Désignez d'abord un autre Chef d'équipe.`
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
      throw new Error("Impossible de suspendre le Responsable principal.");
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
    const currentPrincipal = hosts.find((h) => h.subRole === 'Responsable principal');
    const target = hosts.find((h) => h.id === targetHostId);
    if (!target) throw new Error('Hôte cible introuvable.');
    if (target.status === 'suspended') {
      throw new Error("Impossible de léguer l'autorité à un compte suspendu.");
    }
    if (target.role === 'Invité') {
      throw new Error("Impossible de léguer l'autorité à un profil Invité.");
    }
    const nowIso = new Date().toISOString();

    if (currentPrincipal && currentPrincipal.id !== targetHostId) {
      await setDoc(
        doc(db, 'hosts', currentPrincipal.id),
        stripUndefined({
          ...currentPrincipal,
          role: 'Responsable',
          subRole: 'Responsable adjoint',
          updatedAt: nowIso,
        })
      );
    }

    await setDoc(
      doc(db, 'hosts', target.id),
      stripUndefined({
        ...target,
        role: 'Responsable',
        subRole: 'Responsable principal',
        updatedAt: nowIso,
      })
    );
  };

  const createTeam = async (name: string, leaderId: string): Promise<string> => {
    const cleanName = name.trim();
    if (!cleanName) throw new Error("Le nom de l'équipe est obligatoire.");
    const leader = hosts.find((h) => h.id === leaderId);
    if (!leader || leader.role !== "Chef d'équipe") {
      throw new Error("Vous devez sélectionner un hôte ayant le profil « Chef d'équipe ».");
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
      suspensionCount: 0,
      reinstatementCount: 0,
      suspensionHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    try {
      await setDoc(doc(db, 'teams', teamId), teamPayload);
      await updateDoc(doc(db, 'hosts', leader.id), {
        teamId,
        teamName: cleanName,
        updatedAt: nowIso,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `teams/${teamId}`);
    }
    return teamId;
  };

  const updateTeam: ChurchContextType['updateTeam'] = async (teamId, updates) => {
    const existing = teams.find((t) => t.id === teamId);
    if (!existing) throw new Error('Équipe introuvable.');

    const nextLeaderId = updates.leaderId ?? existing.leaderId;
    const nextLeader = hosts.find((h) => h.id === nextLeaderId);
    if (!nextLeader || nextLeader.role !== "Chef d'équipe") {
      throw new Error("Le responsable d'équipe doit avoir le profil « Chef d'équipe ».");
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
          await updateDoc(doc(db, 'hosts', oldLeader.id), {
            teamId: '',
            teamName: '',
            updatedAt: nowIso,
          });
        }
      }

      await updateDoc(doc(db, 'hosts', nextLeader.id), {
        teamId,
        teamName: nextTeam.name,
        updatedAt: nowIso,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `teams/${teamId}`);
    }
  };

  const suspendTeam = async (teamId: string, reason: string) => {
    if (!reason.trim()) throw new Error("Un motif est obligatoire pour suspendre une équipe.");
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

      // Cascade: suspend all active members of the team
      const members = hosts.filter((h) => h.teamId === teamId && h.subRole !== 'Responsable principal');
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
    if (!reason.trim()) throw new Error("Un motif est obligatoire pour rétablir une équipe.");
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

      // Cascade reinstatement for members suspended with the team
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

  // Soul methods
  const findSoulByPhone = (phone: string, excludeSoulId?: string) => {
    const norm = normalizePhone(phone);
    if (!norm || norm.length < 6) return undefined;
    return souls.find((s) => s.id !== excludeSoulId && s.normalizedPhone === norm);
  };

  const generateProvisionalPhone = () => {
    return generateNoPhoneCode(souls.map((s) => s.normalizedPhone));
  };

  const addNewSoul: ChurchContextType['addNewSoul'] = async (data) => {
    if (!currentHost?.teamId) {
      throw new Error(
        "Action impossible : tout hôte doit être assigné à une Équipe d'accompagnement pour effectuer une Réception."
      );
    }

    const normPhone = normalizePhone(data.phoneNumber);
    if (!normPhone) throw new Error('Le numéro de téléphone est obligatoire.');

    // Block strict duplicate only when Personnel number (allow third-party shared parent/tutor numbers)
    if (data.phoneOwnerType !== 'Tiers' && data.phoneReachable !== false) {
      const existingDuplicate = findSoulByPhone(data.phoneNumber);
      if (existingDuplicate) {
        throw new Error(
          `Une fiche existe déjà pour le numéro personnel ${data.phoneNumber} (${existingDuplicate.firstNames} ${existingDuplicate.lastName}).`
        );
      }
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
        qualityHistory: [],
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

    if (updates.phoneNumber && updates.phoneOwnerType !== 'Tiers' && updates.phoneReachable !== false) {
      const dup = findSoulByPhone(updates.phoneNumber, id);
      if (dup && dup.phoneOwnerType !== 'Tiers') {
        throw new Error(`Ce numéro personnel appartient déjà à ${dup.firstNames} ${dup.lastName}.`);
      }
    }

    const nowIso = new Date().toISOString();
    const merged: NewSoul = stripUndefined({
      ...existing,
      ...updates,
      normalizedPhone: updates.phoneNumber
        ? normalizePhone(updates.phoneNumber) || existing.normalizedPhone
        : existing.normalizedPhone,
      updatedAt: nowIso,
    });

    try {
      await setDoc(doc(db, 'newSouls', id), merged);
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
    await updateSoul(soulId, {
      assignedTeamId: team?.id || '',
      assignedTeamName: team?.name || '',
      assignedAccompagnateurId: '',
      assignedAccompagnateurName: '',
    });
  };

  const assignSoulToAccompagnateur = async (soulId: string, hostId: string) => {
    if (!currentHost) throw new Error('Non connecté.');
    const targetHost = hosts.find((h) => h.id === hostId);
    if (!targetHost) throw new Error('Accompagnateur introuvable.');
    if (targetHost.role === 'Invité') {
      throw new Error("Un profil « Invité » ne peut pas être assigné à l'accompagnement d'une âme.");
    }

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
    await updateSoul(soulId, {
      assignedTeamId: team?.id || currentHost.teamId || '',
      assignedTeamName: team?.name || currentHost.teamName || '',
      assignedAccompagnateurId: targetHost.id,
      assignedAccompagnateurName: `${targetHost.firstNames} ${targetHost.lastName}`,
    });
  };

  const openSoulFollowUp = async (soulId: string) => {
    if (!currentHost || currentHost.role !== 'Responsable') {
      throw new Error("L'ouverture du suivi est réservée uniquement au profil Responsable.");
    }
    await updateSoul(soulId, {
      followUpState: 'ouvert',
      openedByName: `${currentHost.firstNames} ${currentHost.lastName}`,
      openedAtDateLong: formatLongDateFr(new Date()),
    });
  };

  const closeSoulFollowUp = async (soulId: string, reason: string, reasonOther?: string) => {
    if (!currentHost || currentHost.role !== 'Responsable') {
      throw new Error("La fermeture du suivi est réservée uniquement au profil Responsable.");
    }
    const soul = souls.find((s) => s.id === soulId);
    if (!soul) throw new Error('Âme introuvable.');
    if (soul.accueilMode !== 'long') {
      throw new Error(
        "Impossible de fermer ce dossier : l'Accueil long de l'enregistrement doit d'abord être complété."
      );
    }
    if (!reason.trim()) {
      throw new Error('Veuillez sélectionner un motif de fermeture.');
    }
    if (reason === 'Autre' && (!reasonOther || !reasonOther.trim())) {
      throw new Error('Veuillez préciser le motif de fermeture dans le champ prévu.');
    }

    await updateSoul(soulId, {
      followUpState: 'ferme',
      closureReason: reason,
      closureReasonOther: reason === 'Autre' ? reasonOther?.trim() : '',
      closedByName: `${currentHost.firstNames} ${currentHost.lastName}`,
      closedAtDateLong: formatLongDateFr(new Date()),
    });
  };

  const updateSoulDiscipleship = async (soulId: string, nextInfo: DiscipleshipInfo) => {
    const soul = souls.find((s) => s.id === soulId);
    if (!soul) throw new Error('Âme introuvable.');
    const prev = soul.discipolat;
    const prevQuality = prev?.quality || 'Nouveau';

    // Clean baptism renewal when baptism is valid
    const sanitizedInfo: DiscipleshipInfo = { ...nextInfo };
    if (sanitizedInfo.isBaptized && sanitizedInfo.baptismValidity === 'Valide') {
      sanitizedInfo.hasRenewal = undefined;
      sanitizedInfo.renewalDateShort = undefined;
    }

    // Validate transition conditions when Quality changes
    if (sanitizedInfo.quality !== prevQuality) {
      if (!sanitizedInfo.qualityReason?.trim()) {
        throw new Error('Tout changement de Qualité doit être motivé par un commentaire.');
      }
      if (!sanitizedInfo.qualityDateShort?.trim()) {
        throw new Error('Veuillez indiquer une Date courte pour ce changement de Qualité.');
      }

      if (sanitizedInfo.quality === 'Catéchumène') {
        if (sanitizedInfo.basicCourse !== 'Validé' || sanitizedInfo.catechism !== 'En cours') {
          throw new Error(
            'Passage à « Catéchumène » impossible : Cours de base doit être « Validé » et Catéchisme « En cours ».'
          );
        }
      }

      if (sanitizedInfo.quality === 'Néophyte') {
        const baptismOk =
          sanitizedInfo.isBaptized &&
          (sanitizedInfo.baptismValidity === 'Valide' ||
            (sanitizedInfo.baptismValidity === 'Invalide' && Boolean(sanitizedInfo.hasRenewal)));
        if (
          sanitizedInfo.basicCourse !== 'Validé' ||
          sanitizedInfo.catechism !== 'Validé' ||
          !baptismOk
        ) {
          throw new Error(
            'Passage à « Néophyte » impossible : Cours de base = Validé, Catéchisme = Validé, et Baptême Valide (ou Renouvellement = Oui).'
          );
        }
      }

      if (sanitizedInfo.quality === 'Intégré') {
        if (prevQuality !== 'Néophyte' || !sanitizedInfo.department) {
          throw new Error(
            'Passage à « Intégré » impossible : l’âme doit être « Néophyte » et avoir un Département attribué.'
          );
        }
      }

      const historyEntry = {
        fromQuality: prevQuality,
        toQuality: sanitizedInfo.quality,
        dateShort: sanitizedInfo.qualityDateShort,
        reason: sanitizedInfo.qualityReason.trim(),
        byName: currentHost ? `${currentHost.firstNames} ${currentHost.lastName}` : 'Accompagnateur',
        createdAt: new Date().toISOString(),
      };

      sanitizedInfo.qualityHistory = [...(prev?.qualityHistory || []), historyEntry].slice(-30);
    } else {
      sanitizedInfo.qualityHistory = prev?.qualityHistory || [];
    }

    await updateSoul(soulId, { discipolat: sanitizedInfo });
  };

  // Monthly follow-ups
  const upsertMonthlyFollowUp: ChurchContextType['upsertMonthlyFollowUp'] = async (data) => {
    const id = data.id || `fu_${data.soulId}_${data.year}_${data.month}`;
    const existing = followUps.find((f) => f.id === id);
    const nowIso = new Date().toISOString();

    const rexTrim = data.rex?.trim() || '';
    const rexChanged = rexTrim !== (existing?.rex || '').trim();
    const hasRex = Boolean(rexTrim);
    const reportTrim = data.report?.trim() || '';
    const reportChanged = reportTrim !== (existing?.report || '').trim();
    const hasReport = Boolean(reportTrim);

    const isSupervisor =
      currentHost?.role === 'Responsable' || currentHost?.role === "Chef d'équipe";

    let rexStatus = existing?.rexStatus;
    let rexValidatedById = existing?.rexValidatedById;
    let rexValidatedByName = existing?.rexValidatedByName;
    let rexValidatedAtShort = existing?.rexValidatedAtShort;

    if (!hasRex) {
      rexStatus = undefined;
      rexValidatedById = undefined;
      rexValidatedByName = undefined;
      rexValidatedAtShort = undefined;
    } else if (rexChanged || !existing?.rexStatus) {
      if (isSupervisor && currentHost) {
        rexStatus = 'approved';
        rexValidatedById = currentHost.id;
        rexValidatedByName = `${currentHost.firstNames} ${currentHost.lastName}`;
        rexValidatedAtShort = formatShortDateFr(new Date());
      } else {
        rexStatus = 'pending';
        rexValidatedById = undefined;
        rexValidatedByName = undefined;
        rexValidatedAtShort = undefined;
      }
    }

    const payload: MonthlyFollowUp = stripUndefined({
      ...data,
      id,
      rex: rexTrim,
      rexDateShort: hasRex
        ? rexChanged || !existing?.rexDateShort
          ? formatShortDateFr(new Date())
          : existing.rexDateShort
        : '',
      rexStatus,
      rexValidatedById,
      rexValidatedByName,
      rexValidatedAtShort,
      report: reportTrim,
      reportUpdatedAt: hasReport
        ? reportChanged || !existing?.reportUpdatedAt
          ? nowIso
          : existing.reportUpdatedAt
        : '',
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

  const validateRex = async (followUpId: string, decision: 'approved' | 'rejected') => {
    if (!currentHost) throw new Error('Non connecté.');
    const fu = followUps.find((f) => f.id === followUpId);
    if (!fu) throw new Error('Entrée introuvable.');

    const isResp = currentHost.role === 'Responsable';
    const isTeamChef = currentHost.role === "Chef d'équipe" && fu.teamId === currentHost.teamId;

    if (!isResp && !isTeamChef) {
      throw new Error(
        "Seul le Chef d'équipe concerné (en priorité) ou un Responsable peut valider un REX."
      );
    }

    try {
      await updateDoc(doc(db, 'followUps', followUpId), {
        rexStatus: decision,
        rexValidatedById: currentHost.id,
        rexValidatedByName: `${currentHost.firstNames} ${currentHost.lastName}`,
        rexValidatedAtShort: formatShortDateFr(new Date()),
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `followUps/${followUpId}`);
    }
  };

  const deleteMonthlyFollowUp = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'followUps', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `followUps/${id}`);
    }
  };

  // Custom Alerts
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

  const exportSoulsToCsv = (list: NewSoul[] = souls) => {
    if (list.length === 0) return;

    const headers = [
      'Mode Enregistrement',
      'Contexte Accueil',
      'Date Réception',
      'Sexe',
      'Date Naissance',
      'Tranche Âge',
      'Nom',
      'Prénoms',
      'Joignable',
      'Type Tél',
      'Téléphone',
      'Téléphone 2',
      'Commune',
      'Quartier / Secteur',
      'Repère',
      'GPS',
      'Durée',
      'Contexte Arrivée',
      'Chrétien',
      'Membre',
      'Baptisé',
      'Actif Département',
      'Disponibilité',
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
      'Observation / Requête de prière',
    ];

    const esc = (v: unknown) => {
      if (v === undefined || v === null || v === '') return '""';
      return `"${String(v).replace(/"/g, '""')}"`;
    };

    const rows = list.map((s) => [
      esc(s.accueilMode === 'long' ? 'Accueil long' : 'Accueil express'),
      esc(s.welcomeContextType + (s.welcomeMeetingDay ? ` (${s.welcomeMeetingDay})` : '')),
      esc(s.receptionDate),
      esc(s.gender || '-'),
      esc(s.birthDateShort || '-'),
      esc(s.ageBracket || '-'),
      esc(s.lastName),
      esc(s.firstNames),
      esc(s.phoneReachable === false ? 'Non' : 'Oui'),
      esc(
        s.phoneOwnerType
          ? `${s.phoneOwnerType}${s.thirdPartyRelation ? ` (${s.thirdPartyRelation})` : ''}`
          : '-'
      ),
      esc(s.phoneNumber),
      esc(s.secondaryPhoneNumber || '-'),
      esc(s.commune),
      esc(s.quartier),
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
      esc(s.canReceiveVisit === undefined ? '-' : s.canReceiveVisit ? `Oui (${s.visitDay || '-'})` : 'Non'),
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
        alerts,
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
        resetHostPasswordByAdmin,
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
        validateRex,
        deleteMonthlyFollowUp,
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
