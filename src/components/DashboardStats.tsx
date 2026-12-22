import React, { useMemo, useState } from 'react';
import { useChurch } from '../context/ChurchContext';
import {
  AGE_BRACKETS,
  ASSEMBLEE_DEPARTMENTS,
  DISCIPLESHIP_QUALITIES,
  frequencyToMonthlyScore,
  getAgeBracketLabel,
  MONTHS_FR,
  WELCOME_CONTEXT_OPTIONS,
} from '../data/churchConstants';
import { computeAgeFromDate, isMonthlyReportLate } from '../utils/date';
import { canViewIndividualHostStats } from '../utils/statisticsAccess';

export const DashboardStats: React.FC = () => {
  const { currentHost, hosts, souls, teams, followUps } = useChurch();
  const [viewMode, setViewMode] = useState<'global' | 'team' | 'individual'>('global');
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [selectedHostId, setSelectedHostId] = useState('');
  const [trendYear, setTrendYear] = useState<string>(String(new Date().getFullYear()));
  const availableIndividualHosts = useMemo(() => {
    if (!currentHost) return [];
    const allHosts = hosts.some((host) => host.id === currentHost.id)
      ? hosts
      : [currentHost, ...hosts];
    return allHosts
      .filter((host) => {
        if (host.status !== 'active') return false;
        if (canViewIndividualHostStats(currentHost, host)) return true;
        // Rétrocompatibilité si un ancien hôte Invité/Accompagnateur n'a que teamName sans teamId
        return (
          currentHost.role === "Chef d'équipe" &&
          (host.role === 'Accompagnateur' || host.role === 'Invité') &&
          !host.teamId &&
          Boolean(currentHost.teamName) &&
          (host.teamName || '').trim().toLowerCase() ===
            (currentHost.teamName || '').trim().toLowerCase()
        );
      })
      .sort((a, b) =>
        `${a.lastName} ${a.firstNames}`.localeCompare(`${b.lastName} ${b.firstNames}`)
      );
  }, [currentHost, hosts]);

  const selectedTeam =
    teams.find((team) => team.id === selectedTeamId) ||
    teams.find((team) => team.id === currentHost?.teamId) ||
    teams[0];
  const selectedHost =
    availableIndividualHosts.find((host) => host.id === selectedHostId) ||
    availableIndividualHosts.find((host) => host.id === currentHost?.id) ||
    availableIndividualHosts[0];

  const statsSouls = useMemo(() => {
    if (viewMode === 'team') {
      if (!selectedTeam) return [];
      const targetName = selectedTeam.name.trim().toLowerCase();
      return souls.filter(
        (soul) =>
          soul.assignedTeamId === selectedTeam.id ||
          (!soul.assignedTeamId &&
            (soul.assignedTeamName || '').trim().toLowerCase() === targetName)
      );
    }
    if (viewMode === 'individual') {
      return selectedHost
        ? souls.filter(
            (soul) =>
              soul.recordedById === selectedHost.id ||
              soul.assignedAccompagnateurId === selectedHost.id
          )
        : [];
    }
    return souls;
  }, [souls, viewMode, selectedTeam, selectedHost]);

  const statsFollowUps = useMemo(() => {
    if (viewMode === 'team') {
      if (!selectedTeam) return [];
      const targetName = selectedTeam.name.trim().toLowerCase();
      return followUps.filter(
        (entry) =>
          entry.teamId === selectedTeam.id ||
          (!entry.teamId && (entry.teamName || '').trim().toLowerCase() === targetName)
      );
    }
    if (viewMode === 'individual') {
      return selectedHost
        ? followUps.filter((entry) => entry.accompagnateurId === selectedHost.id)
        : [];
    }
    return followUps;
  }, [followUps, viewMode, selectedTeam, selectedHost]);

  const trendYears = useMemo(() => {
    const years = new Set(statsFollowUps.map((entry) => entry.year));
    years.add(new Date().getFullYear());
    return Array.from(years).sort((a, b) => b - a);
  }, [statsFollowUps]);
  const monthlyTrends = useMemo(
    () =>
      MONTHS_FR.map((month) => {
        const entries = statsFollowUps.filter(
          (entry) =>
            entry.month === month.value &&
            (trendYear === 'ALL' || entry.year === Number(trendYear))
        );
        if (entries.length === 0) {
          return { label: month.short, entryCount: 0, averagePlef: null, averageFrequency: null };
        }
        return {
          label: month.short,
          entryCount: entries.length,
          averagePlef:
            entries.reduce(
              (total, entry) =>
                total + entry.plefP + entry.plefL + entry.plefE + entry.plefF,
              0
            ) / entries.length,
          averageFrequency:
            entries.reduce(
              (total, entry) => total + frequencyToMonthlyScore(entry.contactFrequency),
              0
            ) / entries.length,
        };
      }),
    [statsFollowUps, trendYear]
  );

  const total = statsSouls.length;
  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

  // Modes & États
  const expressCount = statsSouls.filter((s) => s.accueilMode === 'express').length;
  const longCount = statsSouls.filter((s) => s.accueilMode === 'long').length;
  const openCount = statsSouls.filter((s) => s.followUpState === 'ouvert').length;
  const waitingCount = statsSouls.filter((s) => s.followUpState === 'en_attente_decision').length;
  const closedCount = statsSouls.filter((s) => s.followUpState === 'ferme').length;

  // Vie spirituelle
  const christianCount = statsSouls.filter((s) => s.isChristian).length;
  const memberCount = statsSouls.filter((s) => s.isAssemblyMember).length;
  const baptizedInitialCount = statsSouls.filter((s) => s.isBaptized).length;

  // Discipolat
  const basicValidated = statsSouls.filter((s) => s.discipolat?.basicCourse === 'Validé').length;
  const catechismValidated = statsSouls.filter((s) => s.discipolat?.catechism === 'Validé').length;
  const discBaptizedValid = statsSouls.filter(
    (s) => s.discipolat?.isBaptized && s.discipolat?.baptismValidity === 'Valide'
  ).length;
  const integratedDept = statsSouls.filter((s) => Boolean(s.discipolat?.department)).length;

  // Rapports & Délais
  const totalMonthlyEntries = statsFollowUps.length;
  const lateReportsCount = statsFollowUps.filter((f) =>
    isMonthlyReportLate(f.year, f.month, f.report, f.reportSubmittedAt || f.reportUpdatedAt)
  ).length;
  const onTimeReportsCount = totalMonthlyEntries - lateReportsCount;

  // Moyenne PLEF globale
  const avgPlef =
    totalMonthlyEntries > 0
      ? (
          statsFollowUps.reduce((acc, f) => acc + f.plefP + f.plefL + f.plefE + f.plefF, 0) /
          totalMonthlyEntries
        ).toFixed(1)
      : '0.0';

  // Communes distribution
  const communeCounts = statsSouls.reduce<Record<string, number>>((acc, s) => {
    const key = s.commune || 'Non précisée';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const sortedCommunes = Object.entries(communeCounts).sort((a, b) => b[1] - a[1]);
  const teamsToDisplay =
    viewMode === 'team' ? (selectedTeam ? [selectedTeam] : []) : teams;
  const scopeDescription =
    viewMode === 'team'
      ? `Synthèse de l’équipe ${selectedTeam?.name || 'non sélectionnée'}.`
      : viewMode === 'individual'
        ? `Synthèse individuelle de ${selectedHost ? `${selectedHost.firstNames} ${selectedHost.lastName}` : 'l’hôte non sélectionné'}.`
        : 'Synthèse globale de toutes les équipes et de tous les hôtes.';

  return (
    <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8 space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          Statistiques Chiffrées d'Enregistrement et de Suivi
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          {scopeDescription}
        </p>
      </div>

      <div className="bg-white p-4 rounded-[5px] border border-slate-300 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
            Niveau de synthèse
          </label>
          <select
            aria-label="Niveau de synthèse"
            value={viewMode}
            onChange={(event) =>
              setViewMode(event.target.value as 'global' | 'team' | 'individual')
            }
            className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-semibold"
          >
            <option value="global">Vue globale</option>
            <option value="team">Vue d’équipe</option>
            <option value="individual">Vue individuelle</option>
          </select>
        </div>
        {viewMode === 'team' && (
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Équipe
            </label>
            <select
              aria-label="Équipe à synthétiser"
              value={selectedTeam?.id || ''}
              onChange={(event) => setSelectedTeamId(event.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-semibold"
              disabled={teams.length === 0}
            >
              {teams.length === 0 ? (
                <option value="">Aucune équipe disponible</option>
              ) : (
                teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))
              )}
            </select>
          </div>
        )}
        {viewMode === 'individual' && (
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Hôte d’accueil
            </label>
            <select
              aria-label="Hôte pour la synthèse individuelle"
              value={selectedHost?.id || ''}
              onChange={(event) => setSelectedHostId(event.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-semibold"
              disabled={availableIndividualHosts.length === 0}
            >
              {availableIndividualHosts.map((host) => (
                <option key={host.id} value={host.id}>
                  {host.firstNames} {host.lastName} · {host.subRole}
                  {host.teamName ? ` · ${host.teamName}` : ''}
                </option>
              ))}
            </select>
            {availableIndividualHosts.length === 0 && (
              <p className="text-[11px] text-slate-500 mt-1">
                Aucun hôte individuel accessible pour votre profil.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Primary numeric KPI grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white p-4 rounded-[5px] border border-slate-300">
          <div className="text-[11px] font-bold uppercase text-slate-500">Total Âmes</div>
          <div className="text-2xl font-extrabold text-slate-900 font-mono tabular-nums mt-1">
            {total}
          </div>
        </div>
        <div className="bg-white p-4 rounded-[5px] border border-slate-300">
          <div className="text-[11px] font-bold uppercase text-slate-500">Accueil Express</div>
          <div className="text-2xl font-extrabold text-amber-800 font-mono tabular-nums mt-1">
            {expressCount} <span className="text-xs font-bold">({pct(expressCount)}%)</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-[5px] border border-slate-300">
          <div className="text-[11px] font-bold uppercase text-slate-500">Accueil Long</div>
          <div className="text-2xl font-extrabold text-indigo-950 font-mono tabular-nums mt-1">
            {longCount} <span className="text-xs font-bold">({pct(longCount)}%)</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-[5px] border border-slate-300">
          <div className="text-[11px] font-bold uppercase text-slate-500">Suivis Ouverts</div>
          <div className="text-2xl font-extrabold text-emerald-800 font-mono tabular-nums mt-1">
            {openCount}
          </div>
        </div>
        <div className="bg-white p-4 rounded-[5px] border border-slate-300">
          <div className="text-[11px] font-bold uppercase text-slate-500">En Attente</div>
          <div className="text-2xl font-extrabold text-slate-700 font-mono tabular-nums mt-1">
            {waitingCount}
          </div>
        </div>
        <div className="bg-white p-4 rounded-[5px] border border-slate-300">
          <div className="text-[11px] font-bold uppercase text-slate-500">Suivis Fermés</div>
          <div className="text-2xl font-extrabold text-rose-800 font-mono tabular-nums mt-1">
            {closedCount}
          </div>
        </div>
      </div>

      <section className="bg-white p-5 rounded-[5px] border border-slate-300 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950">
              {viewMode === 'global'
                ? 'Courbes globales de suivi'
                : viewMode === 'team'
                  ? `Courbes de l’équipe ${selectedTeam?.name || ''}`
                  : `Courbes individuelles — ${selectedHost ? `${selectedHost.firstNames} ${selectedHost.lastName}` : ''}`}
            </h2>
            <p className="text-[11px] text-slate-500 mt-1">
              Tendances agrégées par mois selon le niveau de synthèse sélectionné.
            </p>
          </div>
          <select
            aria-label="Année des courbes de suivi"
            value={trendYear}
            onChange={(event) => setTrendYear(event.target.value)}
            className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-semibold"
          >
            <option value="ALL">Toutes les années</option>
            {trendYears.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <AggregateLineChart
            title="PLEF moyen (/20)"
            points={monthlyTrends.map((month) => ({ label: month.label, value: month.averagePlef }))}
            max={20}
            color="#312e81"
          />
          <AggregateLineChart
            title="Fréquence moyenne (contacts/mois)"
            points={monthlyTrends.map((month) => ({
              label: month.label,
              value: month.averageFrequency,
            }))}
            max={12}
            color="#047857"
          />
        </div>
      </section>

      {/* Second row: Contexte d'accueil, Contexte d'arrivée, Qualités Discipolat, Validation & PLEF */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Contexte d'accueil */}
        <div className="bg-white p-5 rounded-[5px] border border-slate-300 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2">
            Par Contexte d'Accueil
          </h2>
          <div className="space-y-2 text-xs">
            {WELCOME_CONTEXT_OPTIONS.map((ctx) => {
              const count = statsSouls.filter((s) => s.welcomeContextType === ctx).length;
              return (
                <div key={ctx} className="flex items-center justify-between">
                  <span className="text-slate-700 font-medium">{ctx}</span>
                  <span className="font-mono font-bold tabular-nums text-slate-900">
                    {count} ({pct(count)}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Contexte d'arrivée (carte dédiée) */}
        <div className="bg-white p-5 rounded-[5px] border border-slate-300 space-y-3">

          {(() => {
            const arrivalCategories: {
              key: 'Librement' | 'Membre' | 'Invitation';
              label: string;
              barClass: string;
              subOptions?: string[];
            }[] = [
              { key: 'Librement', label: 'Librement', barClass: 'bg-emerald-600' },
              {
                key: 'Membre',
                label: 'Par un membre',
                barClass: 'bg-indigo-700',
                subOptions: ['Recommandation', 'Sans recommandation'],
              },
              {
                key: 'Invitation',
                label: 'Sur invitation',
                barClass: 'bg-amber-600',
                subOptions: ['Annonce', 'Membre'],
              },
            ];
            const specifiedTotal = statsSouls.filter(
              (s) =>
                s.arrivalContext === 'Librement' ||
                s.arrivalContext === 'Membre' ||
                s.arrivalContext === 'Invitation'
            ).length;
            const unspecifiedCount = total - specifiedTotal;
            const arrivalPct = (n: number) =>
              specifiedTotal > 0 ? Math.round((n / specifiedTotal) * 100) : 0;

            return (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950">
                    Par Contexte d'Arrivée
                  </h2>
                  <span className="text-[10px] font-semibold text-slate-500 shrink-0">
                    {specifiedTotal} / {total}
                  </span>
                </div>
                <div className="space-y-2.5 text-xs">
                  {arrivalCategories.map((cat) => {
                    const matching = statsSouls.filter((s) => s.arrivalContext === cat.key);
                    const count = matching.length;
                    const share = arrivalPct(count);
                    return (
                      <div key={cat.key} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-700 font-medium">{cat.label}</span>
                          <span className="font-mono font-bold tabular-nums text-slate-900">
                            {count} ({share}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${cat.barClass} rounded-full`}
                            style={{ width: `${share}%` }}
                          />
                        </div>
                        {cat.subOptions && count > 0 && (
                          <div className="pl-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-500">
                            {cat.subOptions.map((sub) => {
                              const subCount = matching.filter(
                                (s) => (s.arrivalSubContext || '') === sub
                              ).length;
                              return (
                                <span key={sub}>
                                  {sub} : <strong className="font-mono text-slate-700">{subCount}</strong>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {unspecifiedCount > 0 && (
                    <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[11px] text-slate-500">
                      <span>Non précisé (Express / ancien)</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {unspecifiedCount} ({pct(unspecifiedCount)}%)
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>

        {/* Discipolat Qualités */}
        <div className="bg-white p-5 rounded-[5px] border border-slate-300 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2">
            Qualités Discipolat
          </h2>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {DISCIPLESHIP_QUALITIES.map((q) => {
              const count = statsSouls.filter(
                (s) => (s.discipolat?.quality || 'Nouveau') === q
              ).length;
              return (
                <div
                  key={q}
                  className="p-2 bg-slate-50 border border-slate-200 rounded-[5px] flex items-center justify-between"
                >
                  <span className="text-slate-700">{q}</span>
                  <strong className="font-mono tabular-nums text-indigo-950">{count}</strong>
                </div>
              );
            })}
          </div>
        </div>

        {/* Formations, Rapports & Score PLEF */}
        <div className="bg-white p-5 rounded-[5px] border border-slate-300 space-y-2.5 text-xs">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2">
            Indicateurs de Croissance & Rapports
          </h2>
          <div className="flex justify-between">
            <span>Chrétiens à l'arrivée / Membres</span>
            <strong className="font-mono tabular-nums">
              {christianCount} / {memberCount}
            </strong>
          </div>
          <div className="flex justify-between">
            <span>Baptisés (Accueil / Discipolat valide)</span>
            <strong className="font-mono tabular-nums">
              {baptizedInitialCount} / {discBaptizedValid}
            </strong>
          </div>
          <div className="flex justify-between">
            <span>Cours de base validés</span>
            <strong className="font-mono tabular-nums">{basicValidated}</strong>
          </div>
          <div className="flex justify-between">
            <span>Catéchisme validés</span>
            <strong className="font-mono tabular-nums">{catechismValidated}</strong>
          </div>
          <div className="flex justify-between">
            <span>Intégrés en Département</span>
            <strong className="font-mono tabular-nums">{integratedDept}</strong>
          </div>
          <div className="flex justify-between pt-2 border-t border-slate-200">
            <span>Score PLEF moyen (/20)</span>
            <strong className="font-mono tabular-nums text-indigo-950">{avgPlef}</strong>
          </div>
          <div className="flex justify-between">
            <span>Rapports mensuels (À temps / Hors délai)</span>
            <strong className="font-mono tabular-nums">
              <span className="text-emerald-700">{onTimeReportsCount}</span> /{' '}
              <span className="text-rose-700">{lateReportsCount}</span>
            </strong>
          </div>
        </div>
      </div>

      {/* Third row: Équipes, Communes, Départements */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Par Équipe */}
        <div className="bg-white p-5 rounded-[5px] border border-slate-300 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2">
            Répartition par Équipe
          </h2>
          {teamsToDisplay.length === 0 ? (
            <p className="text-xs text-slate-500 italic">Aucune équipe créée.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {teamsToDisplay.map((t) => {
                const c = statsSouls.filter((s) => s.assignedTeamId === t.id).length;
                return (
                  <div key={t.id} className="flex items-center justify-between">
                    <span className="font-medium text-slate-800">{t.name}</span>
                    <strong className="font-mono tabular-nums">{c} âme(s)</strong>
                  </div>
                );
              })}
              {viewMode !== 'team' && (
                <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-slate-500">
                  <span>Non assignées</span>
                  <strong className="font-mono tabular-nums">
                    {statsSouls.filter((s) => !s.assignedTeamId).length}
                  </strong>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Par Commune */}
        <div className="bg-white p-5 rounded-[5px] border border-slate-300 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2">
            Répartition par Commune
          </h2>
          {sortedCommunes.length === 0 ? (
            <p className="text-xs text-slate-500 italic">Aucune donnée enregistrée.</p>
          ) : (
            <div className="space-y-1.5 text-xs max-h-56 overflow-y-auto">
              {sortedCommunes.map(([name, count]) => (
                <div key={name} className="flex items-center justify-between">
                  <span className="text-slate-700">{name}</span>
                  <strong className="font-mono tabular-nums">
                    {count} ({pct(count)}%)
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Par Département */}
        <div className="bg-white p-5 rounded-[5px] border border-slate-300 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2">
            Intégration par Département
          </h2>
          <div className="space-y-1.5 text-xs max-h-56 overflow-y-auto">
            {ASSEMBLEE_DEPARTMENTS.map((dep) => {
              const count = statsSouls.filter((s) => s.discipolat?.department === dep).length;
              return (
                <div key={dep} className="flex items-center justify-between">
                  <span className="text-slate-700">{dep}</span>
                  <strong className="font-mono tabular-nums">{count}</strong>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Fourth row: Démographie (Sexe & Tranches d'âge) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-[5px] border border-slate-300 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2">
            Répartition par Sexe & Contact
          </h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-[5px] flex items-center justify-between">
              <span className="text-slate-700 font-medium">Masculin</span>
              <strong className="font-mono tabular-nums text-indigo-950">
                {statsSouls.filter((s) => s.gender === 'Masculin').length} (
                {pct(statsSouls.filter((s) => s.gender === 'Masculin').length)}%)
              </strong>
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-[5px] flex items-center justify-between">
              <span className="text-slate-700 font-medium">Féminin</span>
              <strong className="font-mono tabular-nums text-indigo-950">
                {statsSouls.filter((s) => s.gender === 'Féminin').length} (
                {pct(statsSouls.filter((s) => s.gender === 'Féminin').length)}%)
              </strong>
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-[5px] flex items-center justify-between">
              <span className="text-slate-700 font-medium">Joignables (Tél)</span>
              <strong className="font-mono tabular-nums text-emerald-800">
                {statsSouls.filter((s) => s.phoneReachable !== false).length}
              </strong>
            </div>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-[5px] flex items-center justify-between">
              <span className="text-slate-700 font-medium">Non joignables (Provisoire)</span>
              <strong className="font-mono tabular-nums text-amber-800">
                {statsSouls.filter((s) => s.phoneReachable === false).length}
              </strong>
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-[5px] border border-slate-300 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950 border-b border-slate-200 pb-2">
            Répartition par Tranche d'âge
          </h2>
          {(() => {
            const resolveBracket = (s: (typeof statsSouls)[number]) => {
              if (s.birthDateShort) {
                const age = computeAgeFromDate(s.birthDateShort);
                const computed = getAgeBracketLabel(age);
                if (computed) return computed;
              }
              return s.ageBracket || '';
            };
            const validLabels = new Set(AGE_BRACKETS.map((b) => `${b.name}, ${b.rangeLabel}`));
            const unresolvedCount = statsSouls.filter(
              (s) => !validLabels.has(resolveBracket(s))
            ).length;
            return (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {AGE_BRACKETS.map((b) => {
                  const label = `${b.name}, ${b.rangeLabel}`;
                  const count = statsSouls.filter((s) => resolveBracket(s) === label).length;
                  return (
                    <div
                      key={b.name}
                      className="p-2 bg-slate-50 border border-slate-200 rounded-[5px] flex items-center justify-between gap-1"
                    >
                      <span className="text-slate-700 truncate" title={label}>
                        {b.name}
                      </span>
                      <strong className="font-mono tabular-nums text-indigo-950">{count}</strong>
                    </div>
                  );
                })}
                <div className="p-2 bg-amber-50 border border-amber-200 rounded-[5px] flex items-center justify-between gap-1 col-span-2 sm:col-span-3">
                  <span className="text-amber-900 font-medium">Non renseigné</span>
                  <strong className="font-mono tabular-nums text-amber-950">
                    {unresolvedCount}
                  </strong>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
};

const AggregateLineChart: React.FC<{
  title: string;
  points: { label: string; value: number | null }[];
  max: number;
  color: string;
}> = ({ title, points, max, color }) => {
  const width = 620;
  const height = 220;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 30;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const getX = (index: number) =>
    padLeft + (index / Math.max(points.length - 1, 1)) * plotWidth;
  const getY = (value: number) => padTop + plotHeight - (value / max) * plotHeight;
  let path = '';
  points.forEach((point, index) => {
    if (point.value === null) return;
    path += `${path ? ' L' : 'M'} ${getX(index)} ${getY(point.value)}`;
  });

  return (
    <div>
      <h3 className="text-xs font-bold text-slate-700 mb-2">{title}</h3>
      {points.every((point) => point.value === null) ? (
        <div className="h-52 flex items-center justify-center bg-slate-50 border border-dashed border-slate-300 rounded-[5px] text-xs text-slate-500">
          Aucune donnée mensuelle pour cette période.
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={title}
          className="w-full h-auto bg-slate-50 border border-slate-200 rounded-[5px]"
        >
          {[0, max / 2, max].map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 7}
                  y={y + 4}
                  textAnchor="end"
                  className="text-[10px] fill-slate-500 font-mono"
                >
                  {tick}
                </text>
              </g>
            );
          })}
          <path d={path} fill="none" stroke={color} strokeWidth="3" />
          {points.map((point, index) => {
            const value = point.value;
            return (
              <g key={point.label}>
                {value !== null && (
                  <circle cx={getX(index)} cy={getY(value)} r="4" fill={color}>
                    <title>
                      {point.label}: {value.toFixed(1)}
                    </title>
                  </circle>
                )}
                <text
                  x={getX(index)}
                  y={height - 9}
                  textAnchor="middle"
                  className="text-[9px] fill-slate-500"
                >
                  {point.label}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
};
