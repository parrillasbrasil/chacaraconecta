/**
 * CHÁCARA CONECTA — COMPONENTE DE AUTENTICAÇÃO, CADASTRO E PERFIL LGPD (CICLO C01)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Implementa todos os requisitos da Seção 8 e Seção 22:
 * - Cadastro com e-mail e senha, Login, Recuperação de senha, Verificação de e-mail,
 *   Login Google e Encerramento de sessão.
 * - Formulário cadastral do morador persistido em `/tenants/{tenantId}/residentsPrivate/{userId}`
 *   e vínculo em `/tenants/{tenantId}/memberships/{userId}`.
 * - Minimização de dados LGPD (sem solicitação de CPF ou documentos pessoais).
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  MailCheck,
  Save,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  APPROVAL_STATUS_LABELS,
  ROLE_LABELS,
} from '../../domain/models';
import { useTenant } from '../../context/TenantContext';
import { logTechnicalError, toFriendlyErrorMessage } from '../../services/errorMessages';
import { stripLotPrefix, validateLotIdentifier } from '../../domain/models';
import { isBootstrappedSuperAdminEmail } from '../../services/residentService';
import { FIREBASE_RUNTIME_INFO } from '../../services/firebase';

type AuthMode = 'login' | 'register' | 'reset';

export const ResidentAuthAndProfile: React.FC = () => {
  const {
    activeTenant,
    firebaseUser,
    activeRole,
    approvalStatus,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    resendVerification,
    logout,
    residentPrivateProfile,
    residentMembership,
    saveResidentRegistration,
  } = useTenant();

  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFullName, setAuthFullName] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<{
    type: 'success' | 'error' | 'provider_guide';
    message: string;
  } | null>(null);

  // Campos cadastrais do morador (apenas Nome, Lote, Celular e E-mail)
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [lote, setLote] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  // TRAVA DO LOTE: depois do primeiro envio, o morador não altera o lote (só a administração).
  const lotLocked = Boolean(
    firebaseUser &&
      residentPrivateProfile &&
      residentPrivateProfile.userId === firebaseUser.uid &&
      residentPrivateProfile.houseNumber &&
      !isBootstrappedSuperAdminEmail(firebaseUser.email),
  );
  const [profileFeedback, setProfileFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // BUG-001: campos pertencem a uma única conta; zera ao trocar de usuário na mesma aba.
  const formOwnerUid = useRef<string | null>(null);
  useEffect(() => {
    const uid = firebaseUser?.uid ?? null;
    if (formOwnerUid.current !== uid) {
      formOwnerUid.current = uid;
      setFullName('');
      setEmail('');
      setPhone('');
      setLote('');
      setProfileFeedback(null);
    }
    if (residentPrivateProfile && uid && residentPrivateProfile.userId === uid) {
      setFullName(residentPrivateProfile.fullName);
      setEmail(residentPrivateProfile.email);
      setPhone(residentPrivateProfile.phone);
      setLote(stripLotPrefix(residentPrivateProfile.houseNumber));
    } else if (firebaseUser) {
      setFullName(firebaseUser.displayName || '');
      setEmail(firebaseUser.email || '');
    }
  }, [firebaseUser, residentPrivateProfile]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthFeedback(null);

    try {
      if (authMode === 'login') {
        await signInWithEmail(authEmail, authPassword);
        setAuthFeedback({
          type: 'success',
          message: 'Sessão iniciada com sucesso via Firebase Authentication.',
        });
      } else if (authMode === 'register') {
        await registerWithEmail(authFullName, authEmail, authPassword);
        setAuthFeedback({
          type: 'success',
          message:
            'Conta criada! Um link de verificação foi enviado para seu e-mail. Verifique sua caixa de entrada para liberar a gravação cadastral no Firestore.',
        });
      } else if (authMode === 'reset') {
        await sendPasswordReset(authEmail);
        setAuthFeedback({
          type: 'success',
          message:
            'E-mail de recuperação de senha enviado. Verifique sua caixa de entrada.',
        });
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const rawMessage = err instanceof Error ? err.message : String(err);

      if (
        code === 'auth/operation-not-allowed' ||
        rawMessage.includes('operation-not-allowed')
      ) {
        setAuthFeedback({
          type: 'provider_guide',
          message:
            'O provedor de E-mail/Senha precisa ser habilitado no Console do Firebase deste projeto (o provisionamento automático habilita inicialmente o Google Login).',
        });
      } else {
        logTechnicalError('auth.submit', err, { mode: authMode });
        setAuthFeedback({
          type: 'error',
          message: toFriendlyErrorMessage(err),
        });
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    setAuthFeedback(null);
    try {
      await signInWithGoogle();
      setAuthFeedback({
        type: 'success',
        message: 'Autenticado com sucesso via Google (Firebase Auth).',
      });
    } catch (err) {
      logTechnicalError('auth.google', err);
      setAuthFeedback({
        type: 'error',
        message: toFriendlyErrorMessage(
          err,
          'Não foi possível concluir o acesso com Google. Tente novamente.',
        ),
      });
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSaveResidentForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileFeedback(null);

    const cleanLote = stripLotPrefix(lote);
    const lotError = lotLocked ? null : validateLotIdentifier(cleanLote);
    if (lotError) {
      setProfileFeedback({ ok: false, message: lotError });
      setSavingProfile(false);
      return;
    }

    const res = await saveResidentRegistration({
      fullName: fullName.trim(),
      email: firebaseUser?.email || email.trim(),
      phone: phone.trim(),
      street: activeTenant.name,
      houseNumber: cleanLote ? `Lote ${cleanLote}` : '',
      photoUrl: '',
      commPush: true,
      commEmail: true,
      commWhatsapp: true,
      lgpdConsent: true,
    });
    setProfileFeedback(res);
    setSavingProfile(false);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#143D30]">
          Autenticação, Cadastro de Morador & Privacidade LGPD (Ciclo C01)
        </h1>
        <p className="text-sm text-[#242424]/75 mt-1">
          Firebase Authentication integrado ao isolamento multi-tenant do tenant{' '}
          <strong>{activeTenant.name}</strong> (<code className="font-mono">{activeTenant.tenantId}</code>).
        </p>
      </div>

      {/* =====================================================================
          BLOCO 1: AUTENTICAÇÃO FIREBASE (E-mail/Senha, Recuperação e Google)
          ===================================================================== */}
      <section className="rounded-3xl bg-white border border-[#143D30]/10 p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#143D30]/10 pb-5">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#143D30] text-[#C8AD77] flex items-center justify-center font-editorial text-xl font-semibold">
              {firebaseUser?.displayName
                ? firebaseUser.displayName.charAt(0).toUpperCase()
                : 'M'}
            </div>
            <div>
              <h2 className="font-editorial text-xl font-semibold text-[#143D30]">
                {firebaseUser
                  ? firebaseUser.displayName || firebaseUser.email
                  : 'Acesse ou Cadastre sua Conta de Morador'}
              </h2>
              <p className="text-xs text-[#242424]/70">
                {firebaseUser
                  ? `UID: ${firebaseUser.uid} · E-mail verificado: ${
                      firebaseUser.emailVerified ? 'Sim' : 'Pendente'
                    }`
                  : 'Suporte a E-mail e Senha, Recuperação de Senha e Login Google'}
              </p>
              <p className="text-xs text-[#39775B] font-medium mt-0.5">
                Perfil RBAC: {ROLE_LABELS[activeRole]} · Estado cadastral:{' '}
                <strong>{APPROVAL_STATUS_LABELS[approvalStatus]}</strong>
              </p>
            </div>
          </div>

          {firebaseUser && (
            <button
              type="button"
              onClick={() => void logout()}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-red-300 text-red-800 text-xs font-semibold hover:bg-red-50 inline-flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Encerrar Sessão</span>
            </button>
          )}
        </div>

        {/* Alerta de Verificação de E-mail quando autenticado mas não verificado */}
        {firebaseUser && !firebaseUser.emailVerified && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex flex-wrap items-center justify-between gap-4 text-xs text-amber-900">
            <div className="flex items-start gap-2.5">
              <MailCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <strong className="block">Verificação de E-mail Obrigatória (Seção 8):</strong>
                Nossas regras Zero-Trust do Cloud Firestore exigem{' '}
                <code className="font-mono">email_verified == true</code> para gravar documentos cadastrais.
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                void resendVerification().then(() =>
                  setAuthFeedback({
                    type: 'success',
                    message: 'Novo link de verificação enviado para seu e-mail.',
                  }),
                )
              }
              className="px-4 py-2 rounded-xl bg-amber-900 text-white font-semibold hover:bg-amber-800 cursor-pointer"
            >
              Reenviar E-mail de Verificação
            </button>
          </div>
        )}

        {/* Formulário de Login / Cadastro / Recuperação quando não autenticado */}
        {!firebaseUser && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              {/* Abas de Modo de Autenticação */}
              <div className="flex items-center gap-1.5 bg-[#F5F2E9] p-1 rounded-xl w-fit">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthFeedback(null);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-[#143D30] text-[#F5F2E9]'
                      : 'text-[#242424]/75 hover:text-[#143D30]'
                  }`}
                >
                  Login com E-mail
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthFeedback(null);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    authMode === 'register'
                      ? 'bg-[#143D30] text-[#F5F2E9]'
                      : 'text-[#242424]/75 hover:text-[#143D30]'
                  }`}
                >
                  Novo Cadastro
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('reset');
                    setAuthFeedback(null);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    authMode === 'reset'
                      ? 'bg-[#143D30] text-[#F5F2E9]'
                      : 'text-[#242424]/75 hover:text-[#143D30]'
                  }`}
                >
                  Recuperar Senha
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3">
                {authMode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-[#242424]/80 mb-1">
                      Nome completo
                    </label>
                    <input
                      type="text"
                      required
                      value={authFullName}
                      onChange={(e) => setAuthFullName(e.target.value)}
                      placeholder="Ex: Ana Paula Silveira"
                      className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-3.5 py-2.5 text-xs text-[#242424]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#242424]/80 mb-1">
                    E-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="seu.email@exemplo.com.br"
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-3.5 py-2.5 text-xs text-[#242424]"
                  />
                </div>

                {authMode !== 'reset' && (
                  <div>
                    <label className="block text-xs font-medium text-[#242424]/80 mb-1">
                      Senha (mínimo 6 caracteres)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-3.5 py-2.5 text-xs text-[#242424]"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full min-h-[44px] rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {authMode === 'login' && (
                    <>
                      <LogIn className="w-4 h-4 text-[#C8AD77]" />
                      <span>Entrar com E-mail e Senha</span>
                    </>
                  )}
                  {authMode === 'register' && (
                    <>
                      <UserPlus className="w-4 h-4 text-[#C8AD77]" />
                      <span>Criar Conta e Enviar Verificação</span>
                    </>
                  )}
                  {authMode === 'reset' && (
                    <>
                      <KeyRound className="w-4 h-4 text-[#C8AD77]" />
                      <span>Enviar Link de Recuperação de Senha</span>
                    </>
                  )}
                </button>
              </form>
            </div>

            <div className="lg:col-span-5 rounded-2xl bg-[#F5F2E9] p-5 border border-[#143D30]/10 space-y-4">
              <div className="text-xs font-semibold text-[#143D30]">
                Autenticação Rápida com E-mail Verificado
              </div>
              <p className="text-xs text-[#242424]/75 leading-relaxed">
                O login com conta Google já entrega o token com{' '}
                <code className="font-mono">email_verified == true</code>, permitindo testar imediatamente a gravação real no Cloud Firestore.
              </p>
              <button
                type="button"
                disabled={authLoading}
                onClick={() => void handleGoogleLogin()}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-[#143D30]/20 text-[#143D30] text-xs font-semibold hover:bg-[#143D30] hover:text-[#F5F2E9] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-[#39775B]" />
                <span>Continuar com Google (Firebase Auth)</span>
              </button>
            </div>
          </div>
        )}

        {/* Feedback de Autenticação & Guia de Ativação do Provedor E-mail/Senha */}
        {authFeedback && (
          <div
            className={`rounded-2xl p-4 text-xs space-y-2 ${
              authFeedback.type === 'success'
                ? 'bg-emerald-900/10 text-[#143D30] border border-[#39775B]/30'
                : authFeedback.type === 'provider_guide'
                  ? 'bg-amber-50 text-amber-950 border border-amber-300'
                  : 'bg-red-50 text-red-900 border border-red-200'
            }`}
          >
            <div className="flex items-start gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authFeedback.message}</span>
            </div>
            {authFeedback.type === 'provider_guide' && (
              <div className="pl-6 space-y-1.5 text-[#242424]/80">
                <p>
                  Para habilitar o cadastro com E-mail e Senha no projeto Firebase{' '}
                  <code className="font-mono">{FIREBASE_RUNTIME_INFO.projectId}</code>:
                </p>
                <ol className="list-decimal list-inside space-y-1">
                  <li>
                    Acesse o Console do Firebase em{' '}
                    <code className="font-mono">
                      https://console.firebase.google.com/project/{FIREBASE_RUNTIME_INFO.projectId}/authentication/providers
                    </code>
                  </li>
                  <li>
                    Clique em <strong>E-mail/senha</strong>, ative a chave{' '}
                    <strong>Ativar</strong> e clique em <strong>Salvar</strong>.
                  </li>
                  <li>
                    Enquanto isso, você pode autenticar imediatamente usando o botão{' '}
                    <strong>Continuar com Google</strong> ao lado.
                  </li>
                </ol>
              </div>
            )}
          </div>
        )}
      </section>

      {/* =====================================================================
          BLOCO 2: FORMULÁRIO CADASTRAL DO MORADOR (Seção 8 — Isolado por LGPD)
          ===================================================================== */}
      <section className="rounded-3xl bg-white border border-[#143D30]/10 p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#143D30]/10 pb-4">
          <div>
            <h2 className="font-editorial text-xl font-semibold text-[#143D30]">
              Ficha Cadastral do Morador ({activeTenant.name})
            </h2>
            <p className="text-xs text-[#242424]/70 mt-0.5">
              Dados gravados na coleção isolada{' '}
              <code className="font-mono">
                /tenants/{activeTenant.tenantId}/residentsPrivate/&#123;userId&#125;
              </code>
            </p>
          </div>

          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#39775B]">
            <ShieldCheck className="w-4 h-4" />
            <span>Minimização LGPD: Sem coleta de CPF</span>
          </div>
        </div>

        <form onSubmit={handleSaveResidentForm} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#242424]/80 mb-1">
                Nome *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Seu nome completo"
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-3.5 py-2.5 text-xs text-[#242424]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#242424]/80 mb-1">
                Lote *
              </label>
              <input
                type="text"
                required
                minLength={1}
                maxLength={18}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                readOnly={lotLocked}
                aria-readonly={lotLocked}
                value={lote}
                onChange={(e) => {
                  if (!lotLocked) setLote(e.target.value);
                }}
                placeholder="Ex: G7"
                className={`w-full rounded-xl border px-3.5 py-2.5 text-xs ${
                  lotLocked
                    ? 'border-[#143D30]/15 bg-[#ECE7DA]/70 text-[#242424]/75 cursor-not-allowed'
                    : 'border-[#143D30]/20 bg-[#F5F2E9] text-[#242424]'
                }`}
              />
              {lotLocked && (
                <p className="mt-1 text-[11px] text-[#242424]/65 inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  O lote não pode ser alterado após o cadastro. Para corrigir, fale com a
                  administração.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#242424]/80 mb-1">
                Celular *
              </label>
              <input
                type="tel"
                required
                minLength={8}
                maxLength={32}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(51) 99999-0000"
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-3.5 py-2.5 text-xs text-[#242424]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#242424]/80 mb-1">
                E-mail *
              </label>
              <input
                type="email"
                required
                value={firebaseUser?.email || email}
                onChange={(e) => setEmail(e.target.value)}
                readOnly={Boolean(firebaseUser?.email)}
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-3.5 py-2.5 text-xs text-[#242424]"
              />
            </div>
          </div>

          {/* Bloqueio de Autoalteração de Autorização (Seção 8) */}
          <div className="rounded-2xl bg-[#ECE7DA] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[#143D30]">
              <Lock className="w-4 h-4 text-[#39775B] shrink-0" />
              <span>
                <strong>Trava de Segurança RBAC:</strong> Vínculo (<code className="font-mono">{activeTenant.tenantId}</code>), perfil (<code className="font-mono">{activeRole}</code>) e status (<code className="font-mono">{approvalStatus}</code>) são protegidos por <code className="font-mono">firestore.rules</code> contra autoalteração pelo morador.
              </span>
            </div>
            {residentMembership && (
              <span className="font-mono text-[11px] text-[#39775B] font-semibold">
                Sincronizado no Firestore
              </span>
            )}
          </div>

          {profileFeedback && (
            <div
              className={`rounded-xl p-3.5 text-xs font-medium flex items-start gap-2 ${
                profileFeedback.ok
                  ? 'bg-emerald-900/10 text-[#143D30]'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
              <span>{profileFeedback.message}</span>
            </div>
          )}

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4 text-[#C8AD77]" />
              <span>
                {savingProfile
                  ? 'Gravando no Cloud Firestore...'
                  : 'Salvar Cadastro no Cloud Firestore'}
              </span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
