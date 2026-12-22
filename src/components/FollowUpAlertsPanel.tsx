import React, { FormEvent, useEffect, useMemo, useState } from 'react';
import { Bell, Calendar, CheckCircle2, Clock, Plus, Send } from 'lucide-react';
import { useChurch } from '../context/ChurchContext';
import { useConfirm } from '../context/ConfirmContext';
import { FollowUpReminder, NewSoul, ReminderRecurrence } from '../types';
import { formatPhone10Digits, normalizePhone } from '../utils/crypto';
import { formatShortDateFr } from '../utils/date';
import { getAutomaticFollowUpAlerts } from '../utils/followUpAlerts';

const RECURRENCE_LABELS: Record<ReminderRecurrence, string> = {
  none: 'Aucune',
  daily: 'Quotidienne',
  weekly: 'Hebdomadaire',
  monthly: 'Mensuelle',
};

interface FollowUpAlertsPanelProps {
  souls: NewSoul[];
  onSelectSoul: (soulId: string) => void;
}

const toLocalDateInput = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;

const getReminderState = (date: string, today: string) => {
  if (date < today) return { label: 'En retard', classes: 'bg-rose-100 text-rose-800' };
  if (date === today) return { label: "À faire aujourd'hui", classes: 'bg-amber-100 text-amber-800' };
  return { label: 'À venir', classes: 'bg-slate-100 text-slate-700' };
};

export const FollowUpAlertsPanel: React.FC<FollowUpAlertsPanelProps> = ({
  souls,
  onSelectSoul,
}) => {
  const {
    currentHost,
    followUps,
    followUpReminders,
    createFollowUpReminder,
    completeFollowUpReminder,
    deactivateFollowUpReminder,
  } = useChurch();
  const confirm = useConfirm();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [date, setDate] = useState('');
  const [description, setDescription] = useState('');
  const [soulId, setSoulId] = useState('');
  const [recurrence, setRecurrence] = useState<ReminderRecurrence>('none');
  const [whatsappPhone, setWhatsappPhone] = useState(() =>
    currentHost?.phone ? formatPhone10Digits(currentHost.phone) : ''
  );
  const [saving, setSaving] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (currentHost?.phone && !whatsappPhone) {
      setWhatsappPhone(formatPhone10Digits(currentHost.phone));
    }
  }, [currentHost?.phone]);

  useEffect(() => {
    const timerId = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timerId);
  }, []);

  const now = new Date(nowMs);
  const today = toLocalDateInput(now);
  const automaticAlerts = useMemo(
    () => getAutomaticFollowUpAlerts(souls, followUps, now),
    [souls, followUps, nowMs]
  );
  const activeReminders = useMemo(
    () =>
      followUpReminders
        .filter((reminder) => reminder.hostId === currentHost?.id && !reminder.completed)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [followUpReminders, currentHost?.id]
  );

  const handleCreateReminder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const confirmed = await confirm({
      title: 'Confirmer l’enregistrement',
      message: `Enregistrer cette alerte de relance prévue le ${date ? formatShortDateFr(date) : '—'} ?`,
      confirmLabel: 'Enregistrer',
      cancelLabel: 'Annuler',
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      await createFollowUpReminder({
        date,
        description,
        soulId: soulId || undefined,
        recurrence,
        whatsappPhone,
      });
      setDate('');
      setDescription('');
      setSoulId('');
      setRecurrence('none');
      setSuccess('Alerte libre enregistrée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'enregistrer l'alerte.");
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteReminder = async (reminder: FollowUpReminder) => {
    setError(null);
    setSuccess(null);
    const confirmed = await confirm({
      title: 'Confirmer la validation',
      message:
        reminder.recurrence && reminder.recurrence !== 'none'
          ? 'Marquer cette occurrence comme terminée et programmer la suivante ?'
          : 'Marquer cette alerte de relance comme terminée ?',
      confirmLabel: 'Confirmer',
      cancelLabel: 'Annuler',
      variant: 'success',
    });
    if (!confirmed) return;
    setCompletingId(reminder.id);
    try {
      await completeFollowUpReminder(reminder.id);
      setSuccess(
        reminder.recurrence && reminder.recurrence !== 'none'
          ? 'Occurrence terminée; la prochaine est programmée.'
          : 'Alerte marquée comme terminée.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de terminer l'alerte.");
    } finally {
      setCompletingId(null);
    }
  };

  const handleDeactivateReminder = async (reminder: FollowUpReminder) => {
    setError(null);
    setSuccess(null);
    const confirmed = await confirm({
      title: 'Confirmer la désactivation',
      message: 'Désactiver définitivement cette alerte récurrente ?',
      confirmLabel: 'Désactiver',
      cancelLabel: 'Annuler',
      variant: 'danger',
    });
    if (!confirmed) return;
    setDeactivatingId(reminder.id);
    try {
      await deactivateFollowUpReminder(reminder.id);
      setSuccess('Alerte récurrente désactivée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de désactiver l'alerte.");
    } finally {
      setDeactivatingId(null);
    }
  };

  if (!currentHost) return null;

  return (
    <section className="bg-white rounded-[5px] border border-slate-200 p-5 shadow-2xs space-y-4">
      <div className="flex items-start gap-3 border-b border-slate-200 pb-3">
        <Bell className="w-5 h-5 text-indigo-900 mt-0.5" />
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-950">
            Alertes de relance
          </h2>
          <p className="text-[11px] text-slate-500 mt-1">
            Les alertes automatiques et libres s’affichent à l’ouverture de l’application. Les notifications WhatsApp automatiques en arrière-plan nécessitent un service serveur dédié (WhatsApp Business API) ; un lien d’envoi direct est disponible sur chaque alerte libre.
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="p-2.5 bg-rose-50 border border-rose-300 rounded-[5px] text-xs text-rose-900">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-[5px] text-xs text-emerald-900">
          {success}
        </p>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase text-slate-700">Alertes automatiques</h3>
          {automaticAlerts.length === 0 ? (
            <p className="text-xs text-slate-500 italic">Aucune alerte automatique à traiter.</p>
          ) : (
            automaticAlerts.map((alert) => {
              const isHigh = alert.severity === 'high';
              return (
                <button
                  type="button"
                  key={alert.id}
                  onClick={() => onSelectSoul(alert.soulId)}
                  className={`w-full text-left p-3 border rounded-[5px] ${
                    isHigh
                      ? 'bg-rose-50 border-rose-200 hover:bg-rose-100'
                      : 'bg-amber-50 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <strong className={`text-xs ${isHigh ? 'text-rose-950' : 'text-amber-950'}`}>
                      {alert.soulName || 'Âme'}
                    </strong>
                    <span
                      className={`text-[10px] font-semibold ${
                        isHigh ? 'text-rose-800' : 'text-amber-800'
                      }`}
                    >
                      {formatShortDateFr(alert.date)}
                    </span>
                  </span>
                  <span
                    className={`block text-xs mt-1 ${isHigh ? 'text-rose-900' : 'text-amber-900'}`}
                  >
                    {alert.message}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase text-slate-700">Mes alertes libres</h3>
          {activeReminders.length === 0 ? (
            <p className="text-xs text-slate-500 italic">Aucune alerte libre enregistrée.</p>
          ) : (
            activeReminders.map((reminder) => {
              const status = getReminderState(reminder.date, today);
              const canOpenSoul = reminder.soulId && souls.some((soul) => soul.id === reminder.soulId);
              return (
                <div
                  key={reminder.id}
                  className="p-3 bg-slate-50 border border-slate-200 rounded-[5px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600">
                      <Calendar className="w-3 h-3" />
                      {formatShortDateFr(reminder.date)}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${status.classes}`}>
                      {status.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-800 mt-2 whitespace-pre-wrap">{reminder.description}</p>
                  {reminder.soulName && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Âme :{' '}
                      {canOpenSoul ? (
                        <button
                          type="button"
                          className="underline hover:text-indigo-900"
                          onClick={() => onSelectSoul(reminder.soulId!)}
                        >
                          {reminder.soulName}
                        </button>
                      ) : (
                        reminder.soulName
                      )}
                    </p>
                  )}
                  {reminder.whatsappPhone && (
                    <p className="text-[11px] text-slate-600 mt-1 flex items-center gap-2 flex-wrap">
                      <span>
                        WhatsApp : <strong className="font-mono">{reminder.whatsappPhone}</strong>
                      </span>
                      <a
                        href={`https://wa.me/${normalizePhone(reminder.whatsappPhone)}?text=${encodeURIComponent(
                          `Rappel suivi (${formatShortDateFr(reminder.date)})${reminder.soulName ? ` - ${reminder.soulName}` : ''} : ${reminder.description}`
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-emerald-700 font-bold hover:underline"
                      >
                        <Send className="w-3 h-3" />
                        Ouvrir WhatsApp
                      </a>
                    </p>
                  )}
                  {reminder.recurrence && reminder.recurrence !== 'none' && (
                    <p className="text-[11px] font-semibold text-indigo-800 mt-1">
                      Récurrence {RECURRENCE_LABELS[reminder.recurrence]} · active jusqu’à désactivation
                    </p>
                  )}
                  <div className="flex justify-end mt-2">
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={completingId === reminder.id || deactivatingId === reminder.id}
                        onClick={() => handleCompleteReminder(reminder)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-[5px] text-[10px] font-bold"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {completingId === reminder.id
                          ? 'En cours…'
                          : reminder.recurrence && reminder.recurrence !== 'none'
                            ? 'Terminer cette occurrence'
                            : 'Marquer terminée'}
                      </button>
                      {reminder.recurrence && reminder.recurrence !== 'none' && (
                        <button
                          type="button"
                          disabled={completingId === reminder.id || deactivatingId === reminder.id}
                          onClick={() => handleDeactivateReminder(reminder)}
                          className="px-2.5 py-1 bg-slate-600 hover:bg-slate-700 disabled:opacity-50 text-white rounded-[5px] text-[10px] font-bold"
                        >
                          {deactivatingId === reminder.id ? 'Désactivation…' : 'Désactiver'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <form onSubmit={handleCreateReminder} className="pt-3 border-t border-slate-200 space-y-3">
        <h3 className="text-xs font-bold uppercase text-slate-700">Créer une alerte libre</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Date *
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-[5px] text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Âme associée (facultatif)
            </label>
            <select
              value={soulId}
              onChange={(event) => setSoulId(event.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-[5px] text-xs"
            >
              <option value="">Aucune âme précise</option>
              {souls.map((soul) => (
                <option key={soul.id} value={soul.id}>
                  {soul.lastName} {soul.firstNames}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Numéro WhatsApp *
            </label>
            <input
              type="tel"
              required
              inputMode="numeric"
              value={whatsappPhone}
              onChange={(event) => setWhatsappPhone(formatPhone10Digits(event.target.value))}
              placeholder="07 00 11 22 33"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-[5px] text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Description *
            </label>
            <input
              type="text"
              required
              maxLength={1000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Ex. rappeler pour convenir d'une visite"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-[5px] text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
              Récurrence
            </label>
            <select
              value={recurrence}
              onChange={(event) => setRecurrence(event.target.value as ReminderRecurrence)}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-[5px] text-xs"
            >
              <option value="none">Aucune</option>
              <option value="daily">Quotidienne</option>
              <option value="weekly">Hebdomadaire (même jour)</option>
              <option value="monthly">Mensuelle (même date)</option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[10px] text-slate-500 inline-flex items-center gap-1">
            <Clock className="w-3 h-3" />
            Une alerte récurrente se reprogramme après chaque occurrence et reste active jusqu’à sa désactivation.
          </p>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-900 hover:bg-indigo-800 disabled:opacity-50 text-white rounded-[5px] text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            {saving ? 'Enregistrement…' : 'Ajouter l’alerte'}
          </button>
        </div>
      </form>
    </section>
  );
};
