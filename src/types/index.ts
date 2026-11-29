export type AccountRole = 'Responsable' | "Chef d'équipe" | 'Accompagnateur' | 'Invité';

export type HostSubRole =
  | 'Responsable principal'
  | 'Responsable adjoint'
  | "Chef d'équipe"
  | 'Accompagnateur'
  | 'Invité';

export type UserStatus = 'active' | 'suspended';

export type HumanSex = 'Masculin' | 'Féminin';

export interface SuspensionHistoryEntry {
  action: 'suspended' | 'reinstated';
  reason: string;
  dateLong: string;
  byName: string;
}

export interface HostUser {
  id: string;
  username: string;
  passwordHash: string;
  mustSetPassword: boolean;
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
  teamName?: string;
  status: UserStatus;
  suspendedWithTeam?: boolean;
  suspensionCount?: number;
  reinstatementCount?: number;
  lastSuspendedAt?: string;
  lastReinstatedAt?: string;
  lastSuspensionReason?: string;
  lastReinstatementReason?: string;
  suspensionHistory?: SuspensionHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface AccompanimentTeam {
  id: string;
  name: string;
  leaderId: string;
  leaderName: string;
  leaderPhone?: string;
  status: UserStatus;
  suspensionCount?: number;
  reinstatementCount?: number;
  lastSuspendedAt?: string;
  lastReinstatedAt?: string;
  lastSuspensionReason?: string;
  lastReinstatementReason?: string;
  suspensionHistory?: SuspensionHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export type AccueilMode = 'express' | 'long';

export type WelcomeContextType =
  | 'Culte'
  | 'Réunion du soir'
  | "Campagne d'évangélisation"
  | "Semaine d'accentuation";

export type LegacySoulGender = 'HOMME' | 'FEMME' | 'JEUNE' | 'ENFANT';
export type SoulGender = HumanSex | LegacySoulGender;

export type StayDuration = 'Permanent' | 'Provisoire';

export type ArrivalContextType = 'Membre' | 'Invitation' | 'Librement';

export type FollowUpState = 'en_attente_decision' | 'ouvert' | 'ferme';

export type DiscipleshipStatus = 'En attente' | '1er Contact';

export type DiscipleshipQuality =
  | 'Nouveau'
  | 'Habitué'
  | 'Régulier'
  | 'Catéchumène'
  | 'Néophyte'
  | 'Intégré';

export type CourseProgress = 'Non' | 'En cours' | 'Validé';

export type BaptismValidity = 'Invalide' | 'Valide';

export interface QualityHistoryEntry {
  fromQuality: DiscipleshipQuality | string;
  toQuality: DiscipleshipQuality;
  dateShort: string;
  reason: string;
  byName: string;
  createdAt: string;
}

export interface DiscipleshipInfo {
  status: DiscipleshipStatus;
  firstContactDateLong?: string;
  quality: DiscipleshipQuality;
  qualityDateShort?: string;
  qualityReason?: string;
  qualityHistory?: QualityHistoryEntry[];
  basicCourse: CourseProgress;
  catechism: CourseProgress;
  isBaptized: boolean;
  baptismValidity?: BaptismValidity;
  baptismDateShort?: string;
  hasRenewal?: boolean;
  renewalDateShort?: string;
  department?: string;
  departmentDateShort?: string;
}

export type PhoneOwnerType = 'Personnel' | 'Tiers';
export type ThirdPartyRelation = 'Famille' | 'Amis' | 'Connaissances';

export interface DayTimeSlot {
  day: string; // Lundi .. Dimanche
  startTime: string; // ex: 16h00
  endTime: string; // ex: 18h00
}

export interface AvailabilitySchedule {
  weekSlots: DayTimeSlot[];
  weekendSlots: DayTimeSlot[];
}

export interface NewSoul {
  id: string;
  accueilMode: AccueilMode;
  welcomeContextType: WelcomeContextType;
  welcomeMeetingDay?: string; // Mardi / Jeudi si Réunion du soir
  receptionDate: string; // Date courte ex: Mardi 12/11/2026
  gender?: SoulGender;
  birthDateShort?: string;
  ageBracket?: string;
  lastName: string;
  firstNames: string;
  phoneReachable?: boolean;
  phoneOwnerType?: PhoneOwnerType;
  thirdPartyRelation?: ThirdPartyRelation;
  phoneNumber: string;
  normalizedPhone: string;
  secondaryPhoneOwnerType?: PhoneOwnerType;
  secondaryThirdPartyRelation?: ThirdPartyRelation;
  secondaryPhoneNumber?: string;
  commune: string;
  quartier: string; // Quartier / Secteur
  secteur?: string; // Rétrocompatibilité anciennes fiches
  addressLandmark?: string; // Repère
  gps?: string;
  stayDuration?: StayDuration;
  // Disponibilité (remplace Visite à domicile tout en restant rétrocompatible)
  canReceiveVisit?: boolean;
  availability?: AvailabilitySchedule;
  visitDay?: string;
  visitTime?: string;
  visitRefusalReason?: string;
  // Contexte d'arrivée (Accueil long)
  arrivalContext?: ArrivalContextType;
  arrivalSubContext?: string; // Recommandation / Sans recommandation / Annonce / Membre
  arrivalReferrerName?: string;
  // Vie spirituelle + Observation / Requête de prière
  isChristian: boolean;
  isAssemblyMember?: boolean;
  isBaptized?: boolean;
  isActiveInDepartment?: boolean;
  observation?: string;
  // Consentements
  consentToContact: boolean;
  consentToContactDateLong: string;
  consentToRecord: boolean;
  // Enregistreur
  recordedById?: string;
  recordedByName: string;
  recordedByPhone?: string;
  // Assignation & Etat du suivi
  assignedTeamId?: string;
  assignedTeamName?: string;
  assignedAccompagnateurId?: string;
  assignedAccompagnateurName?: string;
  followUpState: FollowUpState;
  closureReason?: string;
  closureReasonOther?: string;
  closedByName?: string;
  closedAtDateLong?: string;
  openedByName?: string;
  openedAtDateLong?: string;
  // Discipolat
  discipolat?: DiscipleshipInfo;
  createdAt: string;
  updatedAt: string;
}

export type ContactFrequency = '0/M' | '1/M' | '2/M' | '3/M' | '1/S' | '2/S' | '3/S';

export type RexValidationStatus = 'pending' | 'approved' | 'rejected';

export interface MonthlyFollowUp {
  id: string;
  soulId: string;
  soulName: string;
  teamId?: string;
  teamName?: string;
  accompagnateurId: string;
  accompagnateurName: string;
  year: number;
  month: number; // 1 à 12
  contactFrequency: ContactFrequency;
  plefP: number; // 0 à 5
  plefL: number; // 0 à 5
  plefE: number; // 0 à 5
  plefF: number; // 0 à 5
  rex?: string;
  rexDateShort?: string;
  rexStatus?: RexValidationStatus;
  rexValidatedById?: string;
  rexValidatedByName?: string;
  rexValidatedAtShort?: string;
  report?: string;
  reportUpdatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomAlert {
  id: string;
  soulId: string;
  soulName: string;
  hostId: string;
  hostName: string;
  teamId?: string;
  title: string;
  dueDateIso: string; // YYYY-MM-DD
  dueTime: string; // HH:mm or HHhMM
  isDone: boolean;
  createdAt: string;
  updatedAt: string;
}
