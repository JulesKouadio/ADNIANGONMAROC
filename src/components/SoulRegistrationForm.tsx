import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Calendar,
  MapPin,
  Navigation,
  Phone,
  Send,
  User,
  Crosshair,
  CheckCircle2,
  ArrowRight,
  Clock,
  Plus,
  Trash2,
} from 'lucide-react';
import { useChurch } from '../context/ChurchContext';
import { useConfirm } from '../context/ConfirmContext';
import {
  AccueilMode,
  ArrivalContextType,
  AvailabilitySchedule,
  DayTimeSlot,
  HumanSex,
  NewSoul,
  PhoneOwnerType,
  StayDuration,
  ThirdPartyRelation,
  WelcomeContextType,
} from '../types';
import {
  OTHER_OPTION_LABEL,
  getCommunes,
  getQuartiers,
  toTitleCaseWords,
} from '../data/abidjanSectors';
import {
  THIRD_PARTY_RELATIONS,
  WEEKEND_DAYS,
  WEEK_DAYS,
  WELCOME_CONTEXT_OPTIONS,
  getAgeBracketLabel,
} from '../data/churchConstants';
import {
  computeAgeFromDate,
  formatDateFr,
  formatLongDateFr,
  formatShortDateFr,
  standardizeTimeFr,
  timeFrToInput,
  toIsoDateInput,
} from '../utils/date';
import {
  formatPhone10Digits,
  isGeneratedNoPhone,
  isValidPhone10Digits,
  normalizePhone,
} from '../utils/crypto';

interface SoulRegistrationFormProps {
  editingSoul?: NewSoul | null;
  onCancelEdit?: () => void;
  onSelectExistingSoulToEdit?: (soul: NewSoul) => void;
  onSuccessNavigate?: () => void;
}

const mapInitialGender = (g?: NewSoul['gender']): HumanSex => {
  if (g === 'Féminin' || g === 'FEMME') return 'Féminin';
  return 'Masculin';
};

export const SoulRegistrationForm: React.FC<SoulRegistrationFormProps> = ({
  editingSoul,
  onCancelEdit,
  onSelectExistingSoulToEdit,
  onSuccessNavigate,
}) => {
  const {
    currentHost,
    teams,
    findSoulByPhone,
    generateProvisionalPhone,
    addNewSoul,
    updateSoul,
  } = useChurch();
  const confirm = useConfirm();

  const isEditing = Boolean(editingSoul);
  const hostHasTeam = Boolean(
    currentHost?.teamId ||
      (currentHost?.teamName &&
        teams.some(
          (t) => t.name.trim().toLowerCase() === currentHost.teamName!.trim().toLowerCase()
        ))
  );
  const isBlockedNoTeam = !isEditing && !hostHasTeam;

  // Mode Express / Long
  const [accueilMode, setAccueilMode] = useState<AccueilMode>(
    editingSoul?.accueilMode || 'long'
  );

  // 1. Contexte d'accueil
  const [welcomeContextType, setWelcomeContextType] = useState<WelcomeContextType>(
    editingSoul?.welcomeContextType || 'Culte'
  );
  const [welcomeMeetingDay, setWelcomeMeetingDay] = useState<string>(
    editingSoul?.welcomeMeetingDay || 'Mardi'
  );
  const [receptionDateIso, setReceptionDateIso] = useState<string>(
    editingSoul ? toIsoDateInput(editingSoul.receptionDate) : new Date().toISOString().split('T')[0]
  );

  // 2. Identité & Téléphones
  const [phoneReachable, setPhoneReachable] = useState<boolean>(
    editingSoul?.phoneReachable !== undefined
      ? editingSoul.phoneReachable
      : editingSoul
      ? !isGeneratedNoPhone(editingSoul.phoneNumber)
      : true
  );
  const [phoneOwnerType, setPhoneOwnerType] = useState<PhoneOwnerType>(
    editingSoul?.phoneOwnerType || 'Personnel'
  );
  const [thirdPartyRelation, setThirdPartyRelation] = useState<ThirdPartyRelation>(
    editingSoul?.thirdPartyRelation || 'Famille'
  );
  const [phoneNumber, setPhoneNumber] = useState<string>(
    editingSoul?.phoneNumber ? formatPhone10Digits(editingSoul.phoneNumber) : ''
  );

  const [showSecondaryPhone, setShowSecondaryPhone] = useState<boolean>(
    Boolean(editingSoul?.secondaryPhoneNumber)
  );
  const [secondaryPhoneOwnerType, setSecondaryPhoneOwnerType] = useState<PhoneOwnerType>(
    editingSoul?.secondaryPhoneOwnerType || 'Personnel'
  );
  const [secondaryThirdPartyRelation, setSecondaryThirdPartyRelation] = useState<ThirdPartyRelation>(
    editingSoul?.secondaryThirdPartyRelation || 'Famille'
  );
  const [secondaryPhoneNumber, setSecondaryPhoneNumber] = useState<string>(
    editingSoul?.secondaryPhoneNumber
      ? formatPhone10Digits(editingSoul.secondaryPhoneNumber)
      : ''
  );

  const [lastName, setLastName] = useState<string>(editingSoul?.lastName || '');
  const [firstNames, setFirstNames] = useState<string>(editingSoul?.firstNames || '');
  const [gender, setGender] = useState<HumanSex>(mapInitialGender(editingSoul?.gender));
  const [birthDateIso, setBirthDateIso] = useState<string>(
    editingSoul?.birthDateShort ? toIsoDateInput(editingSoul.birthDateShort, false) : ''
  );

  const computedAge = computeAgeFromDate(birthDateIso);
  const computedAgeBracket = getAgeBracketLabel(computedAge);

  // 3. Localisation (Commune -> Quartier / Secteur + Autre > A préciser)
  const communes = getCommunes();
  const resolveCommuneSelection = (val?: string) => {
    if (!val) return { select: 'Yopougon', custom: '' };
    if (communes.includes(val) && val !== OTHER_OPTION_LABEL) {
      return { select: val, custom: '' };
    }
    return { select: OTHER_OPTION_LABEL, custom: val === OTHER_OPTION_LABEL ? '' : val };
  };
  const initCommune = resolveCommuneSelection(editingSoul?.commune);
  const [communeSelect, setCommuneSelect] = useState<string>(initCommune.select);
  const [customCommune, setCustomCommune] = useState<string>(initCommune.custom);

  const resolveQuartierSelection = (comm: string, qVal?: string) => {
    const list = getQuartiers(comm);
    if (!qVal) return { select: list[0] || OTHER_OPTION_LABEL, custom: '' };
    if (list.includes(qVal) && qVal !== OTHER_OPTION_LABEL) {
      return { select: qVal, custom: '' };
    }
    return { select: OTHER_OPTION_LABEL, custom: qVal === OTHER_OPTION_LABEL ? '' : qVal };
  };
  const initQuartier = resolveQuartierSelection(initCommune.select, editingSoul?.quartier);
  const [quartierSelect, setQuartierSelect] = useState<string>(initQuartier.select);
  const [customQuartier, setCustomQuartier] = useState<string>(initQuartier.custom);

  const [addressLandmark, setAddressLandmark] = useState<string>(
    editingSoul?.addressLandmark || ''
  );
  const [gps, setGps] = useState<string>(editingSoul?.gps || '');
  const [stayDuration, setStayDuration] = useState<StayDuration>(
    editingSoul?.stayDuration || 'Permanent'
  );
  const [locatingGps, setLocatingGps] = useState(false);

  // 4. Disponibilité (remplace Visite à domicile)
  const [canReceiveVisit, setCanReceiveVisit] = useState<boolean>(
    editingSoul?.canReceiveVisit !== undefined ? editingSoul.canReceiveVisit : true
  );
  const [weekSlots, setWeekSlots] = useState<DayTimeSlot[]>(
    editingSoul?.availability?.weekSlots || []
  );
  const [weekendSlots, setWeekendSlots] = useState<DayTimeSlot[]>(
    editingSoul?.availability?.weekendSlots || [
      { day: 'Samedi', startTime: '16h00', endTime: '18h00' },
    ]
  );
  const [visitRefusalReason, setVisitRefusalReason] = useState<string>(
    editingSoul?.visitRefusalReason || ''
  );
  const [nextContactDateIso, setNextContactDateIso] = useState<string>(
    editingSoul?.nextContactDate ? toIsoDateInput(editingSoul.nextContactDate, false) : ''
  );

  // 5. Contexte d'arrivée (Accueil long)
  const [arrivalContext, setArrivalContext] = useState<ArrivalContextType>(
    editingSoul?.arrivalContext || 'Librement'
  );
  const [arrivalSubContext, setArrivalSubContext] = useState<string>(
    editingSoul?.arrivalSubContext || ''
  );
  const [arrivalReferrerName, setArrivalReferrerName] = useState<string>(
    editingSoul?.arrivalReferrerName || ''
  );

  // 6. Vie spirituelle + Observation / Requête de prière
  const [isChristian, setIsChristian] = useState<boolean>(
    editingSoul?.isChristian !== undefined ? editingSoul.isChristian : false
  );
  const [isAssemblyMember, setIsAssemblyMember] = useState<boolean>(
    editingSoul?.isAssemblyMember !== undefined ? editingSoul.isAssemblyMember : false
  );
  const [isBaptized, setIsBaptized] = useState<boolean>(
    editingSoul?.isBaptized !== undefined ? editingSoul.isBaptized : false
  );
  const [isActiveInDepartment, setIsActiveInDepartment] = useState<boolean>(
    editingSoul?.isActiveInDepartment !== undefined ? editingSoul.isActiveInDepartment : false
  );
  const [observation, setObservation] = useState<string>(editingSoul?.observation || '');

  // 7. Consentements obligatoires
  const [consentToContact, setConsentToContact] = useState<boolean>(
    editingSoul?.consentToContact || false
  );
  const [consentToContactDateLong, setConsentToContactDateLong] = useState<string>(
    editingSoul?.consentToContactDateLong || ''
  );
  const [consentToRecord, setConsentToRecord] = useState<boolean>(
    editingSoul?.consentToRecord || false
  );

  // UI feedback
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [savedSoulModal, setSavedSoulModal] = useState<NewSoul | null>(null);

  useEffect(() => {
    if (editingSoul) {
      setAccueilMode(editingSoul.accueilMode || 'long');
      setWelcomeContextType(editingSoul.welcomeContextType || 'Culte');
      setWelcomeMeetingDay(editingSoul.welcomeMeetingDay || 'Mardi');
      setReceptionDateIso(toIsoDateInput(editingSoul.receptionDate));

      const reachable =
        editingSoul.phoneReachable !== undefined
          ? editingSoul.phoneReachable
          : !isGeneratedNoPhone(editingSoul.phoneNumber);
      setPhoneReachable(reachable);
      setPhoneOwnerType(editingSoul.phoneOwnerType || 'Personnel');
      setThirdPartyRelation(editingSoul.thirdPartyRelation || 'Famille');
      setPhoneNumber(formatPhone10Digits(editingSoul.phoneNumber));

      setShowSecondaryPhone(Boolean(editingSoul.secondaryPhoneNumber));
      setSecondaryPhoneOwnerType(editingSoul.secondaryPhoneOwnerType || 'Personnel');
      setSecondaryThirdPartyRelation(editingSoul.secondaryThirdPartyRelation || 'Famille');
      setSecondaryPhoneNumber(
        editingSoul.secondaryPhoneNumber
          ? formatPhone10Digits(editingSoul.secondaryPhoneNumber)
          : ''
      );

      setLastName(editingSoul.lastName || '');
      setFirstNames(editingSoul.firstNames || '');
      setGender(mapInitialGender(editingSoul.gender));
      setBirthDateIso(
        editingSoul.birthDateShort ? toIsoDateInput(editingSoul.birthDateShort, false) : ''
      );

      const cRes = resolveCommuneSelection(editingSoul.commune);
      setCommuneSelect(cRes.select);
      setCustomCommune(cRes.custom);
      const qRes = resolveQuartierSelection(cRes.select, editingSoul.quartier);
      setQuartierSelect(qRes.select);
      setCustomQuartier(qRes.custom);

      setAddressLandmark(editingSoul.addressLandmark || '');
      setGps(editingSoul.gps || '');
      setStayDuration(editingSoul.stayDuration || 'Permanent');
      setCanReceiveVisit(
        editingSoul.canReceiveVisit !== undefined ? editingSoul.canReceiveVisit : true
      );

      if (editingSoul.availability) {
        setWeekSlots(editingSoul.availability.weekSlots || []);
        setWeekendSlots(editingSoul.availability.weekendSlots || []);
      } else if (editingSoul.visitDay && WEEK_DAYS.includes(editingSoul.visitDay)) {
        setWeekSlots([
          {
            day: editingSoul.visitDay,
            startTime: editingSoul.visitTime || '16h00',
            endTime: '18h00',
          },
        ]);
        setWeekendSlots([]);
      } else if (editingSoul.visitDay && WEEKEND_DAYS.includes(editingSoul.visitDay)) {
        setWeekSlots([]);
        setWeekendSlots([
          {
            day: editingSoul.visitDay,
            startTime: editingSoul.visitTime || '16h00',
            endTime: '18h00',
          },
        ]);
      } else {
        setWeekSlots([]);
        setWeekendSlots([{ day: 'Samedi', startTime: '16h00', endTime: '18h00' }]);
      }

      setVisitRefusalReason(editingSoul.visitRefusalReason || '');
      setNextContactDateIso(
        editingSoul.nextContactDate ? toIsoDateInput(editingSoul.nextContactDate, false) : ''
      );
      setArrivalContext(editingSoul.arrivalContext || 'Librement');
      setArrivalSubContext(editingSoul.arrivalSubContext || '');
      setArrivalReferrerName(editingSoul.arrivalReferrerName || '');
      setIsChristian(Boolean(editingSoul.isChristian));
      setIsAssemblyMember(Boolean(editingSoul.isAssemblyMember));
      setIsBaptized(Boolean(editingSoul.isBaptized));
      setIsActiveInDepartment(Boolean(editingSoul.isActiveInDepartment));
      setObservation(editingSoul.observation || '');
      setConsentToContact(Boolean(editingSoul.consentToContact));
      setConsentToContactDateLong(editingSoul.consentToContactDateLong || '');
      setConsentToRecord(Boolean(editingSoul.consentToRecord));
      setFormError(null);
    }
  }, [editingSoul]);

  const matchedPhoneSoul =
    phoneReachable && normalizePhone(phoneNumber).length >= 10
      ? findSoulByPhone(phoneNumber, editingSoul?.id)
      : undefined;

  const isStrictDuplicate =
    Boolean(matchedPhoneSoul) && phoneOwnerType === 'Personnel' && matchedPhoneSoul?.phoneOwnerType !== 'Tiers';

  const quartiersOptions = getQuartiers(communeSelect);

  const handleCommuneSelectChange = (val: string) => {
    setCommuneSelect(val);
    if (val !== OTHER_OPTION_LABEL) {
      setCustomCommune('');
    }
    const nextQ = getQuartiers(val);
    setQuartierSelect(nextQ[0] || OTHER_OPTION_LABEL);
    setCustomQuartier('');
  };

  const toggleWeekDay = (day: string) => {
    setWeekSlots((prev) => {
      if (prev.some((s) => s.day === day)) {
        return prev.filter((s) => s.day !== day);
      }
      return [...prev, { day, startTime: '16h00', endTime: '18h00' }];
    });
  };

  const toggleWeekendDay = (day: string) => {
    setWeekendSlots((prev) => {
      if (prev.some((s) => s.day === day)) {
        return prev.filter((s) => s.day !== day);
      }
      return [...prev, { day, startTime: '15h00', endTime: '17h00' }];
    });
  };

  const updateSlotTime = (
    period: 'week' | 'weekend',
    day: string,
    field: 'startTime' | 'endTime',
    inputVal: string
  ) => {
    const formatted = standardizeTimeFr(inputVal);
    const updater = (list: DayTimeSlot[]) =>
      list.map((s) => (s.day === day ? { ...s, [field]: formatted } : s));
    if (period === 'week') setWeekSlots(updater);
    else setWeekendSlots(updater);
  };

  const handleToggleReachable = (reachable: boolean) => {
    setPhoneReachable(reachable);
    if (!reachable) {
      const code =
        editingSoul && !editingSoul.phoneReachable && editingSoul.phoneNumber
          ? editingSoul.phoneNumber
          : generateProvisionalPhone();
      setPhoneNumber(code);
      setShowSecondaryPhone(false);
      setSecondaryPhoneNumber('');
    } else {
      if (isGeneratedNoPhone(phoneNumber)) {
        setPhoneNumber('');
      }
    }
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setFormError("La géolocalisation n'est pas prise en charge par ce navigateur.");
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
        setGps(coords);
        setLocatingGps(false);
      },
      () => {
        setFormError("Impossible de récupérer la position GPS. Vous pouvez la saisir manuellement.");
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleReset = () => {
    setFormError(null);
    setPhoneReachable(true);
    setPhoneOwnerType('Personnel');
    setThirdPartyRelation('Famille');
    setPhoneNumber('');
    setShowSecondaryPhone(false);
    setSecondaryPhoneOwnerType('Personnel');
    setSecondaryThirdPartyRelation('Famille');
    setSecondaryPhoneNumber('');
    setLastName('');
    setFirstNames('');
    setGender('Masculin');
    setBirthDateIso('');
    setAddressLandmark('');
    setGps('');
    setStayDuration('Permanent');
    setCanReceiveVisit(true);
    setWeekSlots([]);
    setWeekendSlots([{ day: 'Samedi', startTime: '16h00', endTime: '18h00' }]);
    setVisitRefusalReason('');
    setNextContactDateIso('');
    setArrivalContext('Librement');
    setArrivalSubContext('');
    setArrivalReferrerName('');
    setIsChristian(false);
    setIsAssemblyMember(false);
    setIsBaptized(false);
    setIsActiveInDepartment(false);
    setObservation('');
    setConsentToContact(false);
    setConsentToContactDateLong('');
    setConsentToRecord(false);
    setSavedSoulModal(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!isEditing && !hostHasTeam) {
      setFormError(
        "Impossible d'enregistrer : vous devez d'abord être assigné(e) à une Équipe d'accompagnement pour effectuer une Réception."
      );
      return;
    }

    if (isStrictDuplicate && matchedPhoneSoul) {
      setFormError(
        `Le numéro personnel ${phoneNumber} existe déjà (${matchedPhoneSoul.firstNames} ${matchedPhoneSoul.lastName}). Ouvrez la fiche existante pour la compléter.`
      );
      return;
    }

    if (phoneReachable && !isValidPhone10Digits(phoneNumber)) {
      setFormError('Le numéro de téléphone principal doit contenir exactement 10 chiffres (format xx xx xx xx xx).');
      return;
    }

    if (phoneReachable && showSecondaryPhone && secondaryPhoneNumber.trim() && !isValidPhone10Digits(secondaryPhoneNumber)) {
      setFormError('Le 2e numéro de téléphone doit contenir exactement 10 chiffres (format xx xx xx xx xx).');
      return;
    }

    if (!receptionDateIso.trim()) {
      setFormError('Veuillez renseigner le champ « Date de réception ».');
      return;
    }

    if (!lastName.trim() && !firstNames.trim()) {
      setFormError('Veuillez renseigner les champs « Nom » et « Prénoms ».');
      return;
    }
    if (!lastName.trim()) {
      setFormError('Veuillez renseigner le champ « Nom ».');
      return;
    }
    if (!firstNames.trim()) {
      setFormError('Veuillez renseigner le champ « Prénoms ».');
      return;
    }

    const finalCommune =
      communeSelect === OTHER_OPTION_LABEL ? toTitleCaseWords(customCommune.trim()) : communeSelect;
    const finalQuartier =
      quartierSelect === OTHER_OPTION_LABEL ? toTitleCaseWords(customQuartier.trim()) : quartierSelect;

    if (!finalCommune && !finalQuartier) {
      setFormError('Veuillez renseigner les champs « Commune » et « Quartier / Secteur ».');
      return;
    }
    if (!finalCommune) {
      setFormError('Veuillez renseigner le champ « Commune ».');
      return;
    }
    if (!finalQuartier) {
      setFormError('Veuillez renseigner le champ « Quartier / Secteur ».');
      return;
    }

    if (addressLandmark.trim().length > 300) {
      setFormError('Le champ « Repère / Adresse » ne doit pas dépasser 300 caractères.');
      return;
    }

    if (accueilMode === 'long' && observation.trim().length > 1500) {
      setFormError('Le champ « Observation » ne doit pas dépasser 1500 caractères.');
      return;
    }

    if (accueilMode === 'long' && canReceiveVisit && weekSlots.length === 0 && weekendSlots.length === 0) {
      setFormError('Veuillez sélectionner au moins un jour de disponibilité (Semaine ou Week-end).');
      return;
    }

    if (accueilMode === 'long' && !canReceiveVisit && !visitRefusalReason.trim()) {
      setFormError("Veuillez renseigner le champ « Motif d'indisponibilité ».");
      return;
    }

    if (accueilMode === 'long' && !canReceiveVisit && visitRefusalReason.trim().length > 300) {
      setFormError("Le champ « Motif d'indisponibilité » ne doit pas dépasser 300 caractères.");
      return;
    }

    if (accueilMode === 'long' && arrivalContext !== 'Librement' && arrivalReferrerName.trim().length > 150) {
      setFormError('Le champ « Nom du référent » ne doit pas dépasser 150 caractères.');
      return;
    }

    if (!consentToContact) {
      setFormError(
        "L'accord explicite de l'âme pour être contactée est obligatoire avant validation."
      );
      return;
    }

    if (!consentToRecord) {
      setFormError(
        "L'accord explicite de l'âme pour l'enregistrement de ses données personnelles est obligatoire."
      );
      return;
    }

    const effectiveContactDateLong = consentToContactDateLong || formatLongDateFr(new Date());
    const shortReceptionDate = formatShortDateFr(receptionDateIso);
    const effectivePhone = phoneReachable
      ? formatPhone10Digits(phoneNumber)
      : phoneNumber || generateProvisionalPhone();

    const availabilityPayload: AvailabilitySchedule | undefined =
      accueilMode === 'long' && canReceiveVisit
        ? { weekSlots, weekendSlots }
        : editingSoul?.availability;

    const allSlotsSummary = [...weekSlots, ...weekendSlots]
      .map((s) => `${s.day} (${s.startTime}-${s.endTime})`)
      .join(', ');

    const payloadBase = {
      accueilMode,
      welcomeContextType,
      welcomeMeetingDay: welcomeContextType === 'Réunion du soir' ? welcomeMeetingDay : '',
      receptionDate: shortReceptionDate,
      gender,
      birthDateShort: birthDateIso ? formatShortDateFr(birthDateIso) : '',
      ageBracket: computedAgeBracket,
      lastName: lastName.trim().toUpperCase(),
      firstNames: toTitleCaseWords(firstNames.trim()),
      phoneReachable,
      phoneOwnerType: phoneReachable ? phoneOwnerType : undefined,
      thirdPartyRelation:
        phoneReachable && phoneOwnerType === 'Tiers' ? thirdPartyRelation : undefined,
      phoneNumber: effectivePhone,
      secondaryPhoneOwnerType:
        phoneReachable && showSecondaryPhone && secondaryPhoneNumber.trim()
          ? secondaryPhoneOwnerType
          : undefined,
      secondaryThirdPartyRelation:
        phoneReachable &&
        showSecondaryPhone &&
        secondaryPhoneNumber.trim() &&
        secondaryPhoneOwnerType === 'Tiers'
          ? secondaryThirdPartyRelation
          : undefined,
      secondaryPhoneNumber:
        phoneReachable && showSecondaryPhone && secondaryPhoneNumber.trim()
          ? formatPhone10Digits(secondaryPhoneNumber)
          : '',
      commune: finalCommune,
      quartier: finalQuartier,
      addressLandmark: addressLandmark.trim(),
      gps: accueilMode === 'long' ? gps.trim() : editingSoul?.gps || '',
      stayDuration: accueilMode === 'long' ? stayDuration : editingSoul?.stayDuration,
      canReceiveVisit: accueilMode === 'long' ? canReceiveVisit : editingSoul?.canReceiveVisit,
      availability: availabilityPayload,
      visitDay:
        accueilMode === 'long' && canReceiveVisit
          ? allSlotsSummary.slice(0, 140)
          : editingSoul?.visitDay || '',
      visitTime:
        accueilMode === 'long' && canReceiveVisit
          ? weekSlots[0]?.startTime || weekendSlots[0]?.startTime || ''
          : editingSoul?.visitTime || '',
      visitRefusalReason:
        accueilMode === 'long'
          ? canReceiveVisit
            ? ''
            : visitRefusalReason.trim()
          : editingSoul?.visitRefusalReason || '',
      nextContactDate:
        accueilMode === 'long'
          ? nextContactDateIso
            ? formatShortDateFr(nextContactDateIso)
            : ''
          : editingSoul?.nextContactDate || '',
      arrivalContext: accueilMode === 'long' ? arrivalContext : editingSoul?.arrivalContext,
      arrivalSubContext:
        accueilMode === 'long'
          ? arrivalContext === 'Librement'
            ? ''
            : arrivalSubContext || (arrivalContext === 'Membre' ? 'Recommandation' : 'Annonce')
          : editingSoul?.arrivalSubContext,
      arrivalReferrerName:
        accueilMode === 'long' && arrivalContext !== 'Librement'
          ? arrivalReferrerName.trim()
          : editingSoul?.arrivalReferrerName || '',
      isChristian,
      isAssemblyMember:
        accueilMode === 'long' && isChristian
          ? isAssemblyMember
          : editingSoul?.isAssemblyMember,
      isBaptized:
        accueilMode === 'long' && isChristian ? isBaptized : editingSoul?.isBaptized,
      isActiveInDepartment:
        accueilMode === 'long' && isChristian && isBaptized
          ? isActiveInDepartment
          : editingSoul?.isActiveInDepartment,
      observation: accueilMode === 'long' ? observation.trim() : editingSoul?.observation || '',
      consentToContact: true,
      consentToContactDateLong: effectiveContactDateLong,
      consentToRecord: true,
      recordedById: editingSoul?.recordedById || currentHost?.id || '',
      recordedByName:
        editingSoul?.recordedByName ||
        (currentHost ? `${currentHost.firstNames} ${currentHost.lastName}` : 'Hôte'),
      recordedByPhone: editingSoul?.recordedByPhone || currentHost?.phone || '',
    };

    const confirmed = await confirm({
      title: isEditing ? 'Confirmer la modification' : 'Confirmer l’enregistrement',
      message: isEditing
        ? `Voulez-vous enregistrer les modifications apportées à la fiche de ${payloadBase.firstNames} ${payloadBase.lastName} ?`
        : `Voulez-vous enregistrer la fiche de ${payloadBase.firstNames} ${payloadBase.lastName} (${accueilMode === 'express' ? 'Accueil Express' : 'Accueil Long'}) ?`,
      confirmLabel: 'Enregistrer',
      cancelLabel: 'Annuler',
    });
    if (!confirmed) return;

    setIsSubmitting(true);
    try {
      if (isEditing && editingSoul) {
        await updateSoul(editingSoul.id, payloadBase);
        setSavedSoulModal({ ...editingSoul, ...payloadBase });
      } else {
        const newId = await addNewSoul(payloadBase);
        setSavedSoulModal({
          ...payloadBase,
          id: newId,
          normalizedPhone: normalizePhone(effectivePhone),
          followUpState: 'en_attente_decision',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Erreur lors de l'enregistrement."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const cleanPhone = (phone: string) => phone.replace(/[^0-9+]/g, '');

  return (
    <div className="max-w-5xl mx-auto py-6 px-4 sm:px-6">
      {/* Header Container - Uniform Indigo without orange bar */}
      <div className="bg-indigo-950 rounded-[5px] p-5 sm:p-6 text-white shadow-2xs mb-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold tracking-widest text-indigo-200 uppercase">
              Service d'Accueil & de Suivi
            </span>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-0.5">
              {isEditing
                ? `Compléter la fiche : ${editingSoul?.firstNames} ${editingSoul?.lastName}`
                : 'Recevoir — Enregistrement d’une Âme'}
            </h1>
            <p className="text-xs text-indigo-200 mt-1">
              Date courte : {formatShortDateFr(receptionDateIso)} · Date d'édition :{' '}
              {formatDateFr(receptionDateIso)}
            </p>
          </div>

          <div
            className={`flex items-center space-x-1 bg-indigo-900 p-1 rounded-[5px] border border-indigo-800 shrink-0 self-start ${
              isBlockedNoTeam ? 'opacity-50 pointer-events-none select-none' : ''
            }`}
          >
            <button
              type="button"
              disabled={isBlockedNoTeam}
              onClick={() => setAccueilMode('express')}
              className={`px-3 py-1.5 text-xs font-bold rounded-[5px] transition ${
                accueilMode === 'express'
                  ? 'bg-white text-indigo-950'
                  : 'text-indigo-200 hover:text-white'
              }`}
            >
              Accueil Express
            </button>
            <button
              type="button"
              disabled={isBlockedNoTeam}
              onClick={() => setAccueilMode('long')}
              className={`px-3 py-1.5 text-xs font-bold rounded-[5px] transition ${
                accueilMode === 'long'
                  ? 'bg-white text-indigo-950'
                  : 'text-indigo-200 hover:text-white'
              }`}
            >
              Accueil Long
            </button>
          </div>
        </div>
      </div>

      {/* Mandatory Team Membership Guard */}
      {!isEditing && !hostHasTeam && (
        <div className="mb-5 p-4 bg-rose-50 border border-rose-300 rounded-[5px] flex items-start space-x-3 text-xs text-rose-950">
          <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold uppercase">
              Assignation à une équipe requise avant toute Réception
            </p>
            <p className="mt-1">
              Votre compte ({currentHost?.firstNames} {currentHost?.lastName}) n'est rattaché à
              aucune <strong>Équipe d'accompagnement</strong>. Pour effectuer une Réception, vous
              devez d'abord être assigné(e) à une équipe (dans « Équipes & Hôtes » par un Responsable).
            </p>
          </div>
        </div>
      )}

      {/* Warning banner for Accueil Express */}
      {accueilMode === 'express' && (
        <div className="mb-5 p-3.5 bg-amber-50 border border-amber-300 rounded-[5px] flex items-start space-x-2.5 text-xs text-amber-950">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Mode Accueil Express (Enregistrement partiel)</p>
            <p className="mt-0.5">
              Les champs essentiels (incluant Sexe et Date de naissance) sont saisis rapidement.
              Les champs résiduels pourront être complétés plus tard en <strong>Accueil Long</strong>.
            </p>
          </div>
        </div>
      )}

      {formError && (
        <div className="mb-5 p-3.5 bg-rose-50 border border-rose-300 rounded-[5px] text-xs font-semibold text-rose-900">
          {formError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <fieldset
          disabled={isBlockedNoTeam}
          className={`space-y-5 border-0 p-0 m-0 min-w-0 ${
            isBlockedNoTeam ? 'opacity-50 pointer-events-none select-none' : ''
          }`}
        >
        {/* 1. Contexte d'accueil */}
        <div className="bg-white rounded-[5px] p-5 border border-slate-200 shadow-2xs">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2.5 mb-4">
            1. Contexte d'Accueil
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Événement d'accueil <span className="text-rose-600">*</span>
              </label>
              <select
                value={welcomeContextType}
                onChange={(e) => setWelcomeContextType(e.target.value as WelcomeContextType)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-semibold text-slate-900 outline-none focus:border-indigo-700"
              >
                {WELCOME_CONTEXT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {welcomeContextType === 'Réunion du soir' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Jour de réunion <span className="text-rose-600">*</span>
                </label>
                <select
                  value={welcomeMeetingDay}
                  onChange={(e) => setWelcomeMeetingDay(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-semibold text-slate-900 outline-none focus:border-indigo-700"
                >
                  <option value="Mardi">Mardi</option>
                  <option value="Jeudi">Jeudi</option>
                </select>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-700 uppercase">
                  Date courte <span className="text-rose-600">*</span>
                </label>
                <span className="text-[11px] font-mono font-semibold text-indigo-900">
                  {formatShortDateFr(receptionDateIso)}
                </span>
              </div>
              <div className="relative">
                <input
                  type="date"
                  required
                  value={receptionDateIso}
                  onChange={(e) => setReceptionDateIso(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-medium text-slate-900 outline-none focus:border-indigo-700"
                />
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {/* 2. Identité de l'Âme */}
        <div className="bg-white rounded-[5px] p-5 border border-slate-200 shadow-2xs space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2.5">
            2. Identité de l'Âme
          </h2>

          {/* Joignable par téléphone ? */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-[5px] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800 uppercase">
                Joignable par téléphone ? <span className="text-rose-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2 w-48">
                <button
                  type="button"
                  onClick={() => handleToggleReachable(true)}
                  className={`py-1.5 px-3 rounded-[5px] border text-xs font-bold ${
                    phoneReachable
                      ? 'bg-indigo-900 border-indigo-900 text-white'
                      : 'bg-white border-slate-300 text-slate-700'
                  }`}
                >
                  OUI
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleReachable(false)}
                  className={`py-1.5 px-3 rounded-[5px] border text-xs font-bold ${
                    !phoneReachable
                      ? 'bg-amber-800 border-amber-800 text-white'
                      : 'bg-white border-slate-300 text-slate-700'
                  }`}
                >
                  NON
                </button>
              </div>
            </div>

            {!phoneReachable ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-[5px] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-amber-950">
                    Numéro provisoire généré automatiquement :
                  </span>{' '}
                  <span className="font-mono font-extrabold text-indigo-950 ml-1">
                    {phoneNumber}
                  </span>
                </div>
                <span className="text-[11px] text-amber-800">
                  Index spécial pour personne sans téléphone / injoignable
                </span>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                      Nature du numéro 1
                    </label>
                    <select
                      value={phoneOwnerType}
                      onChange={(e) => setPhoneOwnerType(e.target.value as PhoneOwnerType)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-[5px] text-xs font-semibold text-slate-900"
                    >
                      <option value="Personnel">Personnel</option>
                      <option value="Tiers">Tiers (Parent / Proche)</option>
                    </select>
                  </div>

                  {phoneOwnerType === 'Tiers' && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        De qui ?
                      </label>
                      <select
                        value={thirdPartyRelation}
                        onChange={(e) =>
                          setThirdPartyRelation(e.target.value as ThirdPartyRelation)
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-[5px] text-xs font-semibold text-slate-900"
                      >
                        {THIRD_PARTY_RELATIONS.map((rel) => (
                          <option key={rel} value={rel}>
                            {rel}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className={phoneOwnerType === 'Personnel' ? 'sm:col-span-2' : ''}>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                      Numéro 1 (10 chiffres : xx xx xx xx xx) <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="tel"
                        required
                        inputMode="numeric"
                        placeholder="07 00 11 22 33"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(formatPhone10Digits(e.target.value))}
                        className={`w-full px-3 py-2 bg-white border rounded-[5px] text-xs font-bold font-mono text-slate-900 outline-none ${
                          isStrictDuplicate
                            ? 'border-rose-500 ring-1 ring-rose-500'
                            : 'border-slate-300 focus:border-indigo-700'
                        }`}
                      />
                      <Phone className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* 2e numéro optionnel */}
                {!showSecondaryPhone ? (
                  <button
                    type="button"
                    onClick={() => setShowSecondaryPhone(true)}
                    className="inline-flex items-center space-x-1 text-xs font-bold text-indigo-900 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter un 2e numéro de téléphone</span>
                  </button>
                ) : (
                  <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        Nature du numéro 2
                      </label>
                      <select
                        value={secondaryPhoneOwnerType}
                        onChange={(e) =>
                          setSecondaryPhoneOwnerType(e.target.value as PhoneOwnerType)
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-[5px] text-xs font-semibold text-slate-900"
                      >
                        <option value="Personnel">Personnel</option>
                        <option value="Tiers">Tiers (Parent / Proche)</option>
                      </select>
                    </div>

                    {secondaryPhoneOwnerType === 'Tiers' && (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                          De qui ?
                        </label>
                        <select
                          value={secondaryThirdPartyRelation}
                          onChange={(e) =>
                            setSecondaryThirdPartyRelation(e.target.value as ThirdPartyRelation)
                          }
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-[5px] text-xs font-semibold text-slate-900"
                        >
                          {THIRD_PARTY_RELATIONS.map((rel) => (
                            <option key={rel} value={rel}>
                              {rel}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div
                      className={`flex items-center space-x-2 ${
                        secondaryPhoneOwnerType === 'Personnel' ? 'sm:col-span-2' : ''
                      }`}
                    >
                      <div className="flex-1">
                        <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                          Numéro 2 (xx xx xx xx xx)
                        </label>
                        <input
                          type="tel"
                          inputMode="numeric"
                          placeholder="05 00 11 22 33"
                          value={secondaryPhoneNumber}
                          onChange={(e) =>
                            setSecondaryPhoneNumber(formatPhone10Digits(e.target.value))
                          }
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-[5px] text-xs font-bold font-mono text-slate-900"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowSecondaryPhone(false);
                          setSecondaryPhoneNumber('');
                        }}
                        title="Retirer le 2e numéro"
                        className="mt-5 p-2 text-slate-400 hover:text-rose-700 bg-white border border-slate-300 rounded-[5px]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Alerte doublon ou info tiers partagé */}
          {matchedPhoneSoul && (
            <div
              className={`p-3.5 border rounded-[5px] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                isStrictDuplicate
                  ? 'bg-rose-50 border-rose-300 text-rose-950'
                  : 'bg-indigo-50 border-indigo-200 text-indigo-950'
              }`}
            >
              <div>
                <p className="font-bold">
                  {isStrictDuplicate
                    ? `Doublon détecté : Ce numéro personnel appartient déjà à ${matchedPhoneSoul.firstNames} ${matchedPhoneSoul.lastName}`
                    : `Numéro tiers déjà présent sur la fiche de ${matchedPhoneSoul.firstNames} ${matchedPhoneSoul.lastName} (partage familial/tiers autorisé)`}
                </p>
                <p className="mt-0.5">
                  Mode actuel :{' '}
                  <strong>
                    {matchedPhoneSoul.accueilMode === 'express'
                      ? 'Accueil Express (Partiel)'
                      : 'Accueil Long'}
                  </strong>{' '}
                  · Reçu(e) le {matchedPhoneSoul.receptionDate} ({matchedPhoneSoul.commune} /{' '}
                  {matchedPhoneSoul.quartier})
                </p>
              </div>
              {onSelectExistingSoulToEdit && (
                <button
                  type="button"
                  onClick={() => onSelectExistingSoulToEdit(matchedPhoneSoul)}
                  className="inline-flex items-center space-x-1.5 px-3 py-2 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] font-bold shrink-0"
                >
                  <span>Ouvrir la fiche existante</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Nom, Prénoms, Sexe, Date de naissance, Âge, Tranche d'âge */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end">
            <div className="lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Nom <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  placeholder="Ex: KOUASSI"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full h-[38px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-medium text-slate-900 uppercase outline-none focus:bg-white focus:border-indigo-700"
                />
                <User className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Prénoms <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Emmanuel"
                value={firstNames}
                onChange={(e) => setFirstNames(toTitleCaseWords(e.target.value))}
                className="w-full h-[38px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-medium text-slate-900 outline-none focus:bg-white focus:border-indigo-700"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Sexe <span className="text-rose-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['Masculin', 'Féminin'] as HumanSex[]).map((sx) => (
                  <button
                    key={sx}
                    type="button"
                    onClick={() => setGender(sx)}
                    className={`h-[38px] px-2 rounded-[5px] border text-xs font-bold transition ${
                      gender === sx
                        ? 'bg-indigo-900 border-indigo-900 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {sx}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Date de naissance
              </label>
              <input
                type="date"
                value={birthDateIso}
                onChange={(e) => setBirthDateIso(e.target.value)}
                className="w-full h-[38px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-medium text-slate-900 outline-none focus:border-indigo-700"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Âge
              </label>
              <div className="w-full h-[38px] px-3 bg-slate-100 border border-slate-200 rounded-[5px] text-xs font-bold text-slate-900 flex items-center">
                {computedAge !== null ? `${computedAge} ans` : '—'}
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Tranche d'âge
              </label>
              <div className="w-full h-[38px] px-3 bg-slate-100 border border-slate-200 rounded-[5px] text-xs font-bold text-indigo-950 flex items-center">
                {computedAgeBracket || 'Saisir naissance'}
              </div>
            </div>
          </div>
        </div>

        {/* 3. Localisation */}
        <div className="bg-white rounded-[5px] p-5 border border-slate-200 shadow-2xs space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2.5">
            3. Localisation
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 uppercase">
                Commune <span className="text-rose-600">*</span>
              </label>
              <select
                value={communeSelect}
                onChange={(e) => handleCommuneSelectChange(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-semibold text-slate-900 outline-none focus:border-indigo-700"
              >
                {communes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {communeSelect === OTHER_OPTION_LABEL && (
                <input
                  type="text"
                  required
                  placeholder="Préciser la commune / ville..."
                  value={customCommune}
                  onChange={(e) => setCustomCommune(toTitleCaseWords(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-indigo-400 rounded-[5px] text-xs font-medium text-slate-900"
                />
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 uppercase">
                Quartier / Secteur <span className="text-rose-600">*</span>
              </label>
              <select
                value={quartierSelect}
                onChange={(e) => {
                  setQuartierSelect(e.target.value);
                  if (e.target.value !== OTHER_OPTION_LABEL) setCustomQuartier('');
                }}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-semibold text-slate-900 outline-none focus:border-indigo-700"
              >
                {quartiersOptions.map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
              </select>
              {quartierSelect === OTHER_OPTION_LABEL && (
                <input
                  type="text"
                  required
                  placeholder="Préciser le quartier / secteur..."
                  value={customQuartier}
                  onChange={(e) => setCustomQuartier(toTitleCaseWords(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-indigo-400 rounded-[5px] text-xs font-medium text-slate-900"
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className={accueilMode === 'express' ? 'sm:col-span-3' : ''}>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Repère
              </label>
              <div className="relative">
                <input
                  type="text"
                  placeholder="Ex: Face à la pharmacie, portail bleu"
                  value={addressLandmark}
                  onChange={(e) => setAddressLandmark(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-medium text-slate-900 outline-none focus:bg-white focus:border-indigo-700"
                />
                <Navigation className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5 pointer-events-none" />
              </div>
            </div>

            {accueilMode === 'long' && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    GPS (Coordonnées)
                  </label>
                  <div className="flex space-x-1.5">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        placeholder="Lat, Lng ou lien Maps"
                        value={gps}
                        onChange={(e) => setGps(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-mono text-slate-900 outline-none focus:bg-white focus:border-indigo-700"
                      />
                      <MapPin className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                    </div>
                    <button
                      type="button"
                      onClick={handleCaptureGps}
                      disabled={locatingGps}
                      title="Capturer la position actuelle"
                      className="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-[5px] text-slate-700 text-xs font-bold shrink-0"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    Durée sur place
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Permanent', 'Provisoire'] as StayDuration[]).map((dur) => (
                      <button
                        key={dur}
                        type="button"
                        onClick={() => setStayDuration(dur)}
                        className={`py-2 px-3 rounded-[5px] border text-xs font-bold transition ${
                          stayDuration === dur
                            ? 'bg-indigo-900 border-indigo-900 text-white'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {dur}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* 4. Disponibilité & 5. Contexte d'arrivée (Accueil Long uniquement) */}
        {accueilMode === 'long' && (
          <>
            <div className="bg-white rounded-[5px] p-5 border border-slate-200 shadow-2xs">
              <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2.5 mb-4 flex items-center space-x-2">
                <Clock className="w-4 h-4" />
                <span>4. Disponibilité (Contact à distance ou Rencontre)</span>
              </h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    L'âme est-elle disposée à être contactée ou rencontrée ?
                  </label>
                  <div className="grid grid-cols-2 gap-2 max-w-xs">
                    <button
                      type="button"
                      onClick={() => setCanReceiveVisit(true)}
                      className={`py-2 px-3 rounded-[5px] border text-xs font-bold ${
                        canReceiveVisit
                          ? 'bg-indigo-900 border-indigo-900 text-white'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      OUI
                    </button>
                    <button
                      type="button"
                      onClick={() => setCanReceiveVisit(false)}
                      className={`py-2 px-3 rounded-[5px] border text-xs font-bold ${
                        !canReceiveVisit
                          ? 'bg-rose-900 border-rose-900 text-white'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      NON
                    </button>
                  </div>
                </div>

                {canReceiveVisit ? (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Période semaine */}
                    <div className="bg-slate-50 p-3.5 rounded-[5px] border border-slate-200 space-y-3">
                      <div className="text-xs font-bold text-indigo-950 uppercase">
                        Période Semaine (Lundi au Vendredi)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {WEEK_DAYS.map((day) => {
                          const active = weekSlots.some((s) => s.day === day);
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() => toggleWeekDay(day)}
                              className={`px-2.5 py-1 rounded-[5px] border text-xs font-bold ${
                                active
                                  ? 'bg-indigo-900 border-indigo-900 text-white'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {day}
                            </button>
                          );
                        })}
                      </div>

                      {weekSlots.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-slate-200">
                          {weekSlots.map((slot) => (
                            <div
                              key={slot.day}
                              className="flex flex-wrap items-center justify-between gap-2 bg-white p-2 rounded-[5px] border border-slate-200 text-xs"
                            >
                              <span className="font-bold text-slate-800 w-20">{slot.day}</span>
                              <div className="flex items-center space-x-1.5">
                                <span className="text-slate-500">De</span>
                                <input
                                  type="time"
                                  value={timeFrToInput(slot.startTime)}
                                  onChange={(e) =>
                                    updateSlotTime('week', slot.day, 'startTime', e.target.value)
                                  }
                                  className="px-2 py-1 border border-slate-300 rounded-[5px] font-mono text-xs"
                                />
                                <span className="text-slate-500">à</span>
                                <input
                                  type="time"
                                  value={timeFrToInput(slot.endTime)}
                                  onChange={(e) =>
                                    updateSlotTime('week', slot.day, 'endTime', e.target.value)
                                  }
                                  className="px-2 py-1 border border-slate-300 rounded-[5px] font-mono text-xs"
                                />
                              </div>
                              <span className="font-mono text-[11px] font-bold text-indigo-900">
                                {slot.startTime} - {slot.endTime}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Période week-end */}
                    <div className="bg-slate-50 p-3.5 rounded-[5px] border border-slate-200 space-y-3">
                      <div className="text-xs font-bold text-indigo-950 uppercase">
                        Période Week-end (Samedi, Dimanche)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {WEEKEND_DAYS.map((day) => {
                          const active = weekendSlots.some((s) => s.day === day);
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() => toggleWeekendDay(day)}
                              className={`px-2.5 py-1 rounded-[5px] border text-xs font-bold ${
                                active
                                  ? 'bg-indigo-900 border-indigo-900 text-white'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {day}
                            </button>
                          );
                        })}
                      </div>

                      {weekendSlots.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-slate-200">
                          {weekendSlots.map((slot) => (
                            <div
                              key={slot.day}
                              className="flex flex-wrap items-center justify-between gap-2 bg-white p-2 rounded-[5px] border border-slate-200 text-xs"
                            >
                              <span className="font-bold text-slate-800 w-20">{slot.day}</span>
                              <div className="flex items-center space-x-1.5">
                                <span className="text-slate-500">De</span>
                                <input
                                  type="time"
                                  value={timeFrToInput(slot.startTime)}
                                  onChange={(e) =>
                                    updateSlotTime('weekend', slot.day, 'startTime', e.target.value)
                                  }
                                  className="px-2 py-1 border border-slate-300 rounded-[5px] font-mono text-xs"
                                />
                                <span className="text-slate-500">à</span>
                                <input
                                  type="time"
                                  value={timeFrToInput(slot.endTime)}
                                  onChange={(e) =>
                                    updateSlotTime('weekend', slot.day, 'endTime', e.target.value)
                                  }
                                  className="px-2 py-1 border border-slate-300 rounded-[5px] font-mono text-xs"
                                />
                              </div>
                              <span className="font-mono text-[11px] font-bold text-indigo-900">
                                {slot.startTime} - {slot.endTime}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="bg-amber-50 p-3 rounded-[5px] border border-amber-300">
                    <label className="block text-xs font-bold text-amber-950 uppercase mb-1">
                      Motif d'indisponibilité <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required={!canReceiveVisit}
                      placeholder="Ex: Contraintes professionnelles, voyage imminent..."
                      value={visitRefusalReason}
                      onChange={(e) => setVisitRefusalReason(e.target.value)}
                      className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-[5px] text-xs text-slate-900"
                    />
                  </div>
                )}

                <div className="pt-3 border-t border-slate-200 max-w-xs">
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    Date de contact souhaitée (facultatif)
                  </label>
                  <input
                    type="date"
                    value={nextContactDateIso}
                    onChange={(e) => setNextContactDateIso(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-medium text-slate-900 outline-none focus:border-indigo-700"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Une alerte automatique s'affichera 24 h avant cette date.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-[5px] p-5 border border-slate-200 shadow-2xs">
              <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2.5 mb-4">
                5. Contexte d'Arrivée
              </h2>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['Membre', 'Invitation', 'Librement'] as ArrivalContextType[]).map((ctx) => (
                    <button
                      key={ctx}
                      type="button"
                      onClick={() => {
                        setArrivalContext(ctx);
                        if (ctx === 'Membre') setArrivalSubContext('Recommandation');
                        else if (ctx === 'Invitation') setArrivalSubContext('Annonce');
                        else setArrivalSubContext('');
                      }}
                      className={`py-2 px-3 rounded-[5px] border text-xs font-bold transition ${
                        arrivalContext === ctx
                          ? 'bg-indigo-900 border-indigo-900 text-white'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {ctx}
                    </button>
                  ))}
                </div>

                {arrivalContext === 'Membre' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-3 rounded-[5px] border border-slate-200">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                        Précision (Membre)
                      </label>
                      <select
                        value={arrivalSubContext || 'Recommandation'}
                        onChange={(e) => setArrivalSubContext(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-[5px] text-xs font-semibold text-slate-900"
                      >
                        <option value="Recommandation">Recommandation</option>
                        <option value="Sans recommandation">Sans recommandation</option>
                      </select>
                    </div>
                    {arrivalSubContext !== 'Sans recommandation' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                          Nom du recommandataire
                        </label>
                        <input
                          type="text"
                          placeholder="Nom et prénoms"
                          value={arrivalReferrerName}
                          onChange={(e) => setArrivalReferrerName(e.target.value)}
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-[5px] text-xs text-slate-900"
                        />
                      </div>
                    )}
                  </div>
                )}

                {arrivalContext === 'Invitation' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-3 rounded-[5px] border border-slate-200">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                        Source de l'invitation
                      </label>
                      <select
                        value={arrivalSubContext || 'Annonce'}
                        onChange={(e) => setArrivalSubContext(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-[5px] text-xs font-semibold text-slate-900"
                      >
                        <option value="Annonce">Annonce</option>
                        <option value="Membre">Membre</option>
                      </select>
                    </div>
                    {arrivalSubContext === 'Membre' && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                          Nom du membre ayant invité
                        </label>
                        <input
                          type="text"
                          placeholder="Nom et prénoms du membre"
                          value={arrivalReferrerName}
                          onChange={(e) => setArrivalReferrerName(e.target.value)}
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-[5px] text-xs text-slate-900"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* 6. Vie spirituelle (Cascade + Observation / Requête de prière) */}
        <div className="bg-white rounded-[5px] p-5 border border-slate-200 shadow-2xs space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2.5">
            {accueilMode === 'long' ? '6. Vie Spirituelle' : '4. Vie Spirituelle'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Chrétien ? <span className="text-rose-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsChristian(true)}
                  className={`py-2 rounded-[5px] border text-xs font-bold ${
                    isChristian
                      ? 'bg-indigo-900 border-indigo-900 text-white'
                      : 'bg-white border-slate-300 text-slate-700'
                  }`}
                >
                  Oui
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsChristian(false);
                    setIsAssemblyMember(false);
                    setIsBaptized(false);
                    setIsActiveInDepartment(false);
                  }}
                  className={`py-2 rounded-[5px] border text-xs font-bold ${
                    !isChristian
                      ? 'bg-slate-800 border-slate-800 text-white'
                      : 'bg-white border-slate-300 text-slate-700'
                  }`}
                >
                  Non
                </button>
              </div>
            </div>

            {accueilMode === 'long' && isChristian && (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    Membre de l'assemblée ?
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setIsAssemblyMember(true)}
                      className={`py-2 rounded-[5px] border text-xs font-bold ${
                        isAssemblyMember
                          ? 'bg-indigo-900 border-indigo-900 text-white'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      Oui
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAssemblyMember(false)}
                      className={`py-2 rounded-[5px] border text-xs font-bold ${
                        !isAssemblyMember
                          ? 'bg-slate-800 border-slate-800 text-white'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      Non
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                    Baptisé(e) ?
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setIsBaptized(true)}
                      className={`py-2 rounded-[5px] border text-xs font-bold ${
                        isBaptized
                          ? 'bg-indigo-900 border-indigo-900 text-white'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      Oui
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsBaptized(false);
                        setIsActiveInDepartment(false);
                      }}
                      className={`py-2 rounded-[5px] border text-xs font-bold ${
                        !isBaptized
                          ? 'bg-slate-800 border-slate-800 text-white'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      Non
                    </button>
                  </div>
                </div>

                {isBaptized && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                      Actif dans un département ?
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setIsActiveInDepartment(true)}
                        className={`py-2 rounded-[5px] border text-xs font-bold ${
                          isActiveInDepartment
                            ? 'bg-indigo-900 border-indigo-900 text-white'
                            : 'bg-white border-slate-300 text-slate-700'
                        }`}
                      >
                        Oui
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsActiveInDepartment(false)}
                        className={`py-2 rounded-[5px] border text-xs font-bold ${
                          !isActiveInDepartment
                            ? 'bg-slate-800 border-slate-800 text-white'
                            : 'bg-white border-slate-300 text-slate-700'
                        }`}
                      >
                        Non
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {accueilMode === 'long' && (
            <div className="pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                Observation / Requête de prière
              </label>
              <textarea
                rows={3}
                placeholder="Sujets de prière, besoins spirituels ou notes complémentaires recueillies lors de la réception..."
                value={observation}
                onChange={(e) => setObservation(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs text-slate-900 outline-none focus:bg-white focus:border-indigo-700"
              />
            </div>
          )}
        </div>

        {/* Consentements & Validation */}
        <div className="bg-white rounded-[5px] p-5 border border-slate-200 shadow-2xs space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2.5">
            Consentements & Validation
          </h2>

          <div className="space-y-3">
            <label className="flex items-start space-x-3 p-3 bg-slate-50 border border-slate-200 rounded-[5px] cursor-pointer">
              <input
                type="checkbox"
                checked={consentToContact}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setConsentToContact(checked);
                  if (checked) {
                    setConsentToContactDateLong(formatLongDateFr(new Date()));
                  } else {
                    setConsentToContactDateLong('');
                  }
                }}
                className="mt-0.5 h-4 w-4 text-indigo-900 border-slate-300 rounded-[3px]"
              />
              <div className="text-xs">
                <span className="font-bold text-slate-900">
                  Accord pour contacter <span className="text-rose-600">*</span>
                </span>
                <p className="text-slate-600 mt-0.5">
                  L'âme donne librement et volontairement son accord explicite pour être contactée dans le cadre de son accompagnement.
                </p>
                {consentToContact && consentToContactDateLong && (
                  <p className="text-[11px] font-mono text-indigo-900 font-semibold mt-1">
                    Acté le : {consentToContactDateLong}
                  </p>
                )}
              </div>
            </label>

            <label className="flex items-start space-x-3 p-3 bg-slate-50 border border-slate-200 rounded-[5px] cursor-pointer">
              <input
                type="checkbox"
                checked={consentToRecord}
                onChange={(e) => setConsentToRecord(e.target.checked)}
                className="mt-0.5 h-4 w-4 text-indigo-900 border-slate-300 rounded-[3px]"
              />
              <div className="text-xs">
                <span className="font-bold text-slate-900">
                  Accord pour enregistrement <span className="text-rose-600">*</span>
                </span>
                <p className="text-slate-600 mt-0.5">
                  L'âme consent librement et explicitement à l'enregistrement de ses données personnelles avant validation de cette fiche.
                </p>
              </div>
            </label>
          </div>

          <div className="text-xs text-slate-500 pt-1">
            Enregistré par :{' '}
            <strong className="text-slate-800">
              {currentHost ? `${currentHost.firstNames} ${currentHost.lastName}` : '-'}
            </strong>
            {currentHost?.phone && ` (${currentHost.phone})`}
            {currentHost?.teamName && ` · Équipe : ${currentHost.teamName}`}
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-2">
          {isEditing && onCancelEdit ? (
            <button
              type="button"
              onClick={onCancelEdit}
              className="w-full sm:w-auto px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-[5px] text-xs font-bold"
            >
              Annuler la modification
            </button>
          ) : (
            <button
              type="button"
              onClick={handleReset}
              className="w-full sm:w-auto px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-[5px] text-xs font-bold"
            >
              Réinitialiser
            </button>
          )}

          <button
            type="submit"
            disabled={isSubmitting || isStrictDuplicate || isBlockedNoTeam}
            className="w-full sm:w-auto px-6 py-2.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] text-xs font-bold shadow-2xs transition disabled:opacity-50"
          >
            {isSubmitting
              ? 'Enregistrement...'
              : isEditing
              ? 'Mettre à jour la fiche'
              : `Valider (${accueilMode === 'express' ? 'Accueil Express' : 'Accueil Long'})`}
          </button>
        </div>
        </fieldset>
      </form>

      {/* Success Modal */}
      {savedSoulModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-[5px] max-w-md w-full p-6 border border-slate-300 shadow-xl">
            <div className="w-10 h-10 rounded-[5px] bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto mb-3">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900 text-center">
              {isEditing ? 'Fiche mise à jour' : 'Âme enregistrée'}
            </h3>
            <p className="text-xs text-slate-600 text-center mt-1 mb-5">
              <strong>
                {savedSoulModal.firstNames} {savedSoulModal.lastName}
              </strong>{' '}
              ({savedSoulModal.commune} · {savedSoulModal.quartier}) a bien été sauvegardé(e) en
              mode{' '}
              <strong>
                {savedSoulModal.accueilMode === 'express' ? 'Accueil Express' : 'Accueil Long'}
              </strong>
              .
            </p>

            <div className="space-y-2">
              {savedSoulModal.phoneReachable !== false && (
                <a
                  href={`https://wa.me/${cleanPhone(savedSoulModal.phoneNumber)}?text=${encodeURIComponent(
                    `Chalom ${savedSoulModal.firstNames},\nNous vous remercions chaleureusement pour votre présence (${savedSoulModal.welcomeContextType}). Que Dieu vous bénisse abondamment !`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full flex items-center justify-center space-x-2 py-2 px-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-[5px] text-xs font-bold"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Message WhatsApp de Bienvenue</span>
                </a>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSavedSoulModal(null);
                    if (isEditing && onCancelEdit) {
                      onCancelEdit();
                    } else {
                      handleReset();
                    }
                  }}
                  className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-[5px] text-xs font-bold"
                >
                  {isEditing ? 'Continuer' : '+ Recevoir une autre Âme'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSavedSoulModal(null);
                    if (onSuccessNavigate) onSuccessNavigate();
                  }}
                  className="py-2 px-3 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] text-xs font-bold"
                >
                  Voir Registre & Assignation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
