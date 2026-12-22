import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useChurch } from '../context/ChurchContext';
import { useConfirm } from '../context/ConfirmContext';
import {
  frequencyToMonthlyScore,
  MONTHS_FR,
  getGrowthEvaluationSummary,
} from '../data/churchConstants';
import { formatDateFr, formatShortDateFr, isMonthlyReportLate } from '../utils/date';

export const ReportsView: React.FC = () => {
  const { currentHost, followUps, teams, reviewLateReportEditRequest } = useChurch();
  const confirm = useConfirm();

  const isResponsable = currentHost?.role === 'Responsable';
  const isChefEquipe = currentHost?.role === "Chef d'équipe";

  const [filterYear, setFilterYear] = useState<string>('ALL');
  const [filterMonth, setFilterMonth] = useState<string>('ALL');
  const [filterTeam, setFilterTeam] = useState<string>('ALL');
  const [filterLate, setFilterLate] = useState<string>('ALL');
  const [summaryYear, setSummaryYear] = useState<string>(String(new Date().getFullYear()));
  const [summaryMonth, setSummaryMonth] = useState<string>('ALL');
  const [reviewingRequestId, setReviewingRequestId] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Detail rows are private to the report owner and their vertical supervisors.
  const scopedFollowUps = useMemo(() => {
    if (isResponsable) return followUps;
    if (isChefEquipe && currentHost?.teamId) {
      return followUps.filter((entry) => entry.teamId === currentHost.teamId);
    }
    return followUps.filter((entry) => entry.accompagnateurId === currentHost?.id);
  }, [followUps, isResponsable, isChefEquipe, currentHost]);

  const summaryYears = useMemo(() => {
    const values = new Set(followUps.map((entry) => entry.year));
    values.add(new Date().getFullYear());
    return Array.from(values).sort((a, b) => b - a);
  }, [followUps]);

  const publicSummaryEntries = useMemo(
    () =>
      followUps.filter((entry) => {
        const matchYear = summaryYear === 'ALL' || entry.year === Number(summaryYear);
        const matchMonth = summaryMonth === 'ALL' || entry.month === Number(summaryMonth);
        return matchYear && matchMonth;
      }),
    [followUps, summaryYear, summaryMonth]
  );

  const summarize = (entries: typeof followUps) => {
    const reportCount = entries.filter((entry) => Boolean(entry.report?.trim())).length;
    const onTimeCount = entries.filter(
      (entry) =>
        Boolean(entry.report?.trim()) &&
        !isMonthlyReportLate(
          entry.year,
          entry.month,
          entry.report,
          entry.reportSubmittedAt || entry.reportUpdatedAt
        )
    ).length;
    const lateCount = entries.filter((entry) =>
      isMonthlyReportLate(
        entry.year,
        entry.month,
        entry.report,
        entry.reportSubmittedAt || entry.reportUpdatedAt
      )
    ).length;
    return {
      entryCount: entries.length,
      reportCount,
      onTimeCount,
      lateCount,
      averagePlef:
        entries.length > 0
          ? (
              entries.reduce(
                (total, entry) =>
                  total + entry.plefP + entry.plefL + entry.plefE + entry.plefF,
                0
              ) /
              entries.length
            ).toFixed(1)
          : '0.0',
      averageFrequency:
        entries.length > 0
          ? (
              entries.reduce(
                (total, entry) => total + frequencyToMonthlyScore(entry.contactFrequency),
                0
              ) / entries.length
            ).toFixed(1)
          : '0.0',
    };
  };

  const groupSummary = (
    entries: typeof followUps,
    getKey: (entry: (typeof followUps)[number]) => string,
    getLabel: (entry: (typeof followUps)[number]) => string
  ) => {
    const groups = new Map<string, (typeof followUps)[number][]>();
    entries.forEach((entry) => {
      const key = getKey(entry);
      groups.set(key, [...(groups.get(key) || []), entry]);
    });
    return Array.from(groups.entries())
      .map(([key, groupEntries]) => ({
        key,
        label: getLabel(groupEntries[0]),
        ...summarize(groupEntries),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  };

  const teamSummary = useMemo(
    () =>
      groupSummary(
        publicSummaryEntries,
        (entry) => entry.teamId || entry.teamName || 'non-assignee',
        (entry) => entry.teamName || 'Non assignée'
      ),
    [publicSummaryEntries]
  );
  const hostSummary = useMemo(
    () =>
      groupSummary(
        publicSummaryEntries,
        (entry) => entry.accompagnateurId || entry.accompagnateurName,
        (entry) => entry.accompagnateurName
      ),
    [publicSummaryEntries]
  );

  const pendingEditRequests = useMemo(
    () =>
      isResponsable
        ? followUps.filter((entry) => entry.reportEditRequest?.status === 'pending')
        : [],
    [followUps, isResponsable]
  );

  const handleReviewEditRequest = async (id: string, approve: boolean) => {
    const confirmed = await confirm({
      title: approve ? 'Confirmer la validation' : 'Confirmer le refus',
      message: approve
        ? 'Accepter cette demande de modification de rapport ?'
        : 'Refuser cette demande de modification de rapport ?',
      confirmLabel: approve ? 'Accepter' : 'Refuser',
      cancelLabel: 'Annuler',
      variant: approve ? 'success' : 'danger',
    });
    if (!confirmed) return;
    setReviewError(null);
    setReviewingRequestId(id);
    try {
      await reviewLateReportEditRequest(id, approve);
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : 'Impossible de traiter cette demande.'
      );
    } finally {
      setReviewingRequestId(null);
    }
  };

  const years = useMemo(() => {
    const set = new Set<number>(scopedFollowUps.map((f) => f.year));
    if (set.size === 0) set.add(new Date().getFullYear());
    return Array.from(set).sort((a, b) => b - a);
  }, [scopedFollowUps]);

  const filteredReports = useMemo(() => {
    return scopedFollowUps.filter((r) => {
      const matchYear = filterYear === 'ALL' || r.year === Number(filterYear);
      const matchMonth = filterMonth === 'ALL' || r.month === Number(filterMonth);
      const matchTeam = filterTeam === 'ALL' || r.teamId === filterTeam;
      const late = isMonthlyReportLate(
        r.year,
        r.month,
        r.report,
        r.reportSubmittedAt || r.reportUpdatedAt
      );
      const matchLate =
        filterLate === 'ALL' ||
        (filterLate === 'YES' && late) ||
        (filterLate === 'NO' && !late);
      return matchYear && matchMonth && matchTeam && matchLate;
    });
  }, [scopedFollowUps, filterYear, filterMonth, filterTeam, filterLate]);

  const exportReportsCsv = () => {
    if (filteredReports.length === 0) return;
    const headers = [
      'Année',
      'Mois',
      'Équipe',
      'Accompagnateur',
      'Âme',
      'Fréquence contact',
      'P',
      'L',
      'E',
      'F',
      'Score Croissance',
      'Rapport',
      'Hors délai',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredReports.map((r) => {
      const late = isMonthlyReportLate(
        r.year,
        r.month,
        r.report,
        r.reportSubmittedAt || r.reportUpdatedAt
      );
      const mLabel = MONTHS_FR.find((m) => m.value === r.month)?.label || r.month;
      const evalSummary = getGrowthEvaluationSummary(r.plefP, r.plefL, r.plefE, r.plefF);
      return [
        esc(r.year),
        esc(mLabel),
        esc(r.teamName || '-'),
        esc(r.accompagnateurName),
        esc(r.soulName),
        esc(r.contactFrequency),
        esc(r.plefP),
        esc(r.plefL),
        esc(r.plefE),
        esc(r.plefF),
        esc(`${evalSummary.total}/20 (${evalSummary.stage})`),
        esc(r.report || ''),
        esc(late ? 'OUI' : 'NON'),
      ].join(';');
    });
    const csv = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `rapports_suivi_${formatDateFr(new Date()).replace(/\//g, '-')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-[98%] mx-auto py-6 px-2 sm:px-4 space-y-5">
      {/* Print Header */}
      <div className="hidden print:block border-b border-slate-400 pb-3 mb-4">
        <h1 className="text-lg font-bold uppercase text-slate-900">
          Rapport Mensuel d'Accompagnement des Âmes
        </h1>
        <p className="text-xs text-slate-700">
          Édité le {formatShortDateFr(new Date())} par {currentHost?.firstNames} {currentHost?.lastName} ({currentHost?.subRole})
        </p>
      </div>

      {/* Screen Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Rapports Mensuels & Suivi des Délais
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isResponsable
              ? 'Consultation et extraction complète des rapports de toutes les équipes.'
              : isChefEquipe
                ? `Consultation des rapports de votre équipe (${currentHost?.teamName || 'Personnel'}).`
                : 'Consultation limitée à vos propres rapports.'}{' '}
            Délai réglementaire : 7 jours après la fin du mois.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          {filteredReports.length > 0 && (
            <>
              <button
                type="button"
                onClick={exportReportsCsv}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded-[5px] text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exporter Tableau CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] text-xs font-bold"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Rapport Papier</span>
              </button>
            </>
          )}
        </div>
      </div>

      <section className="bg-white rounded-[5px] border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950">
              Synthèse statistique par équipe et accompagnateur
            </h2>
            <p className="text-[11px] text-slate-500 mt-1">
              Résultats agrégés consultables par tous les profils non invités; aucun rapport individuel n’est affiché ici.
            </p>
          </div>
          <div className="flex gap-2">
            <select
              aria-label="Année de la synthèse globale"
              value={summaryYear}
              onChange={(e) => setSummaryYear(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-semibold"
            >
              <option value="ALL">Toutes les années</option>
              {summaryYears.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
            <select
              aria-label="Mois de la synthèse globale"
              value={summaryMonth}
              onChange={(e) => setSummaryMonth(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-semibold"
            >
              <option value="ALL">Tous les mois</option>
              {MONTHS_FR.map((month) => (
                <option key={month.value} value={month.value}>
                  {month.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {[
            { title: 'Par équipe', rows: teamSummary },
            { title: 'Par accompagnateur', rows: hostSummary },
          ].map(({ title, rows }) => (
            <div key={title} className="overflow-x-auto border border-slate-200 rounded-[5px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-800 uppercase font-bold text-[10px]">
                  <tr>
                    <th className="py-2 px-2 border-r border-slate-200">{title}</th>
                    <th className="py-2 px-2 border-r border-slate-200">Lignes</th>
                    <th className="py-2 px-2 border-r border-slate-200">Rapports saisis</th>
                    <th className="py-2 px-2 border-r border-slate-200">À temps</th>
                    <th className="py-2 px-2 border-r border-slate-200">Hors délai*</th>
                    <th className="py-2 px-2 border-r border-slate-200">PLEF moyen</th>
                    <th className="py-2 px-2">Contacts/mois moyen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-4 text-center text-slate-500 italic">
                        Aucune donnée pour cette période.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr key={row.key}>
                        <td className="py-2 px-2 border-r border-slate-200 font-semibold">{row.label}</td>
                        <td className="py-2 px-2 border-r border-slate-200 text-center">{row.entryCount}</td>
                        <td className="py-2 px-2 border-r border-slate-200 text-center">{row.reportCount}</td>
                        <td className="py-2 px-2 border-r border-slate-200 text-center">{row.onTimeCount}</td>
                        <td className="py-2 px-2 border-r border-slate-200 text-center">{row.lateCount}</td>
                        <td className="py-2 px-2 border-r border-slate-200 text-center">{row.averagePlef}/20</td>
                        <td className="py-2 px-2 text-center">{row.averageFrequency}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-slate-500">
          * Compte aussi les rapports manquants après la date limite.
        </p>
      </section>

      {isResponsable && (
        <section className="bg-white rounded-[5px] border border-amber-300 p-4 space-y-3">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-amber-950">
              Demandes d’ouverture de rapport
            </h2>
            <p className="text-[11px] text-slate-600 mt-1">
              Une autorisation ouvre l’édition au demandeur pendant sept jours à compter de son approbation.
            </p>
          </div>
          {reviewError && (
            <p role="alert" className="p-2 bg-rose-50 border border-rose-300 rounded-[5px] text-xs text-rose-900">
              {reviewError}
            </p>
          )}
          {pendingEditRequests.length === 0 ? (
            <p className="text-xs text-slate-500 italic">Aucune demande en attente.</p>
          ) : (
            <div className="space-y-2">
              {pendingEditRequests.map((entry) => {
                const request = entry.reportEditRequest!;
                const month = MONTHS_FR.find((item) => item.value === entry.month)?.label || entry.month;
                return (
                  <div
                    key={entry.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-amber-50 border border-amber-200 rounded-[5px]"
                  >
                    <div className="text-xs text-amber-950">
                      <p className="font-bold">
                        {request.requestedByName} · {entry.soulName} · {month} {entry.year}
                      </p>
                      <p className="mt-0.5">
                        Demandée le {formatShortDateFr(request.requestedAt)}
                        {request.reason ? ` · Motif : ${request.reason}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={reviewingRequestId === entry.id}
                        onClick={() => handleReviewEditRequest(entry.id, false)}
                        className="px-3 py-1.5 bg-white border border-amber-400 hover:bg-amber-100 disabled:opacity-50 rounded-[5px] text-xs font-bold"
                      >
                        Refuser
                      </button>
                      <button
                        type="button"
                        disabled={reviewingRequestId === entry.id}
                        onClick={() => handleReviewEditRequest(entry.id, true)}
                        className="px-3 py-1.5 bg-indigo-900 hover:bg-indigo-800 disabled:opacity-50 text-white rounded-[5px] text-xs font-bold"
                      >
                        Accorder 7 jours
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Filters */}
      <div className="bg-white rounded-[5px] p-3 border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs print:hidden">
        <select
          value={filterYear}
          onChange={(e) => setFilterYear(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] font-semibold"
        >
          <option value="ALL">Toutes les années</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        <select
          value={filterMonth}
          onChange={(e) => setFilterMonth(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] font-semibold"
        >
          <option value="ALL">Tous les mois</option>
          {MONTHS_FR.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>

        {isResponsable ? (
          <select
            value={filterTeam}
            onChange={(e) => setFilterTeam(e.target.value)}
            className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] font-semibold"
          >
            <option value="ALL">Toutes les équipes</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        ) : (
          <div className="px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-[5px] font-semibold text-slate-600">
            Équipe : {currentHost?.teamName || 'Affectation personnelle'}
          </div>
        )}

        <select
          value={filterLate}
          onChange={(e) => setFilterLate(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] font-semibold"
        >
          <option value="ALL">Hors délai : Tous</option>
          <option value="YES">Hors délai : OUI</option>
          <option value="NO">Hors délai : NON</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-[5px] border border-slate-300 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 text-slate-800 uppercase font-bold text-[11px] border-b border-slate-300">
              <tr>
                <th className="py-2.5 px-3 border-r border-slate-200">Année</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Mois</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Équipe</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Accompagnateur</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Âme</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Fréquence</th>
                <th className="py-2.5 px-3 border-r border-slate-200 text-center">PLEF</th>
                <th className="py-2.5 px-3 border-r border-slate-200 min-w-[260px]">Rapport</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">Hors délai</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredReports.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 italic">
                    Aucun rapport mensuel disponible pour ces critères.
                  </td>
                </tr>
              ) : (
                filteredReports.map((r) => {
                  const late = isMonthlyReportLate(
                    r.year,
                    r.month,
                    r.report,
                    r.reportSubmittedAt || r.reportUpdatedAt
                  );
                  const mLabel =
                    MONTHS_FR.find((m) => m.value === r.month)?.label || String(r.month);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 border-r border-slate-200 font-mono tabular-nums">
                        {r.year}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 font-semibold">
                        {mLabel}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200">
                        {r.teamName || '-'}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 font-semibold text-slate-900">
                        {r.accompagnateurName}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 font-semibold text-indigo-950">
                        {r.soulName}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 font-mono font-bold">
                        {r.contactFrequency}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 text-center font-mono tabular-nums whitespace-nowrap">
                        {r.plefP}/{r.plefL}/{r.plefE}/{r.plefF} (
                        {r.plefP + r.plefL + r.plefE + r.plefF}/20)
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 text-slate-800">
                        {r.report || <span className="italic text-rose-700">Rapport manquant</span>}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold">
                        <span className={late ? 'text-rose-700' : 'text-emerald-700'}>
                          {late ? 'OUI' : 'NON'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
