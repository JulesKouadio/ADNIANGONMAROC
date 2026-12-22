import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  TableProperties,
  ClipboardList,
  BookOpen,
  FileSpreadsheet,
  Users,
  BarChart3,
  LogOut,
  Menu,
  X,
  Bell,
  KeyRound,
  CheckCircle2,
  AlarmClock,
  Trash2,
} from 'lucide-react';
import { useChurch } from '../context/ChurchContext';
import { useConfirm } from '../context/ConfirmContext';
import { computeAutomatedAlerts, isCustomAlertVisibleForHost } from '../utils/alerts';
import { formatDateFr } from '../utils/date';

export type AppTab =
  | 'register'
  | 'souls'
  | 'followup'
  | 'rex'
  | 'reports'
  | 'teams'
  | 'stats';

interface NavbarProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  onOpenFollowUpSoul?: (soulId: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  onOpenFollowUpSoul,
}) => {
  const {
    currentHost,
    logout,
    souls,
    followUps,
    alerts,
    changeOwnPassword,
    toggleCustomAlertDone,
    deleteCustomAlert,
  } = useChurch();
  const confirm = useConfirm();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showAlertsModal, setShowAlertsModal] = useState(false);

  // Change password state
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);
  const [pwSaving, setPwSaving] = useState(false);

  if (!currentHost) return null;

  const isInvite = currentHost.role === 'Invité';
  const canManageTeamsOrHosts =
    currentHost.role === 'Responsable' || currentHost.role === "Chef d'équipe";

  const automatedAlerts = useMemo(
    () => computeAutomatedAlerts(souls, followUps, currentHost),
    [souls, followUps, currentHost]
  );

  const visibleCustomAlerts = useMemo(
    () =>
      alerts.filter((a) => isCustomAlertVisibleForHost(a, currentHost, souls)),
    [alerts, currentHost, souls]
  );

  const pendingCustomCount = visibleCustomAlerts.filter((a) => !a.isDone).length;
  const totalAlertsCount = automatedAlerts.length + pendingCustomCount;

  const navItems: { id: AppTab; label: string; icon: React.ReactNode; visible: boolean }[] = [
    {
      id: 'register',
      label: 'Recevoir',
      icon: <UserPlus className="w-3.5 h-3.5" />,
      visible: true,
    },
    {
      id: 'souls',
      label: `Âmes (${souls.length})`,
      icon: <TableProperties className="w-3.5 h-3.5" />,
      visible: true,
    },
    {
      id: 'followup',
      label: 'Suivi & Synthèse',
      icon: <ClipboardList className="w-3.5 h-3.5" />,
      visible: !isInvite,
    },
    {
      id: 'rex',
      label: 'REX',
      icon: <BookOpen className="w-3.5 h-3.5" />,
      visible: true,
    },
    {
      id: 'reports',
      label: 'Rapports',
      icon: <FileSpreadsheet className="w-3.5 h-3.5" />,
      visible: !isInvite,
    },
    {
      id: 'teams',
      label: 'Équipes & Hôtes',
      icon: <Users className="w-3.5 h-3.5" />,
      visible: canManageTeamsOrHosts,
    },
    {
      id: 'stats',
      label: 'Statistiques',
      icon: <BarChart3 className="w-3.5 h-3.5" />,
      visible: true,
    },
  ];

  const handleSelect = (tab: AppTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (newPw.trim().length < 4) {
      setPwError('Le nouveau mot de passe doit contenir au moins 4 caractères.');
      return;
    }
    if (newPw !== confirmPw) {
      setPwError('La confirmation du nouveau mot de passe ne correspond pas.');
      return;
    }
    const confirmed = await confirm({
      title: 'Confirmer la modification',
      message: 'Voulez-vous enregistrer votre nouveau mot de passe ?',
      confirmLabel: 'Enregistrer',
      cancelLabel: 'Annuler',
    });
    if (!confirmed) return;
    setPwSaving(true);
    try {
      await changeOwnPassword(curPw, newPw);
      setPwSuccess('Mot de passe mis à jour avec succès.');
      setCurPw('');
      setNewPw('');
      setConfirmPw('');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Erreur lors du changement.');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-2xs print:hidden">
        <div className="max-w-[98%] mx-auto px-3 sm:px-6">
          <div className="flex items-center justify-between h-14 gap-3">
            {/* Zone 1: Brand wordmark */}
            <button
              type="button"
              onClick={() => handleSelect('souls')}
              className="text-left whitespace-nowrap shrink-0"
            >
              <span className="font-bold text-sm sm:text-base text-indigo-950 tracking-tight">
                ENREGISTREMENT & SUIVI
              </span>
            </button>

            {/* Zone 2: Desktop Navigation */}
            <nav className="hidden lg:flex items-center space-x-1 bg-slate-100 p-1 rounded-[5px] border border-slate-200 overflow-x-auto">
              {navItems
                .filter((item) => item.visible)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-[5px] text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                      activeTab === item.id
                        ? 'bg-indigo-900 text-white shadow-2xs'
                        : 'text-slate-700 hover:text-slate-900 hover:bg-white'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
            </nav>

            {/* Zone 3: Alerts, Profile, Logout */}
            <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
              {!isInvite && (
                <button
                  type="button"
                  onClick={() => setShowAlertsModal(true)}
                  title="Alertes de relance & alarmes"
                  className={`relative flex items-center space-x-1 px-2.5 py-1.5 text-xs font-bold rounded-[5px] border transition-colors ${
                    totalAlertsCount > 0
                      ? 'bg-amber-50 border-amber-300 text-amber-950 hover:bg-amber-100'
                      : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Alertes</span>
                  {totalAlertsCount > 0 && (
                    <span className="px-1.5 py-0.2 bg-rose-700 text-white rounded-[3px] text-[10px] font-mono tabular-nums">
                      {totalAlertsCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setPwError(null);
                  setPwSuccess(null);
                  setShowProfileModal(true);
                }}
                title="Mon profil & mot de passe"
                className="hidden sm:flex items-center space-x-2 px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-[5px] text-right leading-tight"
              >
                <div className="flex flex-col items-end">
                  <span className="text-xs font-bold text-slate-900 whitespace-nowrap">
                    {currentHost.firstNames} {currentHost.lastName}
                  </span>
                  <span className="text-[11px] text-slate-500 whitespace-nowrap">
                    {currentHost.subRole}
                    {currentHost.teamName ? ` · ${currentHost.teamName}` : ''}
                  </span>
                </div>
                <KeyRound className="w-3.5 h-3.5 text-indigo-900 shrink-0" />
              </button>

              <button
                type="button"
                onClick={logout}
                title="Se déconnecter"
                className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-[5px] transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Déconnexion</span>
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="lg:hidden p-1.5 text-slate-700 bg-slate-100 border border-slate-300 rounded-[5px]"
                aria-label="Menu"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Mobile Drawer */}
          {mobileMenuOpen && (
            <div className="lg:hidden pb-3 pt-2 border-t border-slate-200 space-y-2">
              <div className="sm:hidden px-1 pb-2 border-b border-slate-100 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-slate-900">
                    {currentHost.firstNames} {currentHost.lastName}
                  </span>
                  <span className="text-slate-500"> · {currentHost.subRole}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowProfileModal(true);
                  }}
                  className="text-indigo-900 font-bold underline"
                >
                  Mot de passe
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {navItems
                  .filter((item) => item.visible)
                  .map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      className={`flex items-center space-x-1.5 px-3 py-2 rounded-[5px] text-xs font-bold transition-colors ${
                        activeTab === item.id
                          ? 'bg-indigo-900 text-white'
                          : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                      }`}
                    >
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Modal Mon Profil & Changement de mot de passe */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-[5px] max-w-md w-full border border-slate-300 shadow-2xl overflow-hidden">
            <div className="bg-indigo-950 text-white px-5 py-3.5 flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wider">
                Mon Espace Personnel
              </h2>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1 text-indigo-200 hover:text-white rounded-[5px]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-[5px] p-3 space-y-1">
                <div>
                  Identité :{' '}
                  <strong className="text-slate-900">
                    {currentHost.firstNames} {currentHost.lastName}
                  </strong>
                </div>
                <div>
                  Nom d'utilisateur : <strong className="font-mono">{currentHost.username}</strong>
                </div>
                <div>
                  Profil : <strong>{currentHost.subRole}</strong>
                </div>
                <div>
                  Équipe assignée :{' '}
                  <strong>{currentHost.teamName || 'Aucune équipe assignée'}</strong>
                </div>
                <div>
                  Téléphone : <strong className="font-mono">{currentHost.phone}</strong>
                </div>
                {(currentHost.commune || currentHost.quartier) && (
                  <div>
                    Localisation :{' '}
                    <strong>
                      {currentHost.commune} · {currentHost.quartier}
                    </strong>
                  </div>
                )}
              </div>

              <form onSubmit={handleChangePasswordSubmit} className="space-y-3 border-t border-slate-200 pt-3">
                <h3 className="font-bold uppercase text-indigo-950 flex items-center space-x-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Modifier mon mot de passe</span>
                </h3>

                {pwError && (
                  <div className="p-2.5 bg-rose-50 border border-rose-300 rounded-[5px] font-semibold text-rose-900">
                    {pwError}
                  </div>
                )}
                {pwSuccess && (
                  <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-[5px] font-semibold text-emerald-900 flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    <span>{pwSuccess}</span>
                  </div>
                )}

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Mot de passe actuel <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 uppercase mb-1">
                      Nouveau mot de passe <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="password"
                      required
                      value={newPw}
                      onChange={(e) => setNewPw(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 uppercase mb-1">
                      Confirmer <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="password"
                      required
                      value={confirmPw}
                      onChange={(e) => setConfirmPw(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px]"
                    />
                  </div>
                </div>

                <div className="flex justify-end space-x-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowProfileModal(false)}
                    className="px-3 py-1.5 bg-slate-200 text-slate-800 rounded-[5px] font-bold"
                  >
                    Fermer
                  </button>
                  <button
                    type="submit"
                    disabled={pwSaving}
                    className="px-4 py-1.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] font-bold disabled:opacity-50"
                  >
                    {pwSaving ? 'Enregistrement...' : 'Enregistrer'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Modal Centre d'Alertes & Alarmes */}
      {showAlertsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-[5px] max-w-2xl w-full border border-slate-300 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="bg-indigo-950 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2">
                <Bell className="w-4 h-4" />
                <h2 className="text-sm font-bold uppercase tracking-wider">
                  Alertes de Relance & Alarmes Libres ({totalAlertsCount})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAlertsModal(false)}
                className="p-1 text-indigo-200 hover:text-white rounded-[5px]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              {/* Alertes automatiques */}
              <div>
                <h3 className="font-bold uppercase text-indigo-950 border-b border-slate-200 pb-1.5 mb-2.5">
                  Alertes automatiques de relance ({automatedAlerts.length})
                </h3>
                {automatedAlerts.length === 0 ? (
                  <p className="text-slate-500 italic">
                    Aucune alerte automatique active dans votre périmètre pour aujourd'hui.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {automatedAlerts.map((al) => (
                      <div
                        key={al.id}
                        className={`p-3 rounded-[5px] border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                          al.severity === 'high'
                            ? 'bg-rose-50 border-rose-200 text-rose-950'
                            : 'bg-amber-50 border-amber-200 text-amber-950'
                        }`}
                      >
                        <div>
                          <div className="font-bold">
                            {al.title} — {al.soulName}{' '}
                            <span className="font-mono font-normal">({al.soulPhone})</span>
                          </div>
                          <div className="mt-0.5 text-[11px]">{al.detail}</div>
                          {al.accompagnateurName && (
                            <div className="text-[11px] text-slate-600 mt-0.5">
                              Accompagnateur : <strong>{al.accompagnateurName}</strong>
                            </div>
                          )}
                        </div>
                        {onOpenFollowUpSoul && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowAlertsModal(false);
                              onOpenFollowUpSoul(al.soulId);
                            }}
                            className="px-2.5 py-1.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] font-bold shrink-0"
                          >
                            Ouvrir suivi
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Alertes libres (Alarmes) */}
              <div>
                <h3 className="font-bold uppercase text-indigo-950 border-b border-slate-200 pb-1.5 mb-2.5 flex items-center space-x-1.5">
                  <AlarmClock className="w-3.5 h-3.5" />
                  <span>Alarmes / Alertes libres ({visibleCustomAlerts.length})</span>
                </h3>
                {visibleCustomAlerts.length === 0 ? (
                  <p className="text-slate-500 italic">
                    Aucune alerte libre programmée. Vous pouvez en créer depuis l'onglet « Suivi & Synthèse ».
                  </p>
                ) : (
                  <div className="space-y-2">
                    {visibleCustomAlerts.map((ca) => (
                      <div
                        key={ca.id}
                        className={`p-3 rounded-[5px] border flex items-center justify-between gap-2 ${
                          ca.isDone
                            ? 'bg-slate-50 border-slate-200 opacity-70'
                            : 'bg-indigo-50/60 border-indigo-200'
                        }`}
                      >
                        <div>
                          <div className={`font-bold ${ca.isDone ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                            {ca.title} — {ca.soulName}
                          </div>
                          <div className="text-[11px] font-mono text-indigo-900 mt-0.5">
                            Échéance : {formatDateFr(ca.dueDateIso)} à {ca.dueTime} · Par {ca.hostName}
                          </div>
                        </div>
                        <div className="flex items-center space-x-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              const confirmed = await confirm({
                                title: ca.isDone ? 'Confirmer la réouverture' : 'Confirmer la mise à jour',
                                message: ca.isDone
                                  ? `Rouvrir l’alerte « ${ca.title} — ${ca.soulName} » ?`
                                  : `Marquer l’alerte « ${ca.title} — ${ca.soulName} » comme faite ?`,
                                confirmLabel: 'Confirmer',
                                cancelLabel: 'Annuler',
                                variant: ca.isDone ? 'primary' : 'success',
                              });
                              if (!confirmed) return;
                              await toggleCustomAlertDone(ca.id);
                            }}
                            className={`px-2 py-1 rounded-[5px] font-bold ${
                              ca.isDone
                                ? 'bg-slate-200 text-slate-700'
                                : 'bg-emerald-700 text-white hover:bg-emerald-800'
                            }`}
                          >
                            {ca.isDone ? 'Rouvrir' : 'Fait'}
                          </button>
                          {onOpenFollowUpSoul && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowAlertsModal(false);
                                onOpenFollowUpSoul(ca.soulId);
                              }}
                              className="px-2 py-1 bg-indigo-900 text-white rounded-[5px] font-bold"
                            >
                              Voir
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              const confirmed = await confirm({
                                title: 'Confirmer la suppression',
                                message: `Supprimer définitivement l’alerte « ${ca.title} — ${ca.soulName} » ?`,
                                confirmLabel: 'Supprimer',
                                cancelLabel: 'Annuler',
                                variant: 'danger',
                              });
                              if (!confirmed) return;
                              await deleteCustomAlert(ca.id);
                            }}
                            className="p-1 text-slate-400 hover:text-rose-700"
                            title="Supprimer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-slate-50 px-5 py-3 border-t border-slate-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setShowAlertsModal(false)}
                className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-[5px] text-xs font-bold"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
