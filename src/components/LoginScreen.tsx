import React, { useState } from 'react';
import { Lock, User, Eye, EyeOff, ArrowRight, KeyRound, X, Phone, CheckCircle2 } from 'lucide-react';
import { useChurch } from '../context/ChurchContext';
import { useConfirm } from '../context/ConfirmContext';
import { formatPhone10Digits } from '../utils/crypto';

export const LoginScreen: React.FC = () => {
  const { loading, login, recoverPassword } = useChurch();
  const confirm = useConfirm();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Recovery modal state
  const [showRecovery, setShowRecovery] = useState(false);
  const [recUsername, setRecUsername] = useState('');
  const [recLastName, setRecLastName] = useState('');
  const [recPhone, setRecPhone] = useState('');
  const [recNewPassword, setRecNewPassword] = useState('');
  const [recConfirmPassword, setRecConfirmPassword] = useState('');
  const [recError, setRecError] = useState<string | null>(null);
  const [recSuccess, setRecSuccess] = useState<string | null>(null);
  const [recSubmitting, setRecSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!username.trim()) {
      setErrorMsg("Veuillez saisir votre nom d'utilisateur.");
      return;
    }

    if (!password.trim()) {
      setErrorMsg('Veuillez saisir votre mot de passe.');
      return;
    }

    setSubmitting(true);
    try {
      await login(username, password);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Échec de connexion.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecError(null);
    setRecSuccess(null);

    if (recNewPassword.trim().length < 4) {
      setRecError('Le nouveau mot de passe doit contenir au moins 4 caractères.');
      return;
    }
    if (recNewPassword !== recConfirmPassword) {
      setRecError('Les deux mots de passe ne correspondent pas.');
      return;
    }

    const confirmed = await confirm({
      title: 'Confirmer la réinitialisation',
      message: 'Voulez-vous enregistrer ce nouveau mot de passe pour votre compte ?',
      confirmLabel: 'Enregistrer',
      cancelLabel: 'Annuler',
    });
    if (!confirmed) return;

    setRecSubmitting(true);
    try {
      await recoverPassword({
        username: recUsername,
        lastName: recLastName,
        phone: recPhone,
        newPassword: recNewPassword,
      });
      setRecSuccess('Mot de passe réinitialisé avec succès. Vous pouvez maintenant vous connecter.');
      setUsername(recUsername);
      setPassword('');
    } catch (err) {
      setRecError(err instanceof Error ? err.message : 'Échec de la récupération.');
    } finally {
      setRecSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-indigo-950 text-white rounded-t-[5px] px-6 py-5">
          <p className="text-[11px] font-bold uppercase tracking-widest text-indigo-200">
            Service d'Accueil & de Suivi
          </p>
          <h1 className="text-xl font-bold tracking-tight mt-0.5">
            ENREGISTREMENT & SUIVI
          </h1>
          <p className="text-xs text-indigo-200 mt-1">
            Connexion à l'espace des hôtes d'accueil et accompagnateurs
          </p>
        </div>

        <div className="bg-white border border-t-0 border-slate-300 rounded-b-[5px] shadow-xs px-6 py-6">
          {loading ? (
            <div className="py-8 text-center text-xs text-slate-500 font-medium">
              Chargement en cours...
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div className="p-3 bg-rose-50 border border-rose-300 rounded-[5px] text-xs font-semibold text-rose-900">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-700 mb-1.5">
                  Nom d'utilisateur <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    placeholder="Votre nom d'utilisateur"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setErrorMsg(null);
                    }}
                    className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-medium text-slate-900 focus:bg-white focus:border-indigo-700 focus:ring-1 focus:ring-indigo-700 outline-none"
                  />
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wide text-slate-700">
                    Mot de passe <span className="text-rose-600">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setRecUsername(username);
                      setRecLastName('');
                      setRecPhone('');
                      setRecNewPassword('');
                      setRecConfirmPassword('');
                      setRecError(null);
                      setRecSuccess(null);
                      setShowRecovery(true);
                    }}
                    className="text-[11px] font-bold text-indigo-900 hover:underline"
                  >
                    Mot de passe oublié ?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    placeholder="Votre mot de passe"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setErrorMsg(null);
                    }}
                    className="w-full pl-9 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-[5px] text-xs font-medium text-slate-900 focus:bg-white focus:border-indigo-700 focus:ring-1 focus:ring-indigo-700 outline-none"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                    title={showPassword ? 'Masquer' : 'Afficher'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center space-x-2 py-2.5 px-4 bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-bold rounded-[5px] shadow-2xs transition disabled:opacity-50"
              >
                <span>{submitting ? 'Vérification...' : 'Se connecter'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-[11px] text-slate-500 mt-4">
          Plateforme d'enregistrement et de suivi
        </p>
      </div>

      {/* Recovery Modal */}
      {showRecovery && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-[5px] max-w-md w-full border border-slate-300 shadow-2xl overflow-hidden">
            <div className="bg-indigo-950 text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <KeyRound className="w-4 h-4" />
                <h2 className="text-sm font-bold uppercase tracking-wider">
                  Récupération de mot de passe
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowRecovery(false)}
                className="p-1 text-indigo-200 hover:text-white rounded-[5px]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRecoverSubmit} className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Vérifiez votre identité avec votre nom d'utilisateur, votre nom de famille et votre numéro de téléphone enregistré pour définir un nouveau mot de passe.
              </p>

              {recError && (
                <div className="p-2.5 bg-rose-50 border border-rose-300 rounded-[5px] font-semibold text-rose-900">
                  {recError}
                </div>
              )}

              {recSuccess && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-300 rounded-[5px] font-semibold text-emerald-900 flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{recSuccess}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Nom d'utilisateur <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={recUsername}
                  onChange={(e) => setRecUsername(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Nom de famille <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: KOUASSI"
                    value={recLastName}
                    onChange={(e) => setRecLastName(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Téléphone (10 chiffres) <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="tel"
                      required
                      inputMode="numeric"
                      placeholder="07 00 11 22 33"
                      value={recPhone}
                      onChange={(e) => setRecPhone(formatPhone10Digits(e.target.value))}
                      className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px] font-mono"
                    />
                    <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">
                    Nouveau mot de passe <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    value={recNewPassword}
                    onChange={(e) => setRecNewPassword(e.target.value)}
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
                    value={recConfirmPassword}
                    onChange={(e) => setRecConfirmPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-[5px]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowRecovery(false)}
                  className="px-3 py-1.5 bg-slate-200 text-slate-800 rounded-[5px] font-bold"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  disabled={recSubmitting}
                  className="px-4 py-1.5 bg-indigo-900 hover:bg-indigo-800 text-white rounded-[5px] font-bold disabled:opacity-50"
                >
                  {recSubmitting ? 'Vérification...' : 'Réinitialiser'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
