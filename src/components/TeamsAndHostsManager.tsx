import React, { useState, useMemo } from 'react';
import {
  Plus,
  UserPlus,
  Edit3,
  PauseCircle,
  PlayCircle,
  Shield,
  Users,
  Trash2,
  Eye,
  EyeOff,
  History,
  MapPin,
  Crosshair,
  X,
  Copy,
  Check,
} from 'lucide-react';
import { useChurch } from '../context/ChurchContext';
import { useConfirm } from '../context/ConfirmContext';
import {
  AccountRole,
  AccompanimentTeam,
  HostSubRole,
  HostUser,
  HumanSex,
  SuspensionHistoryEntry,
} from '../types';
import {
  OTHER_OPTION_LABEL,
  getCommunes,
  getQuartiers,
  toTitleCaseWords,
} from '../data/abidjanSectors';
import { formatPhone10Digits } from '../utils/crypto';
import { formatShortDateFr, toIsoDateInput } from '../utils/date';

export const TeamsAndHostsManager: React.FC = () => {
  const {
    currentHost,
    hosts,
    teams,
    souls,
    followUps,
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
  } = useChurch();
  const confirm = useConfirm();

  const isResponsable = currentHost?.role === 'Responsable';
  const isChefEquipe = currentHost?.role === "Chef d'équipe";

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hostModalError, setHostModalError] = useState<string | null>(null);
  const [teamModalError, setTeamModalError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [sessionPasswords, setSessionPasswords] = useState<Record<string, string>>({});
  const [lastSetCredentials, setLastSetCredentials] = useState<{
    fullName: string;
    username: string;
    password: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Team modal states
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [editingTeam, setEditingTeam] = useState<AccompanimentTeam | null>(null);
  const [teamName, setTeamName] = useState('');
  const [teamLeaderId, setTeamLeaderId] = useState('');

  // Team Detail modal
  const [detailTeamId, setDetailTeamId] = useState<string | null>(null);
  const [memberToAddId, setMemberToAddId] = useState('');

  // Host modal states
  const [showHostModal, setShowHostModal] = useState(false);
  const [editingHost, setEditingHost] = useState<HostUser | null>(null);
  const [hLastName, setHLastName] = useState('');
  const [hFirstNames, setHFirstNames] = useState('');
  const [hGender, setHGender] = useState<HumanSex>('Masculin');
  const [hBirthDateIso, setHBirthDateIso] = useState('');
  const [hPhone, setHPhone] = useState('');
  const [hCommuneSelect, setHCommuneSelect] = useState('Yopougon');
  const [hCustomCommune, setHCustomCommune] = useState('');
  const [hQuartierSelect, setHQuartierSelect] = useState('Maroc');
  const [hCustomQuartier, setHCustomQuartier] = useState('');
  const [hGps, setHGps] = useState('');
  const [locatingGps, setLocatingGps] = useState(false);
  const [hUsername, setHUsername] = useState('');
  const [hPassword, setHPassword] = useState('');
  const [showHostPassword, setShowHostPassword] = useState(true);
  const [hSubRole, setHSubRole] = useState<HostSubRole>('Accompagnateur');
  const [hTeamId, setHTeamId] = useState('');
  const [hCreationDateIso, setHCreationDateIso] = useState<string>(() => toIsoDateInput());

  // Suspension / Reinstatement modal (Host or Team)
  const [suspensionModal, setSuspensionModal] = useState<{
    kind: 'host' | 'team';
    action: 'suspend' | 'reinstate';
    id: string;
    label: string;
  } | null>(null);
  const [suspensionReason, setSuspensionReason] = useState('');

  // History modal
  const [historyModal, setHistoryModal] = useState<{
    title: string;
    suspensionCount: number;
    reinstatementCount: number;
    lastSuspendedAt?: string;
    lastSuspensionReason?: string;
    lastReinstatedAt?: string;
    lastReinstatementReason?: string;
    history: SuspensionHistoryEntry[];
  } | null>(null);

  // Delete Host modal
  const [hostToDelete, setHostToDelete] = useState<HostUser | null>(null);

  // Passation / Transfer Modal
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState('');

  const communes = getCommunes();

  const existingActiveAdjoint = useMemo(
    () =>
      hosts.find(
        (h) =>
          h.subRole === 'Responsable adjoint' &&
          h.status === 'active' &&
          (!editingHost || h.id !== editingHost.id)
      ),
    [hosts, editingHost]
  );

  const normalizeTeamLabel = (value?: string) => (value || '').trim().toLowerCase();
  const isHostInTeam = (h: HostUser, teamId?: string, teamName?: string) => {
    if (teamId && h.teamId === teamId) return true;
    if (!h.teamId && teamName && normalizeTeamLabel(h.teamName) === normalizeTeamLabel(teamName)) {
      return true;
    }
    return false;
  };

  // Chefs d'équipe et Responsables disponibles pour diriger une équipe
  const eligibleChefs = useMemo(() => {
    return hosts.filter((h) => {
      if ((h.role !== "Chef d'équipe" && h.role !== 'Responsable') || h.status !== 'active') {
        return false;
      }
      const alreadyLeading = teams.find(
        (t) => t.leaderId === h.id && (!editingTeam || t.id !== editingTeam.id)
      );
      return !alreadyLeading;
    });
  }, [hosts, teams, editingTeam]);

  const anyChefExists = useMemo(
    () =>
      hosts.some(
        (h) =>
          (h.role === "Chef d'équipe" || h.role === 'Responsable') &&
          h.status === 'active'
      ),
    [hosts]
  );

  const visibleHosts = useMemo(() => {
    if (isResponsable) return hosts;
    if (isChefEquipe && currentHost) {
      return hosts.filter(
        (h) =>
          isHostInTeam(h, currentHost.teamId, currentHost.teamName) &&
          (h.role === 'Accompagnateur' || h.role === 'Invité')
      );
    }
    return [];
  }, [hosts, isResponsable, isChefEquipe, currentHost]);

  const detailTeam = useMemo(
    () => (detailTeamId ? teams.find((t) => t.id === detailTeamId) || null : null),
    [teams, detailTeamId]
  );

  const resolveHostLocationForModal = (comm?: string, quart?: string) => {
    const c = comm && communes.includes(comm) && comm !== OTHER_OPTION_LABEL ? comm : comm ? OTHER_OPTION_LABEL : 'Yopougon';
    const cCustom = c === OTHER_OPTION_LABEL && comm && comm !== OTHER_OPTION_LABEL ? comm : '';
    const qList = getQuartiers(c);
    const q = quart && qList.includes(quart) && quart !== OTHER_OPTION_LABEL ? quart : quart ? OTHER_OPTION_LABEL : qList[0] || OTHER_OPTION_LABEL;
    const qCustom = q === OTHER_OPTION_LABEL && quart && quart !== OTHER_OPTION_LABEL ? quart : '';
    return { c, cCustom, q, qCustom };
  };

  const openCreateHost = () => {
    setErrorMsg(null);
    setHostModalError(null);
    setEditingHost(null);
    setHLastName('');
    setHFirstNames('');
    setHGender('Masculin');
    setHBirthDateIso('');
    setHPhone('');
    setHCommuneSelect('Yopougon');
    setHCustomCommune('');
    setHQuartierSelect('Maroc');
    setHCustomQuartier('');
    setHGps('');
    setHUsername('');
    setHPassword('');
    setShowHostPassword(true);
    setHSubRole('Accompagnateur');
    setHTeamId(isChefEquipe && currentHost?.teamId ? currentHost.teamId : '');
    setHCreationDateIso(toIsoDateInput());
    setShowHostModal(true);
  };

  const openEditHost = (h: HostUser) => {
    setErrorMsg(null);
    setHostModalError(null);
    setEditingHost(h);
    setHLastName(h.lastName);
    setHFirstNames(h.firstNames);
    setHGender(h.gender || 'Masculin');
    setHBirthDateIso(h.birthDateShort ? toIsoDateInput(h.birthDateShort, false) : '');
    setHPhone(formatPhone10Digits(h.phone || ''));
    const loc = resolveHostLocationForModal(h.commune, h.quartier);
    setHCommuneSelect(loc.c);
    setHCustomCommune(loc.cCustom);
    setHQuartierSelect(loc.q);
    setHCustomQuartier(loc.qCustom);
    setHGps(h.gps || '');
    setHUsername(h.username);
    setHPassword('');
    setShowHostPassword(true);
    setHSubRole(h.subRole);
    setHTeamId(h.teamId || '');
    setHCreationDateIso(h.createdAt ? toIsoDateInput(h.createdAt, true) : toIsoDateInput());
    setShowHostModal(true);
  };

  const mapSubRoleToAccountRole = (sr: HostSubRole): AccountRole => {
    if (sr === 'Responsable principal' || sr === 'Responsable adjoint') return 'Responsable';
    if (sr === "Chef d'équipe") return "Chef d'équipe";
    if (sr === 'Invité') return 'Invité';
    return 'Accompagnateur';
  };

  const handleCaptureHostGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg("La géolocalisation n'est pas prise en charge.");
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setHGps(`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`);
        setLocatingGps(false);
      },
      () => {
        setErrorMsg('Impossible de récupérer le GPS.');
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSaveHost = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setHostModalError(null);
    setSuccessMsg(null);

    const role = mapSubRoleToAccountRole(hSubRole);
    const assignedTeam = isChefEquipe ? currentHost?.teamId || '' : hTeamId;
    const finalCommune =
      hCommuneSelect === OTHER_OPTION_LABEL ? toTitleCaseWords(hCustomCommune.trim()) : hCommuneSelect;
    const finalQuartier =
      hQuartierSelect === OTHER_OPTION_LABEL ? toTitleCaseWords(hCustomQuartier.trim()) : hQuartierSelect;

    if (!finalCommune || !finalQuartier) {
      setHostModalError('Veuillez renseigner la Commune et le Quartier / Secteur.');
      return;
    }

    const hostFullName = `${toTitleCaseWords(hFirstNames.trim())} ${hLastName.trim().toUpperCase()}`;
    const confirmed = await confirm({
      title: editingHost ? 'Confirmer la modification' : 'Confirmer la création',
      message: editingHost
        ? `Voulez-vous enregistrer les modifications du compte de ${hostFullName} ?`
        : `Voulez-vous enregistrer le nouveau compte hôte de ${hostFullName} ?`,
      confirmLabel: 'Enregistrer',
      cancelLabel: 'Annuler',
    });
    if (!confirmed) return;

    try {
      const cleanPw = hPassword.trim();
      if (editingHost) {
        await updateHost(editingHost.id, {
          lastName: hLastName.trim().toUpperCase(),
          firstNames: toTitleCaseWords(hFirstNames.trim()),
          gender: hGender,
          birthDateShort: hBirthDateIso ? formatShortDateFr(hBirthDateIso) : '',
          phone: hPhone,
          commune: finalCommune,
          quartier: finalQuartier,
          gps: hGps.trim(),
          username: hUsername.trim(),
          role,
          subRole: hSubRole,
          teamId: assignedTeam,
          createdAt: hCreationDateIso || undefined,
          newPassword: cleanPw || undefined,
        });
        if (cleanPw) {
          setSessionPasswords((prev) => ({ ...prev, [editingHost.id]: cleanPw }));
          setLastSetCredentials({
            fullName: `${toTitleCaseWords(hFirstNames.trim())} ${hLastName.trim().toUpperCase()}`,
            username: hUsername.trim(),
            password: cleanPw,
          });
          setCopiedCreds(false);
        }
        setSuccessMsg(`Profil de ${hFirstNames} ${hLastName} mis à jour.`);
      } else {
        const newHostId = await createHost({
          lastName: hLastName.trim().toUpperCase(),
          firstNames: toTitleCaseWords(hFirstNames.trim()),
          gender: hGender,
          birthDateShort: hBirthDateIso ? formatShortDateFr(hBirthDateIso) : '',
          phone: hPhone,
          commune: finalCommune,
          quartier: finalQuartier,
          gps: hGps.trim(),
          username: hUsername,
          password: hPassword,
          role,
          subRole: hSubRole,
          teamId: assignedTeam,
          createdAt: hCreationDateIso || undefined,
        });
        if (cleanPw) {
          setSessionPasswords((prev) => ({ ...prev, [newHostId]: cleanPw }));
          setLastSetCredentials({
            fullName: `${toTitleCaseWords(hFirstNames.trim())} ${hLastName.trim().toUpperCase()}`,
            username: hUsername.trim(),
            password: cleanPw,
          });
          setCopiedCreds(false);
        }
        setSuccessMsg(`Hôte d'accueil ${hFirstNames} ${hLastName} créé avec succès.`);
      }
      setShowHostModal(false);
      setHostModalError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.';
      setHostModalError(msg);
      setErrorMsg(msg);
    }
  };

  const handleConfirmSuspension = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspensionModal) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (suspensionModal.kind === 'host') {
        if (suspensionModal.action === 'suspend') {
          await suspendHost(suspensionModal.id, suspensionReason);
          setSuccessMsg(`${suspensionModal.label} a été suspendu(e).`);
        } else {
          await reinstateHost(suspensionModal.id, suspensionReason);
          setSuccessMsg(`${suspensionModal.label} a été rétabli(e).`);
        }
      } else {
        if (suspensionModal.action === 'suspend') {
          await suspendTeam(suspensionModal.id, suspensionReason);
          setSuccessMsg(`L'équipe « ${suspensionModal.label} » et ses membres actifs ont été suspendus.`);
        } else {
          await reinstateTeam(suspensionModal.id, suspensionReason);
          setSuccessMsg(`L'équipe « ${suspensionModal.label} » et ses membres concernés ont été rétablis.`);
        }
      }
      setSuspensionModal(null);
      setSuspensionReason('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la mise à jour du statut.');
    }
  };

  const handleDeleteHostConfirm = async () => {
    if (!hostToDelete) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await deleteHost(hostToDelete.id);
      setSuccessMsg(`Le compte de ${hostToDelete.firstNames} ${hostToDelete.lastName} a été supprimé.`);
      setHostToDelete(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la suppression.');
      setHostToDelete(null);
    }
  };

  const openCreateTeam = () => {
    setErrorMsg(null);
    setTeamModalError(null);
    if (!anyChefExists) {
      setErrorMsg(
        "La création d'une équipe d'accompagnement nécessite d'avoir au moins un Chef d'équipe ou Responsable actif."
      );
      return;
    }
    if (eligibleChefs.length === 0) {
      setErrorMsg(
        "Tous les Chefs d'équipe et Responsables actifs dirigent déjà une équipe. Créez d'abord un nouveau Chef d'équipe."
      );
      return;
    }
    setEditingTeam(null);
    setTeamName('');
    setTeamLeaderId(eligibleChefs[0]?.id || '');
    setShowTeamModal(true);
  };

  const openEditTeam = (team: AccompanimentTeam) => {
    setErrorMsg(null);
    setTeamModalError(null);
    setEditingTeam(team);
    setTeamName(team.name);
    setTeamLeaderId(team.leaderId);
    setShowTeamModal(true);
  };

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setTeamModalError(null);
    setSuccessMsg(null);
    const confirmed = await confirm({
      title: editingTeam ? 'Confirmer la modification' : 'Confirmer la création',
      message: editingTeam
        ? `Voulez-vous enregistrer les modifications de l’équipe « ${teamName} » ?`
        : `Voulez-vous créer et enregistrer l’équipe « ${teamName} » ?`,
      confirmLabel: 'Enregistrer',
      cancelLabel: 'Annuler',
    });
    if (!confirmed) return;
    try {
      if (editingTeam) {
        await updateTeam(editingTeam.id, { name: teamName, leaderId: teamLeaderId });
        setSuccessMsg(`Équipe « ${teamName} » mise à jour.`);
      } else {
        await createTeam(teamName, teamLeaderId);
        setSuccessMsg(`Équipe « ${teamName} » créée avec succès.`);
      }
      setShowTeamModal(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur équipe.';
      setTeamModalError(msg);
      setErrorMsg(msg);
    }
  };

  const handleTransferAuthority = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTargetId) return;
    setErrorMsg(null);
    try {
      await transferPrincipalAuthority(transferTargetId);
      setShowTransferModal(false);
      setSuccessMsg("L'autorité de Responsable principal a été transférée avec succès.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur de transfert.');
    }
  };

  const currentPrincipal = hosts.find((h) => h.subRole === 'Responsable principal');
  const editingIsInvite = editingHost?.role === 'Invité';

  return (
    <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Gestion des Équipes d'Accompagnement & Hôtes d'Accueil
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isResponsable
              ? 'Créez les hôtes (Responsable adjoint unique, Chefs d’équipe, Accompagnateurs, Invités), organisez les équipes et consultez leurs statistiques.'
              : `Gérez les accompagnateurs de votre équipe (${currentHost?.teamName || '-'}).`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isResponsable && (
            <>
              <button
                type="button"
                onClick={() => {
                  setTransferTargetId('');
                  setShowTransferModal(true);
                }}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-[5px] text-xs font-bold"
              >
                <Shield className="w-3.5 h-3.5 text-indigo-900" />
                <span>Passation 1er Responsable</span>
              </button>

              <button
                type="button"
                onClick={openCreateTeam}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-indigo-900 text-indigo-950 hover:bg-indigo-50 rounded-[5px] text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvelle Équipe</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={openCreateHost}
            className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] text-xs font-bold"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Nouvel Hôte d'accueil</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-300 rounded-[5px] text-xs font-semibold text-rose-900">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-[5px] text-xs font-semibold text-emerald-900">
          {successMsg}
        </div>
      )}
      {lastSetCredentials && (
        <div className="p-3.5 bg-indigo-50 border border-indigo-300 rounded-[5px] text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="font-bold">Accès configurés pour {lastSetCredentials.fullName} :</span>{' '}
            Identifiant <strong className="font-mono">{lastSetCredentials.username}</strong> · Mot de passe{' '}
            <strong className="font-mono">{lastSetCredentials.password}</strong>
          </div>
          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                const text = `Accès Plateforme Accueil :\nNom d'utilisateur : ${lastSetCredentials.username}\nMot de passe : ${lastSetCredentials.password}`;
                try {
                  await navigator.clipboard.writeText(text);
                  setCopiedCreds(true);
                } catch {}
              }}
              className="inline-flex items-center space-x-1 px-2.5 py-1 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] font-bold"
            >
              {copiedCreds ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copiedCreds ? 'Copié' : 'Copier les accès'}</span>
            </button>
            <button
              type="button"
              onClick={() => setLastSetCredentials(null)}
              className="p-1 text-indigo-700 hover:text-indigo-950"
              title="Fermer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Section Équipes d'accompagnement (Responsable) */}
      {isResponsable && (
        <div className="bg-white rounded-[5px] border border-slate-200 p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 flex items-center space-x-2">
              <Users className="w-4 h-4" />
              <span>Équipes d'Accompagnement ({teams.length})</span>
            </h2>
            <span className="text-[11px] text-slate-500">
              1 Chef d'équipe max par équipe · La suspension d'une équipe suspend tous ses membres
            </span>
          </div>

          {teams.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              Aucune équipe créée. Créez d'abord au moins un hôte au profil « Chef d'équipe », puis créez votre première équipe.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {teams.map((t) => {
                const members = hosts.filter(
                  (h) => isHostInTeam(h, t.id, t.name) && h.status === 'active'
                );
                const assignedSoulsCount = souls.filter((s) => s.assignedTeamId === t.id).length;
                return (
                  <div
                    key={t.id}
                    className={`p-4 rounded-[5px] border ${
                      t.status === 'suspended'
                        ? 'bg-slate-50 border-slate-300 opacity-85'
                        : 'bg-white border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{t.name}</h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Chef d'équipe : <strong>{t.leaderName}</strong>
                        </p>
                        {t.leaderPhone && (
                          <p className="text-[11px] font-mono text-slate-500">{t.leaderPhone}</p>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-bold ${
                          t.status === 'active' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {t.status === 'active' ? 'Active' : 'Suspendue'}
                      </span>
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
                      <span>
                        Membres actifs : <strong className="tabular-nums">{members.length}</strong> · Âmes :{' '}
                        <strong className="tabular-nums">{assignedSoulsCount}</strong>
                      </span>
                      <span className="font-mono text-slate-500">
                        Susp: {t.suspensionCount || 0} / Rét: {t.reinstatementCount || 0}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTeamModalError(null);
                          setDetailTeamId(t.id);
                          setMemberToAddId('');
                        }}
                        className="inline-flex items-center space-x-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-950 rounded-[5px] text-xs font-bold"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Détails & Membres</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditTeam(t)}
                        className="inline-flex items-center space-x-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-[5px] text-xs font-bold"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Modifier</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSuspensionReason('');
                          setSuspensionModal({
                            kind: 'team',
                            action: t.status === 'active' ? 'suspend' : 'reinstate',
                            id: t.id,
                            label: t.name,
                          });
                        }}
                        className={`inline-flex items-center space-x-1 px-2 py-1 rounded-[5px] text-xs font-bold ${
                          t.status === 'active'
                            ? 'bg-rose-50 hover:bg-rose-100 text-rose-800'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {t.status === 'active' ? (
                          <>
                            <PauseCircle className="w-3 h-3" />
                            <span>Suspendre</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="w-3 h-3" />
                            <span>Rétablir</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Section Hôtes d'accueil */}
      <div className="bg-white rounded-[5px] border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950">
            Liste des Hôtes d'Accueil ({visibleHosts.length})
          </h2>
          {currentPrincipal && (
            <span className="text-xs text-slate-600">
              1er Responsable actuel :{' '}
              <strong>
                {currentPrincipal.firstNames} {currentPrincipal.lastName}
              </strong>{' '}
              ({currentPrincipal.username})
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 text-slate-800 uppercase font-bold text-[11px] border-b border-slate-300">
              <tr>
                <th className="py-2.5 px-3 border-r border-slate-200">Nom & Prénoms</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Sexe</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Identifiant</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Mot de passe</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Téléphone</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Commune · Quartier</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Profil / Rôle</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Équipe assignée</th>
                <th className="py-2.5 px-3 border-r border-slate-200 text-center">Statut & Compteurs</th>
                <th className="py-2.5 px-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleHosts.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-6 text-center text-slate-500 italic">
                    Aucun hôte d'accueil enregistré dans ce périmètre.
                  </td>
                </tr>
              ) : (
                visibleHosts.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">
                      <div className="font-bold text-slate-900">
                        {h.lastName} {h.firstNames}
                      </div>
                      {h.createdAt && (
                        <div className="text-[10px] text-slate-500">
                          Créé le {formatShortDateFr(h.createdAt)}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap font-medium text-slate-700">
                      {h.gender || '-'}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200 font-mono text-indigo-950 font-semibold">
                      {h.username}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">
                      {sessionPasswords[h.id] ? (
                        <span className="font-mono text-xs font-bold text-indigo-950">
                          {sessionPasswords[h.id]}
                        </span>
                      ) : h.passwordHash && !h.mustSetPassword ? (
                        <span
                          className="text-[11px] font-semibold text-slate-700"
                          title="Mot de passe déjà haché de manière irréversible. Utilisez Modifier pour en définir un nouveau visible."
                        >
                          •••••• (Protégé)
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-amber-800">
                          À définir
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200 font-mono tabular-nums whitespace-nowrap">
                      {h.phone || '-'}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200">
                      {h.commune && h.quartier
                        ? `${h.commune} · ${h.quartier}`
                        : h.location || '-'}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200 font-semibold">
                      <span
                        className={
                          h.role === 'Invité' ? 'text-amber-800' : 'text-slate-900'
                        }
                      >
                        {h.subRole}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200">
                      {h.teamName ? (
                        <span className="font-medium text-slate-800">{h.teamName}</span>
                      ) : (
                        <span className="text-[11px] text-amber-800 font-semibold">
                          Non assignée (Réception bloquée)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200 text-center">
                      <div className="font-bold">
                        <span
                          className={h.status === 'active' ? 'text-emerald-700' : 'text-rose-700'}
                        >
                          {h.status === 'active' ? 'Actif' : 'Suspendu'}
                        </span>
                      </div>
                      {((h.suspensionCount || 0) > 0 || (h.reinstatementCount || 0) > 0) && (
                        <button
                          type="button"
                          onClick={() =>
                            setHistoryModal({
                              title: `${h.firstNames} ${h.lastName}`,
                              suspensionCount: h.suspensionCount || 0,
                              reinstatementCount: h.reinstatementCount || 0,
                              lastSuspendedAt: h.lastSuspendedAt,
                              lastSuspensionReason: h.lastSuspensionReason,
                              lastReinstatedAt: h.lastReinstatedAt,
                              lastReinstatementReason: h.lastReinstatementReason,
                              history: h.suspensionHistory || [],
                            })
                          }
                          className="mt-0.5 inline-flex items-center space-x-1 text-[10px] font-mono text-indigo-900 hover:underline"
                        >
                          <History className="w-2.5 h-2.5" />
                          <span>
                            Susp:{h.suspensionCount || 0} · Rét:{h.reinstatementCount || 0}
                          </span>
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center space-x-1">
                        <button
                          type="button"
                          onClick={() => openEditHost(h)}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-[5px] text-[11px] font-bold"
                        >
                          Modifier
                        </button>
                        {h.subRole !== 'Responsable principal' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSuspensionReason('');
                              setSuspensionModal({
                                kind: 'host',
                                action: h.status === 'active' ? 'suspend' : 'reinstate',
                                id: h.id,
                                label: `${h.firstNames} ${h.lastName}`,
                              });
                            }}
                            className={`px-2 py-1 rounded-[5px] text-[11px] font-bold ${
                              h.status === 'active'
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-800'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {h.status === 'active' ? 'Suspendre' : 'Rétablir'}
                          </button>
                        )}
                        {h.subRole !== 'Responsable principal' &&
                          h.id !== currentHost?.id &&
                          (isResponsable ||
                            (isChefEquipe &&
                              (h.role === 'Accompagnateur' || h.role === 'Invité') &&
                              isHostInTeam(h, currentHost?.teamId, currentHost?.teamName))) && (
                            <button
                              type="button"
                              onClick={() => setHostToDelete(h)}
                              title="Supprimer cet hôte d'accueil"
                              className="inline-flex items-center space-x-1 px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-[5px] text-[11px] font-bold"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Supprimer</span>
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Détails Individuels Équipe + Stats + Membres */}
      {detailTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto backdrop-blur-2xs">
          <div className="bg-white rounded-[5px] max-w-4xl w-full border border-slate-300 shadow-2xl overflow-hidden my-6 max-h-[88vh] flex flex-col">
            <div className="bg-indigo-950 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider">
                  Détails de l'Équipe : {detailTeam.name}
                </h3>
                <p className="text-[11px] text-indigo-200">
                  Chef d'équipe : {detailTeam.leaderName} · Statut :{' '}
                  {detailTeam.status === 'active' ? 'Active' : 'Suspendue'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTeamId(null)}
                className="p-1 text-indigo-200 hover:text-white rounded-[5px]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const members = hosts.filter((h) =>
                isHostInTeam(h, detailTeam.id, detailTeam.name)
              );
              const teamSouls = souls.filter((s) => s.assignedTeamId === detailTeam.id);
              const memberIds = new Set(members.map((m) => m.id));
              const teamReceptions = souls.filter(
                (s) => s.recordedById && memberIds.has(s.recordedById)
              );
              const teamReports = followUps.filter(
                (f) => f.teamId === detailTeam.id && Boolean(f.report?.trim())
              );
              const teamRex = followUps.filter(
                (f) => f.teamId === detailTeam.id && Boolean(f.rex?.trim())
              );

              const availableToAdd = hosts.filter(
                (h) =>
                  h.status === 'active' &&
                  !isHostInTeam(h, detailTeam.id, detailTeam.name) &&
                  !teams.some((t) => t.leaderId === h.id)
              );

              return (
                <div className="p-5 space-y-5 overflow-y-auto text-xs">
                  {teamModalError && (
                    <div className="p-3 bg-rose-50 border border-rose-300 rounded-[5px] text-xs font-semibold text-rose-900">
                      {teamModalError}
                    </div>
                  )}
                  {/* Statistiques globales de l'équipe */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-[5px]">
                      <div className="text-[10px] font-bold uppercase text-slate-500">Membres</div>
                      <div className="text-lg font-extrabold text-slate-900 font-mono">
                        {members.length}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-[5px]">
                      <div className="text-[10px] font-bold uppercase text-slate-500">Âmes assignées</div>
                      <div className="text-lg font-extrabold text-indigo-950 font-mono">
                        {teamSouls.length}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-[5px]">
                      <div className="text-[10px] font-bold uppercase text-slate-500">Réceptions</div>
                      <div className="text-lg font-extrabold text-emerald-800 font-mono">
                        {teamReceptions.length}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-[5px]">
                      <div className="text-[10px] font-bold uppercase text-slate-500">Rapports</div>
                      <div className="text-lg font-extrabold text-slate-900 font-mono">
                        {teamReports.length}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-[5px]">
                      <div className="text-[10px] font-bold uppercase text-slate-500">REX</div>
                      <div className="text-lg font-extrabold text-indigo-900 font-mono">
                        {teamRex.length}
                      </div>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-[5px]">
                      <div className="text-[10px] font-bold uppercase text-slate-500">Suspensions</div>
                      <div className="text-lg font-extrabold text-rose-800 font-mono">
                        {detailTeam.suspensionCount || 0}
                      </div>
                    </div>
                  </div>

                  {/* Historique suspension équipe si présent */}
                  {((detailTeam.suspensionCount || 0) > 0 ||
                    (detailTeam.reinstatementCount || 0) > 0) && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-[5px] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        {detailTeam.lastSuspendedAt && (
                          <div>
                            Dernière suspension : <strong>{detailTeam.lastSuspendedAt}</strong> —{' '}
                            <em>{detailTeam.lastSuspensionReason}</em>
                          </div>
                        )}
                        {detailTeam.lastReinstatedAt && (
                          <div>
                            Dernier rétablissement : <strong>{detailTeam.lastReinstatedAt}</strong>{' '}
                            — <em>{detailTeam.lastReinstatementReason}</em>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setHistoryModal({
                            title: `Équipe ${detailTeam.name}`,
                            suspensionCount: detailTeam.suspensionCount || 0,
                            reinstatementCount: detailTeam.reinstatementCount || 0,
                            lastSuspendedAt: detailTeam.lastSuspendedAt,
                            lastSuspensionReason: detailTeam.lastSuspensionReason,
                            lastReinstatedAt: detailTeam.lastReinstatedAt,
                            lastReinstatementReason: detailTeam.lastReinstatementReason,
                            history: detailTeam.suspensionHistory || [],
                          })
                        }
                        className="px-2.5 py-1 bg-white border border-slate-300 rounded-[5px] font-bold text-indigo-950"
                      >
                        Voir tout l'historique
                      </button>
                    </div>
                  )}

                  {/* Ajouter un membre à l'équipe */}
                  <div className="p-3 bg-indigo-50/50 border border-indigo-200 rounded-[5px] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-bold text-indigo-950">
                      Ajouter un hôte existant à cette équipe :
                    </span>
                    <div className="flex items-center space-x-2">
                      <select
                        value={memberToAddId}
                        onChange={(e) => setMemberToAddId(e.target.value)}
                        className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-[5px] font-semibold"
                      >
                        <option value="">— Choisir un hôte actif —</option>
                        {availableToAdd.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.firstNames} {h.lastName} ({h.subRole}
                            {h.teamName ? ` · Actuel: ${h.teamName}` : ''})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!memberToAddId}
                        onClick={async () => {
                          if (!memberToAddId) return;
                          const candidate = availableToAdd.find((h) => h.id === memberToAddId);
                          const confirmed = await confirm({
                            title: 'Confirmer l’ajout',
                            message: `Ajouter ${candidate ? `${candidate.firstNames} ${candidate.lastName}` : 'cet hôte'} à l’équipe « ${detailTeam.name} » ?`,
                            confirmLabel: 'Ajouter',
                            cancelLabel: 'Annuler',
                          });
                          if (!confirmed) return;
                          setTeamModalError(null);
                          setErrorMsg(null);
                          try {
                            await assignHostToTeam(memberToAddId, detailTeam.id);
                            setMemberToAddId('');
                            setSuccessMsg("Membre ajouté à l'équipe.");
                          } catch (err) {
                            const msg =
                              err instanceof Error
                                ? err.message
                                : "Impossible d'ajouter ce membre.";
                            setTeamModalError(msg);
                          }
                        }}
                        className="px-3 py-1.5 bg-indigo-900 text-white rounded-[5px] font-bold disabled:opacity-40"
                      >
                        Ajouter
                      </button>
                    </div>
                  </div>

                  {/* Liste des membres & statistiques par membre */}
                  <div className="border border-slate-200 rounded-[5px] overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-100 text-slate-800 uppercase font-bold text-[11px] border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3 border-r border-slate-200">Membre</th>
                          <th className="py-2 px-3 border-r border-slate-200">Profil</th>
                          <th className="py-2 px-3 border-r border-slate-200 text-center">Statut</th>
                          <th className="py-2 px-3 border-r border-slate-200 text-center">Âmes</th>
                          <th className="py-2 px-3 border-r border-slate-200 text-center">Réceptions</th>
                          <th className="py-2 px-3 border-r border-slate-200 text-center">Rapports</th>
                          <th className="py-2 px-3 border-r border-slate-200 text-center">REX</th>
                          <th className="py-2 px-3 border-r border-slate-200 text-center">Susp.</th>
                          <th className="py-2 px-3 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {members.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="py-5 text-center text-slate-500 italic">
                              Aucun membre affecté à cette équipe.
                            </td>
                          </tr>
                        ) : (
                          members.map((m) => {
                            const mSouls = souls.filter(
                              (s) => s.assignedAccompagnateurId === m.id
                            ).length;
                            const mRec = souls.filter((s) => s.recordedById === m.id).length;
                            const mRep = followUps.filter(
                              (f) => f.accompagnateurId === m.id && Boolean(f.report?.trim())
                            ).length;
                            const mRex = followUps.filter(
                              (f) => f.accompagnateurId === m.id && Boolean(f.rex?.trim())
                            ).length;
                            const isLeader = detailTeam.leaderId === m.id;

                            return (
                              <tr key={m.id} className="hover:bg-slate-50">
                                <td className="py-2 px-3 border-r border-slate-200 font-bold">
                                  {m.firstNames} {m.lastName}
                                  {isLeader && (
                                    <span className="ml-1.5 text-[10px] text-indigo-900">
                                      (Chef)
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3 border-r border-slate-200">{m.subRole}</td>
                                <td className="py-2 px-3 border-r border-slate-200 text-center font-bold">
                                  <span
                                    className={
                                      m.status === 'active' ? 'text-emerald-700' : 'text-rose-700'
                                    }
                                  >
                                    {m.status === 'active' ? 'Actif' : 'Suspendu'}
                                  </span>
                                </td>
                                <td className="py-2 px-3 border-r border-slate-200 text-center font-mono">
                                  {mSouls}
                                </td>
                                <td className="py-2 px-3 border-r border-slate-200 text-center font-mono">
                                  {mRec}
                                </td>
                                <td className="py-2 px-3 border-r border-slate-200 text-center font-mono">
                                  {mRep}
                                </td>
                                <td className="py-2 px-3 border-r border-slate-200 text-center font-mono">
                                  {mRex}
                                </td>
                                <td className="py-2 px-3 border-r border-slate-200 text-center font-mono">
                                  {m.suspensionCount || 0}
                                </td>
                                <td className="py-2 px-3 text-center">
                                  {!isLeader ? (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const confirmed = await confirm({
                                          title: 'Confirmer le retrait',
                                          message: `Retirer ${m.firstNames} ${m.lastName} de l’équipe « ${detailTeam.name} » ?`,
                                          confirmLabel: 'Retirer',
                                          cancelLabel: 'Annuler',
                                          variant: 'danger',
                                        });
                                        if (!confirmed) return;
                                        setTeamModalError(null);
                                        try {
                                          await assignHostToTeam(m.id, '');
                                          setSuccessMsg(
                                            `${m.firstNames} ${m.lastName} retiré(e) de l'équipe.`
                                          );
                                        } catch (err) {
                                          setTeamModalError(
                                            err instanceof Error
                                              ? err.message
                                              : 'Impossible de retirer ce membre.'
                                          );
                                        }
                                      }}
                                      className="px-2 py-0.5 bg-rose-50 hover:bg-rose-100 text-rose-800 rounded-[5px] text-[11px] font-bold"
                                    >
                                      Retirer
                                    </button>
                                  ) : (
                                    <span className="text-[10px] text-slate-400">Chef</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}

            <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setDetailTeamId(null)}
                className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-[5px] text-xs font-bold"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Créer / Modifier Hôte */}
      {showHostModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto backdrop-blur-2xs">
          <div className="bg-white rounded-[5px] max-w-2xl w-full p-5 border border-slate-300 shadow-xl my-6 max-h-[90vh] overflow-y-auto">
            <h3 className="text-sm font-bold text-slate-900 uppercase mb-3">
              {editingHost
                ? `Modifier : ${editingHost.firstNames} ${editingHost.lastName}`
                : "Créer un Hôte d'Accueil"}
            </h3>

            {hostModalError && (
              <div className="mb-3 p-3 bg-rose-50 border border-rose-300 rounded-[5px] text-xs font-semibold text-rose-900">
                {hostModalError}
              </div>
            )}

            <form onSubmit={handleSaveHost} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Nom <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={hLastName}
                    onChange={(e) => setHLastName(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Prénoms <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={hFirstNames}
                    onChange={(e) => setHFirstNames(toTitleCaseWords(e.target.value))}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Sexe <span className="text-rose-600">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['Masculin', 'Féminin'] as HumanSex[]).map((sx) => (
                      <button
                        key={sx}
                        type="button"
                        onClick={() => setHGender(sx)}
                        className={`py-1.5 rounded-[5px] border font-bold ${
                          hGender === sx
                            ? 'bg-indigo-900 border-indigo-900 text-white'
                            : 'bg-white border-slate-300 text-slate-700'
                        }`}
                      >
                        {sx}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Date de naissance
                  </label>
                  <input
                    type="date"
                    value={hBirthDateIso}
                    onChange={(e) => setHBirthDateIso(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Téléphone (xx xx xx xx xx) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    inputMode="numeric"
                    placeholder="07 00 11 22 33"
                    value={hPhone}
                    onChange={(e) => setHPhone(formatPhone10Digits(e.target.value))}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] font-mono"
                  />
                </div>
              </div>

              {/* Localisation Commune + Quartier/Secteur + GPS */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-[5px]">
                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700 uppercase">
                    Commune <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={hCommuneSelect}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHCommuneSelect(val);
                      if (val !== OTHER_OPTION_LABEL) setHCustomCommune('');
                      const qList = getQuartiers(val);
                      setHQuartierSelect(qList[0] || OTHER_OPTION_LABEL);
                      setHCustomQuartier('');
                    }}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-[5px] font-semibold"
                  >
                    {communes.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  {hCommuneSelect === OTHER_OPTION_LABEL && (
                    <input
                      type="text"
                      required
                      placeholder="Préciser commune..."
                      value={hCustomCommune}
                      onChange={(e) => setHCustomCommune(toTitleCaseWords(e.target.value))}
                      className="w-full px-2.5 py-1.5 bg-white border border-indigo-400 rounded-[5px]"
                    />
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700 uppercase">
                    Quartier / Secteur <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={hQuartierSelect}
                    onChange={(e) => {
                      setHQuartierSelect(e.target.value);
                      if (e.target.value !== OTHER_OPTION_LABEL) setHCustomQuartier('');
                    }}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-[5px] font-semibold"
                  >
                    {getQuartiers(hCommuneSelect).map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                  {hQuartierSelect === OTHER_OPTION_LABEL && (
                    <input
                      type="text"
                      required
                      placeholder="Préciser quartier / secteur..."
                      value={hCustomQuartier}
                      onChange={(e) => setHCustomQuartier(toTitleCaseWords(e.target.value))}
                      className="w-full px-2.5 py-1.5 bg-white border border-indigo-400 rounded-[5px]"
                    />
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1.5">GPS</label>
                  <div className="flex space-x-1">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        placeholder="Lat, Lng"
                        value={hGps}
                        onChange={(e) => setHGps(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-[5px] font-mono"
                      />
                      <MapPin className="w-3 h-3 text-slate-400 absolute right-2 top-2 pointer-events-none" />
                    </div>
                    <button
                      type="button"
                      onClick={handleCaptureHostGps}
                      disabled={locatingGps}
                      className="px-2 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-[5px]"
                      title="Capturer GPS"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Nom d'utilisateur (Connexion) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: pseudo ou prénom.nom"
                    value={hUsername}
                    onChange={(e) => setHUsername(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    {editingHost ? 'Nouveau mot de passe (optionnel)' : 'Mot de passe par défaut *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showHostPassword ? 'text' : 'password'}
                      required={!editingHost}
                      placeholder={editingHost ? 'Laisser vide pour conserver' : 'Minimum 4 caractères'}
                      value={hPassword}
                      onChange={(e) => setHPassword(e.target.value)}
                      className="w-full pl-3 pr-9 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowHostPassword((v) => !v)}
                      title={showHostPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-0.5"
                    >
                      {showHostPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Type d'Hôte d'accueil
                  </label>
                  {editingHost?.subRole === 'Responsable principal' ? (
                    <input
                      type="text"
                      disabled
                      value="Responsable principal"
                      className="w-full px-3 py-1.5 bg-slate-100 border border-slate-300 rounded-[5px] font-bold text-slate-700"
                    />
                  ) : isResponsable ? (
                    <select
                      value={hSubRole}
                      onChange={(e) => setHSubRole(e.target.value as HostSubRole)}
                      className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] font-semibold"
                    >
                      {editingIsInvite ? (
                        <>
                          <option value="Invité">Invité (Réception uniquement)</option>
                          <option value="Accompagnateur">
                            Promouvoir en Accompagnateur
                          </option>
                          <option value="Chef d'équipe" disabled>
                            Chef d'équipe (Non autorisé directement depuis Invité)
                          </option>
                        </>
                      ) : (
                        <>
                          <option value="Accompagnateur">Accompagnateur</option>
                          <option value="Invité">Invité (Réception uniquement)</option>
                          <option value="Chef d'équipe">Chef d'équipe</option>
                          <option
                            value="Responsable adjoint"
                            disabled={Boolean(existingActiveAdjoint)}
                          >
                            Responsable adjoint
                            {existingActiveAdjoint
                              ? ` (Déjà occupé par ${existingActiveAdjoint.firstNames})`
                              : ''}
                          </option>
                        </>
                      )}
                    </select>
                  ) : (
                    <input
                      type="text"
                      disabled
                      value="Accompagnateur"
                      className="w-full px-3 py-1.5 bg-slate-100 border border-slate-300 rounded-[5px] font-bold text-slate-700"
                    />
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Équipe d'accompagnement
                  </label>
                  {isChefEquipe ? (
                    <input
                      type="text"
                      disabled
                      value={currentHost?.teamName || 'Votre équipe'}
                      className="w-full px-3 py-1.5 bg-slate-100 border border-slate-300 rounded-[5px] font-semibold text-slate-700"
                    />
                  ) : (
                    <select
                      value={hTeamId}
                      onChange={(e) => setHTeamId(e.target.value)}
                      className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] font-semibold"
                    >
                      <option value="">— Aucune équipe (Réception bloquée) —</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Date de création <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={hCreationDateIso}
                    onChange={(e) => setHCreationDateIso(e.target.value)}
                    className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowHostModal(false)}
                  className="px-3 py-1.5 bg-slate-200 text-slate-800 rounded-[5px] font-bold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] font-bold"
                >
                  {editingHost ? 'Enregistrer les modifications' : 'Créer le profil'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Suspension / Rétablissement avec Motif obligatoire */}
      {suspensionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-[5px] max-w-md w-full p-5 border border-slate-300 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900 uppercase mb-1">
              {suspensionModal.action === 'suspend' ? 'Suspendre' : 'Rétablir'} :{' '}
              {suspensionModal.label}
            </h3>
            <p className="text-xs text-slate-600 mb-3">
              {suspensionModal.kind === 'team' && suspensionModal.action === 'suspend'
                ? "La suspension de l'équipe rendra immédiatement inactifs tous ses membres actifs."
                : suspensionModal.kind === 'team' && suspensionModal.action === 'reinstate'
                ? "Le rétablissement réactivera l'équipe ainsi que les membres suspendus avec elle."
                : 'Toute action de suspension ou de rétablissement est enregistrée avec date et motif.'}
            </p>

            <form onSubmit={handleConfirmSuspension} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Motif obligatoire <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={suspensionReason}
                  onChange={(e) => setSuspensionReason(e.target.value)}
                  placeholder="Précisez la raison..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px]"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSuspensionModal(null)}
                  className="px-3 py-1.5 bg-slate-200 text-slate-800 rounded-[5px] font-bold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className={`px-4 py-1.5 text-white rounded-[5px] font-bold ${
                    suspensionModal.action === 'suspend'
                      ? 'bg-rose-700 hover:bg-rose-800'
                      : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  Confirmer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Historique Suspensions & Rétablissements */}
      {historyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-[5px] max-w-lg w-full border border-slate-300 shadow-2xl overflow-hidden">
            <div className="bg-indigo-950 text-white px-5 py-3 flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wider">
                Historique — {historyModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setHistoryModal(null)}
                className="p-1 text-indigo-200 hover:text-white rounded-[5px]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[70vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-[5px]">
                  Suspensions : <strong className="font-mono">{historyModal.suspensionCount}</strong>
                </div>
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-[5px]">
                  Rétablissements :{' '}
                  <strong className="font-mono">{historyModal.reinstatementCount}</strong>
                </div>
              </div>

              {historyModal.history.length === 0 ? (
                <p className="text-slate-500 italic">Aucun événement consigné.</p>
              ) : (
                <div className="space-y-2">
                  {[...historyModal.history].reverse().map((item, idx) => (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-[5px] border ${
                        item.action === 'suspended'
                          ? 'bg-rose-50/60 border-rose-200'
                          : 'bg-emerald-50/60 border-emerald-200'
                      }`}
                    >
                      <div className="flex justify-between font-bold">
                        <span>
                          {item.action === 'suspended' ? 'Suspension' : 'Rétablissement'}
                        </span>
                        <span className="font-mono text-[11px]">{item.dateLong}</span>
                      </div>
                      <div className="mt-1 text-slate-700">{item.reason}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Par : {item.byName}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setHistoryModal(null)}
                className="px-4 py-1.5 bg-slate-200 text-slate-800 rounded-[5px] text-xs font-bold"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Suppression Hôte d'accueil */}
      {hostToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-[5px] max-w-sm w-full p-5 border border-slate-300 shadow-xl text-xs">
            <h3 className="text-sm font-bold text-slate-900 text-center mb-1">
              Supprimer cet hôte d'accueil ?
            </h3>
            <p className="text-slate-600 text-center mb-4">
              Confirmez-vous la suppression définitive de{' '}
              <strong>
                {hostToDelete.firstNames} {hostToDelete.lastName}
              </strong>{' '}
              ({hostToDelete.subRole}) ?
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setHostToDelete(null)}
                className="py-1.5 px-3 bg-slate-200 text-slate-800 rounded-[5px] font-bold"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleDeleteHostConfirm}
                className="py-1.5 px-3 bg-rose-700 hover:bg-rose-800 text-white rounded-[5px] font-bold"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Créer / Modifier Équipe */}
      {showTeamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-[5px] max-w-md w-full p-5 border border-slate-300 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900 uppercase mb-3">
              {editingTeam ? `Modifier l'équipe : ${editingTeam.name}` : "Nouvelle Équipe d'Accompagnement"}
            </h3>

            {teamModalError && (
              <div className="mb-3 p-3 bg-rose-50 border border-rose-300 rounded-[5px] text-xs font-semibold text-rose-900">
                {teamModalError}
              </div>
            )}

            <form onSubmit={handleSaveTeam} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Nom de l'équipe <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Équipe Néhémie"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Chef d'équipe <span className="text-rose-600">*</span>
                </label>
                <select
                  required
                  value={teamLeaderId}
                  onChange={(e) => setTeamLeaderId(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] font-semibold"
                >
                  {eligibleChefs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.firstNames} {c.lastName} · {c.subRole} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowTeamModal(false)}
                  className="px-3 py-1.5 bg-slate-200 text-slate-800 rounded-[5px] font-bold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] font-bold"
                >
                  {editingTeam ? 'Mettre à jour' : "Créer l'équipe"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Passation d'autorité 1er Responsable */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-[5px] max-w-md w-full p-5 border border-slate-300 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900 uppercase mb-2">
              Léguer l'autorité de 1er Responsable
            </h3>
            <p className="text-xs text-slate-600 mb-3">
              Vous pouvez soit modifier directement le nom et l'identifiant du Responsable principal dans le tableau, soit transférer ce rôle à un autre hôte actif ci-dessous.
            </p>

            <form onSubmit={handleTransferAuthority} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Nouveau Responsable principal <span className="text-rose-600">*</span>
                </label>
                <select
                  required
                  value={transferTargetId}
                  onChange={(e) => setTransferTargetId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] font-semibold"
                >
                  <option value="">— Sélectionner un hôte actif —</option>
                  {hosts
                    .filter(
                      (h) =>
                        h.status === 'active' &&
                        h.subRole !== 'Responsable principal' &&
                        h.role !== 'Invité'
                    )
                    .map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.firstNames} {h.lastName} ({h.subRole} · {h.username})
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="px-3 py-1.5 bg-slate-200 text-slate-800 rounded-[5px] font-bold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] font-bold"
                >
                  Confirmer la passation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
