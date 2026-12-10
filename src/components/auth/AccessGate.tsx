/**
 * CHÁCARA CONECTA — PORTAL DE ACESSO EXCLUSIVO (LOGIN, CADASTRO E APROVAÇÃO)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Bloqueia integralmente o acesso ao aplicativo para visitantes não autenticados
 * ou cadastros ainda não aprovados pela administração da comunidade.
 * Exibe apenas Login, Solicitação de Cadastro (enviada para aprovação) ou
 * o status atual do cadastro (verificação de e-mail, aguardando aprovação,
 * rejeitado ou suspenso).
 */

import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  KeyRound,
  Leaf,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  MailCheck,
  RefreshCw,
  Save,
  ShieldCheck,
  UserCheck,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  APPROVAL_STATUS_LABELS,
  ApprovalStatus,
  ROLE_LABELS,
  UserRole,
} from '../../domain/models';
import { useTenant } from '../../context/TenantContext';
import { isBootstrappedSuperAdminEmail } from '../../services/residentService';
import { FIREBASE_RUNTIME_INFO } from '../../services/firebase';
import { logTechnicalError, toFriendlyErrorMessage } from '../../services/errorMessages';
import { stripLotPrefix, validateLotIdentifier } from '../../domain/models';
import { BrandLogo, BrandSymbol, ModtraxFooter, PWAInstallCallout } from '../ui/DesignSystem';

type GateAuthMode = 'login' | 'register' | 'reset';

interface AccessGateProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
  areaLabel?: string;
}

export const AccessGate: React.FC<AccessGateProps> = ({
  children,
  allowedRoles,
  areaLabel,
}) => {
  const {
    activeTenant,
    firebaseUser,
    authReady,
    profileLoading,
    activeRole,
    approvalStatus,
    residentMembership,
    residentPrivateProfile,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    resendVerification,
    refreshCurrentUserProfile,
    saveResidentRegistration,
    logout,
  } = useTenant();

  const [authMode, setAuthMode] = useState<GateAuthMode>('login');
  const [authFullName, setAuthFullName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<{
    type: 'success' | 'error' | 'provider_guide';
    message: string;
  } | null>(null);

  // Campos da Ficha Cadastral de Morador (apenas Nome, Lote, Celular e E-mail)
  const [fullName, setFullName] = useState('');
  const [lote, setLote] = useState('');
  const [phone, setPhone] = useState('');
  const [savingRegistration, setSavingRegistration] = useState(false);
  const [registrationFeedback, setRegistrationFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Estados auxiliares para tela de espera / verificação
  const [editingPendingRegistration, setEditingPendingRegistration] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusCheckMessage, setStatusCheckMessage] = useState<string | null>(null);

  // BUG-001: o formulário pertence a UMA conta. Ao trocar de conta (ou sair) na mesma
  // aba, todos os campos são zerados — nunca reaproveitar nome, lote ou celular de
  // outro usuário (ex.: Master → morador). O perfil só preenche o formulário se for
  // do próprio UID autenticado.
  const formOwnerUid = useRef<string | null>(null);
  useEffect(() => {
    const uid = firebaseUser?.uid ?? null;
    if (formOwnerUid.current !== uid) {
      formOwnerUid.current = uid;
      setFullName('');
      setLote('');
      setPhone('');
      setRegistrationFeedback(null);
      setEditingPendingRegistration(false);
      setStatusCheckMessage(null);
    }
    if (residentPrivateProfile && uid && residentPrivateProfile.userId === uid) {
      setFullName(residentPrivateProfile.fullName);
      setPhone(residentPrivateProfile.phone);
      setLote(stripLotPrefix(residentPrivateProfile.houseNumber));
    } else if (firebaseUser) {
      setFullName((prev) => prev || firebaseUser.displayName || '');
    }
  }, [firebaseUser, residentPrivateProfile]);

  // TRAVA DO LOTE: depois do primeiro envio, o morador não altera o lote (só a administração).
  const lotLocked = Boolean(
    firebaseUser &&
      residentPrivateProfile &&
      residentPrivateProfile.userId === firebaseUser.uid &&
      residentPrivateProfile.houseNumber &&
      !isBootstrappedSuperAdminEmail(firebaseUser.email),
  );

  const isSuperAdminAccount = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      isBootstrappedSuperAdminEmail(firebaseUser.email),
  );

  // 1. Tela de carregamento inicial (nenhum dado do app é renderizado antes da checagem)
  if (!authReady || profileLoading) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F1F6F6] text-[#16232D]">
        <main className="flex-1 flex flex-col items-center justify-center px-6 py-12">
          <BrandLogo className="w-40 mb-2" priority />
          <h1 className="sr-only">Chácara Conecta</h1>
          <p className="text-sm text-[#16232D]/70 mt-1">{activeTenant.name}</p>
          <div className="mt-6 inline-flex items-center gap-2 text-xs text-[#2F7D24] font-medium">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Verificando seu acesso à comunidade...</span>
          </div>
        </main>
        <ModtraxFooter />
      </div>
    );
  }

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthFeedback(null);

    try {
      if (authMode === 'login') {
        await signInWithEmail(authEmail, authPassword);
      } else if (authMode === 'register') {
        await registerWithEmail(authFullName, authEmail, authPassword);
        setAuthFeedback({
          type: 'success',
          message:
            'Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme-o para preencher seus dados residenciais e solicitar aprovação.',
        });
      } else if (authMode === 'reset') {
        await sendPasswordReset(authEmail);
        setAuthFeedback({
          type: 'success',
          message:
            'Enviamos um link de recuperação de senha para o seu e-mail. Verifique sua caixa de entrada e spam.',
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
            'O acesso com e-mail e senha está temporariamente indisponível. Use o botão Google ou fale com a administração da comunidade.',
        });
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setAuthFeedback({
          type: 'error',
          message: 'E-mail ou senha incorretos. Confira seus dados ou solicite um novo cadastro.',
        });
      } else if (code === 'auth/email-already-in-use') {
        setAuthFeedback({
          type: 'error',
          message:
            'Este e-mail já possui conta cadastrada. Troque para a aba "Entrar" para fazer login.',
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

  const handleGoogleAuth = async () => {
    setAuthLoading(true);
    setAuthFeedback(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthFeedback({
          type: 'error',
          message: 'A janela de login do Google foi fechada antes da conclusão.',
        });
      } else {
        logTechnicalError('auth.google', err, { hostname: window.location.hostname });
        setAuthFeedback({
          type: 'error',
          message: toFriendlyErrorMessage(
            err,
            'Não foi possível concluir o acesso com Google. Tente novamente.',
          ),
        });
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRegistration(true);
    setRegistrationFeedback(null);

    const cleanLote = stripLotPrefix(lote);
    const lotError = lotLocked ? null : validateLotIdentifier(cleanLote);
    if (lotError) {
      setRegistrationFeedback({ ok: false, message: lotError });
      setSavingRegistration(false);
      return;
    }

    const res = await saveResidentRegistration({
      fullName: fullName.trim(),
      email: firebaseUser?.email || '',
      phone: phone.trim(),
      street: activeTenant.name,
      houseNumber: cleanLote ? `Lote ${cleanLote}` : '',
      photoUrl: '',
      commPush: true,
      commEmail: true,
      commWhatsapp: true,
      lgpdConsent: true,
    });
    setRegistrationFeedback(res);
    setSavingRegistration(false);
    if (res.ok) {
      setEditingPendingRegistration(false);
    }
  };

  const handleCheckStatusNow = async () => {
    setCheckingStatus(true);
    setStatusCheckMessage(null);
    try {
      const res = await refreshCurrentUserProfile();
      if (!res.emailVerified) {
        setStatusCheckMessage(
          'Seu e-mail ainda consta como não verificado. Clique no link enviado à sua caixa de entrada e tente novamente.',
        );
      } else if (res.approvalStatus === ApprovalStatus.PENDING_APPROVAL) {
        setStatusCheckMessage(
          'Seu cadastro continua em análise pela administração da comunidade. Assim que for aprovado, seu acesso será liberado.',
        );
      } else if (res.approvalStatus !== ApprovalStatus.APPROVED) {
        setStatusCheckMessage(
          `Status atual do cadastro: ${APPROVAL_STATUS_LABELS[res.approvalStatus]}.`,
        );
      }
    } finally {
      setCheckingStatus(false);
    }
  };

  // =========================================================================
  // 2. VISITANTE SEM LOGIN: APENAS LOGIN OU SOLICITAÇÃO DE CADASTRO
  // =========================================================================
  if (!firebaseUser) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F1F6F6] text-[#16232D]">
        <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
          <div className="w-full max-w-4xl rounded-3xl overflow-hidden bg-white border border-[#0B3B5A]/15 shadow-sm grid grid-cols-1 lg:grid-cols-12">
            {/* Painel Institucional Esquerdo (Apenas boas-vindas, zero dados internos) */}
            <div className="lg:col-span-5 bg-[#F1F6F6] border-b lg:border-b-0 lg:border-r border-[#0B3B5A]/10 p-7 sm:p-9 flex flex-col justify-between gap-8">
              <div className="space-y-6">
                <div className="flex flex-col items-center text-center">
                  <BrandLogo className="w-44 sm:w-52" priority />
                  <p className="mt-3 text-sm font-semibold text-[#2F7D24]">{activeTenant.name}</p>
                </div>

                <div className="space-y-2">
                  <h1 className="font-editorial text-2xl font-extrabold leading-snug text-[#0B3B5A]">
                    Acesso exclusivo para moradores
                  </h1>
                  <p className="text-sm text-[#16232D]/75 leading-relaxed">
                    Para proteger a privacidade de quem mora na{' '}
                    <strong className="text-[#0B3B5A]">{activeTenant.name}</strong>, o conteúdo do
                    aplicativo só aparece depois do login com cadastro aprovado pela administração.
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-5 border-t border-[#0B3B5A]/10 text-sm text-[#16232D]/80">
                <div className="flex items-start gap-2.5">
                  <UserPlus className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0B3B5A]">Novo por aqui?</strong> Crie seu acesso e envie
                    seus dados para aprovação.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#1B9AAA] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#0B3B5A]">Privacidade:</strong> não pedimos CPF nem
                    documentos pessoais.
                  </span>
                </div>
                <PWAInstallCallout />
              </div>
            </div>

            {/* Painel Direito: Apenas Login ou Cadastro */}
            <div className="lg:col-span-7 p-6 sm:p-9 space-y-6">
              {/* Seletor Entrar / Cadastrar */}
              <div className="flex items-center gap-1.5 bg-[#F1F6F6] p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthFeedback(null);
                  }}
                  className={`flex-1 min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    authMode === 'login' || authMode === 'reset'
                      ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                      : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
                  }`}
                >
                  Já tenho cadastro (Entrar)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthFeedback(null);
                  }}
                  className={`flex-1 min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    authMode === 'register'
                      ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                      : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
                  }`}
                >
                  Solicitar Cadastro
                </button>
              </div>

              {authMode === 'register' && (
                <div className="rounded-2xl bg-[#F1F6F6] border border-[#0B3B5A]/10 p-4 text-xs text-[#16232D]/80 leading-relaxed">
                  <strong className="text-[#0B3B5A] block mb-1">Como funciona o cadastro:</strong>
                  1. Crie seu acesso com Google ou e-mail e senha.
                  <br />
                  2. Informe apenas seu nome, lote, celular e e-mail.
                  <br />
                  3. Sua solicitação vai para a fila de aprovação da administração.
                </div>
              )}

              {/* Acesso rápido com Google (Login ou Início do Cadastro) */}
              {authMode !== 'reset' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => void handleGoogleAuth()}
                    className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogIn className="w-4 h-4 text-[#8BC34A]" />
                    <span>
                      {authLoading
                        ? 'Conectando...'
                        : authMode === 'register'
                          ? 'Cadastrar com Google (mais rápido)'
                          : 'Entrar com Google'}
                    </span>
                  </button>

                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-[#0B3B5A]/10" />
                    <span className="mx-3 text-[11px] text-[#16232D]/50">
                      ou com e-mail e senha
                    </span>
                    <div className="flex-grow border-t border-[#0B3B5A]/10" />
                  </div>
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                {authMode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-[#16232D]/80 mb-1">
                      Nome completo *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      value={authFullName}
                      onChange={(e) => setAuthFullName(e.target.value)}
                      placeholder="Ex: Ana Paula Silveira"
                      className="w-full min-h-[44px] rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6] px-3.5 py-2.5 text-xs text-[#16232D]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#16232D]/80 mb-1">
                    E-mail *
                  </label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="seu.email@exemplo.com.br"
                    className="w-full min-h-[44px] rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6] px-3.5 py-2.5 text-xs text-[#16232D]"
                  />
                </div>

                {authMode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-[#16232D]/80">
                        Senha {authMode === 'register' ? '(mínimo 6 caracteres)' : ''} *
                      </label>
                      {authMode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('reset');
                            setAuthFeedback(null);
                          }}
                          className="text-[11px] font-medium text-[#2F7D24] hover:underline cursor-pointer"
                        >
                          Esqueci minha senha
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full min-h-[44px] rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6] px-3.5 py-2.5 text-xs text-[#16232D]"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full min-h-[46px] rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-xs font-semibold hover:bg-[#9DD05E] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {authMode === 'login' && (
                    <>
                      <LogIn className="w-4 h-4" />
                      <span>Entrar com E-mail e Senha</span>
                    </>
                  )}
                  {authMode === 'register' && (
                    <>
                      <UserPlus className="w-4 h-4" />
                      <span>Criar Conta e Continuar Cadastro</span>
                    </>
                  )}
                  {authMode === 'reset' && (
                    <>
                      <KeyRound className="w-4 h-4" />
                      <span>Enviar Link de Recuperação</span>
                    </>
                  )}
                </button>

                {authMode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setAuthFeedback(null);
                    }}
                    className="w-full text-center text-xs font-medium text-[#2F7D24] hover:underline pt-1 cursor-pointer"
                  >
                    Voltar para o login
                  </button>
                )}
              </form>

              {authFeedback && (
                <div
                  className={`rounded-2xl p-4 text-xs space-y-2 ${
                    authFeedback.type === 'success'
                      ? 'bg-emerald-900/10 text-[#0B3B5A] border border-[#2F7D24]/30'
                      : authFeedback.type === 'provider_guide'
                        ? 'bg-amber-50 text-amber-950 border border-amber-300'
                        : 'bg-red-50 text-red-900 border border-red-200'
                  }`}
                >
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{authFeedback.message}</span>
                  </div>
                </div>
              )}
              {/* Acesso Master (Super Admin MODTRAX) via Firebase Auth real */}
              <div className="pt-4 border-t border-[#0B3B5A]/10">
                <div className="rounded-2xl bg-[#F8FBFB] border border-[#8BC34A]/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 text-xs">
                    <div className="font-semibold text-[#0B3B5A] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#2F7D24]" />
                      <span>Acesso Master (Gestão)</span>
                    </div>
                    <p className="text-[11px] text-[#16232D]/70 leading-relaxed">
                      Exclusivo para a administração: entre com a conta Google autorizada para gerenciar o app e aprovar moradores.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => void handleGoogleAuth()}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-50 shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-[#8BC34A]" />
                    <span>Entrar como Master</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </main>
        <ModtraxFooter />
      </div>
    );
  }

  // =========================================================================
  // 3. AUTENTICADO MAS E-MAIL AINDA NÃO VERIFICADO
  // =========================================================================
  if (!firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F1F6F6] text-[#16232D]">
        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="w-full max-w-lg rounded-3xl bg-white border border-[#0B3B5A]/15 shadow-sm p-7 sm:p-9 space-y-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto">
              <MailCheck className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                Confirme seu e-mail para continuar
              </h1>
              <p className="text-xs sm:text-sm text-[#16232D]/75 leading-relaxed">
                Enviamos um link de verificação para{' '}
                <strong className="text-[#0B3B5A]">{firebaseUser.email}</strong>. Abra sua caixa de
                entrada (ou pasta de spam), clique no link e volte aqui para enviar seu cadastro
                para aprovação.
              </p>
            </div>

            {statusCheckMessage && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 text-left">
                {statusCheckMessage}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={checkingStatus}
                onClick={() => void handleCheckStatusNow()}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 text-[#8BC34A] ${checkingStatus ? 'animate-spin' : ''}`} />
                <span>{checkingStatus ? 'Verificando...' : 'Já confirmei meu e-mail'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void resendVerification()
                    .then(() =>
                      setStatusCheckMessage('Novo link de confirmação enviado para o seu e-mail.'),
                    )
                    .catch((err) => {
                      logTechnicalError('auth.resendVerification', err);
                      setStatusCheckMessage(
                        'Aguarde alguns instantes antes de solicitar outro e-mail de verificação.',
                      );
                    })
                }
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F1F6F6] border border-[#0B3B5A]/15 text-[#0B3B5A] text-xs font-semibold hover:bg-[#E1ECEC] cursor-pointer"
              >
                Reenviar e-mail de verificação
              </button>

              <button
                type="button"
                onClick={() => void logout()}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-red-800 hover:bg-red-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sair e usar outra conta</span>
              </button>
            </div>
          </div>
        </main>
        <ModtraxFooter />
      </div>
    );
  }

  // =========================================================================
  // 4. VERIFICADO, MAS AINDA SEM FICHA CADASTRAL ENVIADA (OU EDITANDO PENDENTE)
  // =========================================================================
  const needsRegistrationSubmission =
    !isSuperAdminAccount && (!residentMembership || editingPendingRegistration);

  if (needsRegistrationSubmission) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F1F6F6] text-[#16232D]">
        <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-10">
          <div className="w-full max-w-2xl rounded-3xl bg-white border border-[#0B3B5A]/15 shadow-sm p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#0B3B5A]/10 pb-5">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#2F7D24]">
                  <UserCheck className="w-4 h-4" />
                  <span>{activeTenant.name} · Solicitação de Acesso</span>
                </div>
                <h1 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                  Complete seu Cadastro para Aprovação
                </h1>
                <p className="text-xs text-[#16232D]/75 leading-relaxed">
                  Preencha seus dados residenciais abaixo. Seu cadastro será encaminhado para
                  aprovação da administração da comunidade.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void logout()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-red-200 text-red-800 text-xs font-semibold hover:bg-red-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            </div>

            <form onSubmit={handleSubmitRegistration} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#16232D]/80 mb-1">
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
                    className="w-full min-h-[44px] rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6] px-3.5 py-2.5 text-xs text-[#16232D]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#16232D]/80 mb-1">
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
                    className={`w-full min-h-[44px] rounded-xl border px-3.5 py-2.5 text-xs ${
                      lotLocked
                        ? 'border-[#0B3B5A]/15 bg-[#E1ECEC]/70 text-[#16232D]/75 cursor-not-allowed'
                        : 'border-[#0B3B5A]/20 bg-[#F1F6F6] text-[#16232D]'
                    }`}
                  />
                  {lotLocked && (
                    <p className="mt-1 text-[11px] text-[#16232D]/65 inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      O lote não pode ser alterado após o cadastro. Para corrigir, fale com a
                      administração.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#16232D]/80 mb-1">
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
                    className="w-full min-h-[44px] rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6] px-3.5 py-2.5 text-xs text-[#16232D]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#16232D]/80 mb-1">
                    E-mail *
                  </label>
                  <input
                    type="email"
                    readOnly
                    value={firebaseUser.email || ''}
                    className="w-full min-h-[44px] rounded-xl border border-[#0B3B5A]/15 bg-[#E1ECEC]/70 px-3.5 py-2.5 text-xs text-[#16232D]/75"
                  />
                </div>
              </div>

              {registrationFeedback && (
                <div
                  className={`rounded-xl p-3.5 text-xs font-medium flex items-start gap-2 ${
                    registrationFeedback.ok
                      ? 'bg-emerald-900/10 text-[#0B3B5A]'
                      : 'bg-red-50 text-red-800 border border-red-200'
                  }`}
                >
                  {registrationFeedback.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  )}
                  <span>{registrationFeedback.message}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-3">
                {editingPendingRegistration && (
                  <button
                    type="button"
                    onClick={() => setEditingPendingRegistration(false)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#0B3B5A]/20 text-[#0B3B5A] text-xs font-semibold hover:bg-black/5 cursor-pointer"
                  >
                    Cancelar edição
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingRegistration}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-50 transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4 text-[#8BC34A]" />
                  <span>
                    {savingRegistration
                      ? 'Enviando solicitação...'
                      : editingPendingRegistration
                        ? 'Atualizar Dados do Cadastro'
                        : 'Enviar Cadastro para Aprovação'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </main>
        <ModtraxFooter />
      </div>
    );
  }

  // =========================================================================
  // 5. CADASTRO ENVIADO, MAS NÃO APROVADO (PENDENTE / REJEITADO / SUSPENSO)
  // =========================================================================
  const isApproved = isSuperAdminAccount || approvalStatus === ApprovalStatus.APPROVED;

  if (!isApproved) {
    const isPending = approvalStatus === ApprovalStatus.PENDING_APPROVAL;
    const isRejected = approvalStatus === ApprovalStatus.REJECTED;

    return (
      <div className="min-h-screen flex flex-col bg-[#F1F6F6] text-[#16232D]">
        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="w-full max-w-lg rounded-3xl bg-white border border-[#0B3B5A]/15 shadow-sm p-7 sm:p-9 space-y-6">
            <div className="text-center space-y-3">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto ${
                  isPending
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-red-100 text-red-800'
                }`}
              >
                {isPending ? <Clock className="w-7 h-7" /> : <XCircle className="w-7 h-7" />}
              </div>

              <div className="text-xs font-semibold uppercase tracking-wide text-[#2F7D24]">
                {activeTenant.name}
              </div>

              <h1 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                {isPending
                  ? 'Cadastro enviado — Aguardando aprovação'
                  : isRejected
                    ? 'Cadastro não aprovado'
                    : 'Acesso temporariamente suspenso'}
              </h1>

              <p className="text-xs sm:text-sm text-[#16232D]/75 leading-relaxed">
                {isPending
                  ? 'Recebemos sua solicitação de cadastro. A administração da comunidade validará seus dados residenciais para liberar o acesso completo ao aplicativo.'
                  : isRejected
                    ? 'Sua solicitação de cadastro não foi aprovada pela administração. Caso acredite que houve algum engano, entre em contato com a gestão da Chácara das Nascentes.'
                    : 'Seu acesso ao aplicativo encontra-se suspenso no momento. Entre em contato com a administração da comunidade para mais informações.'}
              </p>
            </div>

            {residentPrivateProfile && (
              <div className="rounded-2xl bg-[#F1F6F6] border border-[#0B3B5A]/10 p-4 text-xs space-y-1.5">
                <div className="font-semibold text-[#0B3B5A]">Dados enviados:</div>
                <div className="text-[#16232D]/80">
                  <strong>Nome:</strong> {residentPrivateProfile.fullName}
                </div>
                <div className="text-[#16232D]/80">
                  <strong>Lote:</strong> {residentPrivateProfile.houseNumber}
                </div>
                <div className="text-[#16232D]/80">
                  <strong>Celular:</strong> {residentPrivateProfile.phone}
                </div>
                <div className="text-[#16232D]/80">
                  <strong>E-mail:</strong> {residentPrivateProfile.email}
                </div>
                <div className="text-[#16232D]/80">
                  <strong>Status:</strong> {APPROVAL_STATUS_LABELS[approvalStatus]}
                </div>
              </div>
            )}

            {statusCheckMessage && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                {statusCheckMessage}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={checkingStatus}
                onClick={() => void handleCheckStatusNow()}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 text-[#8BC34A] ${checkingStatus ? 'animate-spin' : ''}`}
                />
                <span>
                  {checkingStatus ? 'Verificando aprovação...' : 'Verificar se já fui aprovado'}
                </span>
              </button>

              {isPending && (
                <button
                  type="button"
                  onClick={() => setEditingPendingRegistration(true)}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F1F6F6] border border-[#0B3B5A]/15 text-[#0B3B5A] text-xs font-semibold hover:bg-[#E1ECEC] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4 text-[#2F7D24]" />
                  <span>Corrigir meus dados cadastrais</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void logout()}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-red-800 hover:bg-red-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sair da conta</span>
              </button>
            </div>
          </div>
        </main>
        <ModtraxFooter />
      </div>
    );
  }

  // =========================================================================
  // 6. VERIFICAÇÃO DE PERFIL PARA ÁREAS RESTRITAS (/admin, /super-admin)
  // =========================================================================
  if (
    allowedRoles &&
    allowedRoles.length > 0 &&
    !isSuperAdminAccount &&
    !allowedRoles.includes(activeRole)
  ) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F1F6F6] text-[#16232D]">
        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="w-full max-w-md rounded-3xl bg-white border border-[#0B3B5A]/15 shadow-sm p-8 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[#0B3B5A] text-[#8BC34A] flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                Área restrita à gestão
              </h1>
              <p className="text-xs sm:text-sm text-[#16232D]/75 leading-relaxed">
                Seu perfil atual é <strong>{ROLE_LABELS[activeRole]}</strong> e não possui permissão
                para acessar {areaLabel || 'esta área administrativa'}.
              </p>
            </div>
            <Link
              to="/"
              className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] inline-flex items-center justify-center"
            >
              Voltar para o Aplicativo dos Moradores
            </Link>
          </div>
        </main>
        <ModtraxFooter />
      </div>
    );
  }

  return <>{children}</>;
};
