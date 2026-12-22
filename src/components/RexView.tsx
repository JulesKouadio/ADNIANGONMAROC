import React, { useMemo, useState } from 'react';
import { Check, Download, Search, X } from 'lucide-react';
import { useChurch } from '../context/ChurchContext';
import { useConfirm } from '../context/ConfirmContext';
import { formatDateFr } from '../utils/date';
import { canReviewRex } from '../utils/rexApproval';

export const RexView: React.FC = () => {
  const { currentHost, followUps, hosts, teams, reviewRex } = useChurch();
  const confirm = useConfirm();
  const [searchTerm, setSearchTerm] = useState('');
  const [reviewingRexId, setReviewingRexId] = useState<string | null>(null);
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);

  const pendingRex = useMemo(
    () =>
      followUps.filter(
        (entry) =>
          Boolean(entry.rex?.trim()) &&
          (!entry.rexApproval || entry.rexApproval.status === 'pending') &&
          canReviewRex(entry, currentHost, hosts, teams)
      ),
    [followUps, currentHost, hosts, teams]
  );
  const searchQuery = searchTerm.toLowerCase().trim();
  const rexList = useMemo(
    () =>
      followUps.filter(
        (entry) =>
          Boolean(entry.rex?.trim()) &&
          entry.rexApproval?.status === 'approved' &&
          (!searchQuery || entry.rex!.toLowerCase().includes(searchQuery))
      ),
    [followUps, searchQuery]
  );

  const handleReview = async (id: string, approve: boolean) => {
    const confirmed = await confirm({
      title: approve ? 'Confirmer la validation' : 'Confirmer le refus',
      message: approve
        ? 'Valider et publier ce REX ?'
        : 'Refuser ce REX ?',
      confirmLabel: approve ? 'Valider' : 'Refuser',
      cancelLabel: 'Annuler',
      variant: approve ? 'success' : 'danger',
    });
    if (!confirmed) return;
    setReviewingRexId(id);
    setReviewMessage(null);
    try {
      await reviewRex(id, approve);
      setReviewMessage(approve ? 'REX validé et publié.' : 'REX refusé.');
    } catch (error) {
      setReviewMessage(error instanceof Error ? error.message : 'La validation a échoué.');
    } finally {
      setReviewingRexId(null);
    }
  };

  const exportRexCsv = () => {
    if (rexList.length === 0) return;
    const headers = ['REX', 'Validé par'];
    const esc = (v: unknown) => `"${String(v || '').replace(/"/g, '""')}"`;
    const rows = rexList.map((entry) =>
      [esc(entry.rex), esc(entry.rexApproval?.reviewedByName)].join(';')
    );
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
            Seuls les commentaires REX validés sont publiés. Les informations sur l’âme et son équipe restent masquées.
          </p>
        </div>

        {rexList.length > 0 && (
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

      {reviewMessage && (
        <p role="status" className="text-xs font-semibold text-slate-700">
          {reviewMessage}
        </p>
      )}

      {pendingRex.length > 0 && (
        <section className="bg-white rounded-[5px] border border-amber-200 overflow-hidden">
          <div className="px-4 py-3 bg-amber-50 border-b border-amber-200">
            <h2 className="text-sm font-bold text-amber-950">REX en attente de validation</h2>
          </div>
          <ul className="divide-y divide-slate-200">
            {pendingRex.map((entry) => (
              <li key={entry.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <p className="flex-1 text-xs leading-relaxed text-slate-800">{entry.rex}</p>
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={reviewingRexId === entry.id}
                    onClick={() => handleReview(entry.id, true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[5px] bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Valider
                  </button>
                  <button
                    type="button"
                    disabled={reviewingRexId === entry.id}
                    onClick={() => handleReview(entry.id, false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[5px] bg-white border border-rose-300 text-rose-800 text-xs font-bold disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    Refuser
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Search published comments only */}
      <div className="bg-white rounded-[5px] p-3 border border-slate-200 text-xs">
        <div className="relative">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Rechercher dans les commentaires REX..."
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-[5px] text-xs outline-none focus:bg-white focus:border-indigo-700"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2 pointer-events-none" />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-[5px] border border-slate-300 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-100 text-slate-800 uppercase font-bold text-[11px] border-b border-slate-300">
              <tr>
                <th className="py-2.5 px-3 min-w-[280px]">Retour d'expérience (REX)</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Validé par</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rexList.length === 0 ? (
                <tr>
                  <td colSpan={2} className="py-8 text-center text-slate-500 italic">
                    Aucun REX validé pour le moment.
                  </td>
                </tr>
              ) : (
                rexList.map((entry) => {
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 border-r border-slate-200 text-slate-800 leading-relaxed">
                        {entry.rex}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-slate-900">
                        {entry.rexApproval?.reviewedByName || '-'}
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
