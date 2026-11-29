import React, { useMemo, useState } from 'react';
import { Check, Download, Search, ShieldCheck, X } from 'lucide-react';
import { useChurch } from '../context/ChurchContext';
import { MONTHS_FR } from '../data/churchConstants';
import { formatDateFr } from '../utils/date';

export const RexView: React.FC = () => {
  const { currentHost, followUps, teams, validateRex } = useChurch();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTeam, setFilterTeam] = useState('ALL');
  const [actionError, setActionError] = useState<string | null>(null);

  const isResponsable = currentHost?.role === 'Responsable';
  const isChefEquipe = currentHost?.role === "Chef d'équipe";

  // REX validés & publiés (anonymes, visibles par tous y compris Invité)
  const approvedRexList = useMemo(() => {
    return followUps
      .filter(
        (f) =>
          Boolean(f.rex && f.rex.trim().length > 0) &&
          f.rexStatus === 'approved'
      )
      .filter((f) => {
        const q = searchTerm.toLowerCase().trim();
        const matchSearch =
          !q ||
          (f.rex || '').toLowerCase().includes(q) ||
          f.accompagnateurName.toLowerCase().includes(q) ||
          (f.rexValidatedByName || '').toLowerCase().includes(q);
        const matchTeam = filterTeam === 'ALL' || f.teamId === filterTeam;
        return matchSearch && matchTeam;
      });
  }, [followUps, searchTerm, filterTeam]);

  // File d'attente de validation (Chef d'équipe en priorité sur son équipe, ou Responsable sur toutes)
  const pendingValidationList = useMemo(() => {
    if (!currentHost || (!isResponsable && !isChefEquipe)) return [];
    return followUps.filter((f) => {
      if (!f.rex || !f.rex.trim()) return false;
      const isPending = !f.rexStatus || f.rexStatus === 'pending';
      if (!isPending) return false;
      if (isResponsable) return true;
      return Boolean(currentHost.teamId && f.teamId === currentHost.teamId);
    });
  }, [followUps, currentHost, isResponsable, isChefEquipe]);

  // Propres REX en attente ou refusés de l'accompagnateur connecté
  const myPendingOrRejected = useMemo(() => {
    if (!currentHost) return [];
    return followUps.filter(
      (f) =>
        f.accompagnateurId === currentHost.id &&
        Boolean(f.rex && f.rex.trim()) &&
        f.rexStatus !== 'approved'
    );
  }, [followUps, currentHost]);

  const handleValidate = async (id: string, decision: 'approved' | 'rejected') => {
    setActionError(null);
    try {
      await validateRex(id, decision);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erreur lors de la validation.');
    }
  };

  const exportRexCsv = () => {
    if (approvedRexList.length === 0) return;
    const headers = ['Date courte', 'Période', 'Accompagnateur', 'Équipe', 'Validé par', 'Commentaire REX'];
    const esc = (v: unknown) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = approvedRexList.map((r) => {
      const mLabel = MONTHS_FR.find((m) => m.value === r.month)?.label || r.month;
      return [
        esc(r.rexDateShort || formatDateFr(r.updatedAt)),
        esc(`${mLabel} ${r.year}`),
        esc(r.accompagnateurName),
        esc(r.teamName || '-'),
        esc(r.rexValidatedByName || '-'),
        esc(r.rex),
      ].join(';');
    });
    const csv = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `synthese_rex_${formatDateFr(new Date()).replace(/\//g, '-')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Synthèse des Retours d'Expérience (REX)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Bonnes pratiques anonymisées et validées par le Chef d'équipe ou un Responsable avant publication.
          </p>
        </div>

        {approvedRexList.length > 0 && (
          <button
            type="button"
            onClick={exportRexCsv}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded-[5px] text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exporter REX (CSV)</span>
          </button>
        )}
      </div>

      {actionError && (
        <div className="p-3 bg-rose-50 border border-rose-300 rounded-[5px] text-xs font-semibold text-rose-900">
          {actionError}
        </div>
      )}

      {/* File de validation pour Chef d'équipe / Responsable */}
      {(isResponsable || isChefEquipe) && pendingValidationList.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-[5px] p-4 space-y-3">
          <div className="flex items-center space-x-2 text-xs font-bold uppercase text-amber-950">
            <ShieldCheck className="w-4 h-4 text-amber-800" />
            <span>
              REX en attente de validation ({pendingValidationList.length})
            </span>
          </div>

          <div className="space-y-2">
            {pendingValidationList.map((r) => {
              const mLabel = MONTHS_FR.find((m) => m.value === r.month)?.label || String(r.month);
              return (
                <div
                  key={r.id}
                  className="bg-white border border-amber-200 rounded-[5px] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="text-[11px] text-slate-500">
                      {r.rexDateShort || formatDateFr(r.updatedAt)} · {mLabel} {r.year} ·{' '}
                      <strong className="text-slate-800">{r.accompagnateurName}</strong> (
                      {r.teamName || '-'})
                    </div>
                    <p className="text-slate-900 leading-relaxed">{r.rex}</p>
                  </div>
                  <div className="flex items-center space-x-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleValidate(r.id, 'approved')}
                      className="inline-flex items-center space-x-1 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-[5px] font-bold"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Valider & Publier</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleValidate(r.id, 'rejected')}
                      className="inline-flex items-center space-x-1 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-[5px] font-bold"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Refuser</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Mes REX en attente ou refusés (pour l'auteur) */}
      {myPendingOrRejected.length > 0 && !isResponsable && !isChefEquipe && (
        <div className="bg-slate-50 border border-slate-200 rounded-[5px] p-3.5 space-y-2 text-xs">
          <div className="font-bold text-slate-800 uppercase text-[11px]">
            Mes REX en cours de validation
          </div>
          {myPendingOrRejected.map((r) => (
            <div
              key={r.id}
              className="p-2 bg-white border border-slate-200 rounded-[5px] flex items-center justify-between gap-2"
            >
              <span className="text-slate-700">{r.rex}</span>
              <span
                className={`text-[11px] font-bold shrink-0 ${
                  r.rexStatus === 'rejected' ? 'text-rose-700' : 'text-amber-700'
                }`}
              >
                {r.rexStatus === 'rejected' ? 'Refusé' : 'En attente de validation'}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-[5px] p-3 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="sm:col-span-2 relative">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Rechercher une bonne pratique, un accompagnateur ou un validateur..."
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] text-xs outline-none focus:bg-white focus:border-indigo-700"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
        </div>

        <select
          value={filterTeam}
          onChange={(e) => setFilterTeam(e.target.value)}
          className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-semibold text-slate-800"
        >
          <option value="ALL">Toutes les équipes</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {/* Table Publique Anonymisée */}
      <div className="bg-white rounded-[5px] border border-slate-300 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 text-slate-800 uppercase font-bold text-[11px] border-b border-slate-300">
              <tr>
                <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">Date courte</th>
                <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">Période</th>
                <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">Accompagnateur</th>
                <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">Équipe</th>
                <th className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap">Validé par</th>
                <th className="py-2.5 px-3 min-w-[280px]">Commentaire REX</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {approvedRexList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 italic">
                    Aucun REX validé et publié pour le moment.
                  </td>
                </tr>
              ) : (
                approvedRexList.map((r) => {
                  const mLabel = MONTHS_FR.find((m) => m.value === r.month)?.label || String(r.month);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap font-mono text-slate-800">
                        {r.rexDateShort || formatDateFr(r.updatedAt)}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap font-medium">
                        {mLabel} {r.year}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap font-bold text-slate-900">
                        {r.accompagnateurName}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap text-slate-700">
                        {r.teamName || '-'}
                      </td>
                      <td className="py-2.5 px-3 border-r border-slate-200 whitespace-nowrap text-emerald-800 font-semibold">
                        {r.rexValidatedByName || '-'}
                        {r.rexValidatedAtShort ? (
                          <div className="text-[10px] font-mono text-slate-500 font-normal">
                            {r.rexValidatedAtShort}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 leading-relaxed">{r.rex}</td>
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
