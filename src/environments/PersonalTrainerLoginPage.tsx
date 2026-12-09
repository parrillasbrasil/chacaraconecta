/**
 * CHÁCARA CONECTA — LOGIN EXCLUSIVO DO PORTAL DO PERSONAL TRAINER (CICLO C23)
 * Rota: /academia/personal/login
 * Desenvolvido por MODTRAX | Versão 1.2.0
 *
 * Reutiliza integralmente a autenticação individual do Firebase Auth já existente.
 * Após autenticar, valida no backend (POST /api/v1/gym/personal/verify-session)
 * a capacidade profissional, o status do cadastro de morador e o CREF verificado.
 */

import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  Dumbbell,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import {
  APP_VERSION,
  GYM_CREF_BADGE_DISCLAIMER,
  GYM_PORTAL_INDEPENDENCE_NOTICE,
  GymPersonalBackendVerification,
} from '../domain/models';

export const PersonalTrainerLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    activeTenant,
    firebaseUser,
    authReady,
    signInWithEmail,
    sendPasswordReset,
    resendVerification,
    refreshCurrentUserProfile,
    verifyPersonalPortalSession,
    logout,
  } = useTenant();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(
    null,
  );
  const [backendResult, setBackendResult] = useState<GymPersonalBackendVerification | null>(null);

  const runBackendVerification = async () => {
    setVerifying(true);
    setFeedback(null);
    try {
      const res = await verifyPersonalPortalSession();
      setBackendResult(res);
      if (res.authorized) {
        navigate('/academia/personal', { replace: true });
      }
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (!authReady) return;
    if (firebaseUser) {
      void runBackendVerification();
    } else {
      setBackendResult(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, firebaseUser?.uid, firebaseUser?.emailVerified]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!email.trim() || !password) {
      setFeedback({ type: 'error', text: 'Informe seu e-mail individual e sua senha.' });
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmail(email.trim(), password);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível entrar.';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!email.trim()) {
      setFeedback({ type: 'error', text: 'Informe o e-mail cadastrado para receber o link de recuperação.' });
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordReset(email.trim());
      setFeedback({
        type: 'success',
        text: 'Link de recuperação enviado. Verifique sua caixa de entrada e spam.',
      });
      setResetMode(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao solicitar recuperação de senha.';
      setFeedback({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendEmail = async () => {
    setFeedback(null);
    try {
      await resendVerification();
      setFeedback({
        type: 'success',
        text: 'E-mail de verificação reenviado. Após confirmar no link recebido, clique em "Verificar acesso novamente".',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao reenviar verificação.',
      });
    }
  };

  const handleRefreshAndRecheck = async () => {
    setVerifying(true);
    try {
      await refreshCurrentUserProfile();
      await runBackendVerification();
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F2E9] text-[#143D30] flex flex-col">
      {/* Barra superior limpa */}
      <header className="bg-[#143D30] text-white border-b border-[#39775B]/40">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#C8AD77] text-[#143D30] flex items-center justify-center shrink-0">
              <Dumbbell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[0.14em] text-[#C8AD77] font-semibold truncate">
                Academia Conecta · {activeTenant.name}
              </p>
              <h1 className="text-sm sm:text-base font-semibold truncate">
                Portal do Personal Trainer
              </h1>
            </div>
          </div>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#F5F2E9] hover:text-[#C8AD77] transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Área do Morador</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Coluna institucional e critérios de acesso */}
          <section className="lg:col-span-5 bg-[#143D30] text-[#F5F2E9] rounded-2xl p-6 sm:p-7 space-y-5 shadow-sm">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-[#C8AD77] font-semibold">
                Acesso Profissional Individual
              </p>
              <h2 className="mt-2 text-2xl font-bold leading-tight">
                Ambiente exclusivo para Personal Trainers moradores
              </h2>
              <p className="mt-2.5 text-sm text-[#F5F2E9]/80 leading-relaxed">
                Utilize sua mesma conta individual do Chácara Conecta. Após o login, você poderá
                alternar livremente entre a Área do Morador e o Portal do Personal Trainer.
              </p>
            </div>

            <div className="border-t border-white/15 pt-4 space-y-3 text-sm">
              <p className="font-semibold text-[#C8AD77] text-xs uppercase tracking-wider">
                Requisitos validados no servidor
              </p>
              <ul className="space-y-2.5 text-[#F5F2E9]/90 text-xs sm:text-sm">
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#C8AD77] shrink-0 mt-0.5" />
                  <span>Conta individual com e-mail verificado (credenciais intransferíveis)</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <BadgeCheck className="w-4 h-4 text-[#C8AD77] shrink-0 mt-0.5" />
                  <span>Cadastro de morador aprovado e CREF verificado manualmente pelo Master</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#C8AD77] shrink-0 mt-0.5" />
                  <span>Permissão profissional ativa e vínculos autorizados bilateralmente</span>
                </li>
              </ul>
            </div>

            <div className="bg-white/10 rounded-xl p-3.5 text-xs text-[#F5F2E9]/85 leading-relaxed">
              {GYM_PORTAL_INDEPENDENCE_NOTICE}
            </div>
          </section>

          {/* Coluna de autenticação / diagnóstico backend */}
          <section className="lg:col-span-7 bg-white rounded-2xl border border-[#143D30]/12 p-6 sm:p-8 shadow-sm">
            {!authReady ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#39775B]" />
                <p className="text-sm text-[#143D30]/75">Verificando sessão atual...</p>
              </div>
            ) : !firebaseUser ? (
              <div>
                <h3 className="text-xl font-bold text-[#143D30]">
                  {resetMode ? 'Recuperar senha profissional' : 'Entrar no Portal Profissional'}
                </h3>
                <p className="mt-1 text-sm text-[#143D30]/70">
                  {resetMode
                    ? 'Enviaremos um link seguro de redefinição para o e-mail da sua conta Chácara Conecta.'
                    : 'Entre com seu e-mail e senha individuais do Chácara Conecta.'}
                </p>

                {feedback && (
                  <div
                    role="alert"
                    className={`mt-4 rounded-xl p-3.5 text-sm flex items-start gap-2.5 ${
                      feedback.type === 'error'
                        ? 'bg-red-50 border border-red-200 text-red-800'
                        : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    }`}
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{feedback.text}</span>
                  </div>
                )}

                {!resetMode ? (
                  <form onSubmit={handleLogin} className="mt-5 space-y-4">
                    <div>
                      <label
                        htmlFor="personal-email"
                        className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/80 mb-1.5"
                      >
                        E-mail individual
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#143D30]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="personal-email"
                          type="email"
                          autoComplete="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="seu.email@exemplo.com"
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#143D30]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#39775B]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="personal-password"
                        className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/80 mb-1.5"
                      >
                        Senha
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-[#143D30]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="personal-password"
                          type="password"
                          autoComplete="current-password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Digite sua senha"
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#143D30]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#39775B]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setResetMode(true);
                          setFeedback(null);
                        }}
                        className="text-xs font-medium text-[#39775B] hover:underline"
                      >
                        Esqueci minha senha
                      </button>
                      <Link to="/" className="text-xs font-medium text-[#143D30]/70 hover:underline">
                        Criar conta de morador
                      </Link>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-3 px-4 rounded-xl bg-[#143D30] text-white font-semibold text-sm hover:bg-[#1e5241] disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>Autenticar e validar CREF</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleResetPassword} className="mt-5 space-y-4">
                    <div>
                      <label
                        htmlFor="reset-email"
                        className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/80 mb-1.5"
                      >
                        E-mail cadastrado
                      </label>
                      <input
                        id="reset-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seu.email@exemplo.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#143D30]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#39775B]"
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 py-2.5 px-4 rounded-xl bg-[#143D30] text-white font-semibold text-sm hover:bg-[#1e5241] disabled:opacity-60"
                      >
                        Enviar link de recuperação
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetMode(false);
                          setFeedback(null);
                        }}
                        className="py-2.5 px-4 rounded-xl border border-[#143D30]/20 text-sm font-medium text-[#143D30] hover:bg-[#F5F2E9]"
                      >
                        Voltar
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-3 border-b border-[#143D30]/10 pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#39775B]">
                      Conta autenticada
                    </p>
                    <p className="text-base font-bold text-[#143D30] mt-0.5">
                      {firebaseUser.displayName || firebaseUser.email}
                    </p>
                    <p className="text-xs text-[#143D30]/65">{firebaseUser.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#143D30]/20 text-xs font-medium text-[#143D30] hover:bg-[#F5F2E9]"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Encerrar sessão</span>
                  </button>
                </div>

                {verifying ? (
                  <div className="py-8 flex flex-col items-center justify-center gap-3 text-center">
                    <Loader2 className="w-7 h-7 animate-spin text-[#39775B]" />
                    <p className="text-sm font-medium text-[#143D30]">
                      Validando capacidade profissional e status do CREF no servidor...
                    </p>
                  </div>
                ) : backendResult?.authorized ? (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                    <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
                      <BadgeCheck className="w-5 h-5 text-emerald-700" />
                      <span>Acesso profissional autorizado</span>
                    </div>
                    <p className="text-xs text-emerald-800">{backendResult.message}</p>
                    <button
                      type="button"
                      onClick={() => navigate('/academia/personal')}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#143D30] text-white text-sm font-semibold hover:bg-[#1e5241]"
                    >
                      Abrir Portal do Personal Trainer
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-2">
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-amber-950">
                            Acesso ao Portal Profissional ainda não liberado
                          </p>
                          <p className="text-xs sm:text-sm text-amber-900 leading-relaxed">
                            {backendResult?.message ||
                              'Não foi possível validar sua habilitação profissional neste momento.'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {feedback && (
                      <div
                        className={`rounded-xl p-3 text-xs ${
                          feedback.type === 'error'
                            ? 'bg-red-50 text-red-800 border border-red-200'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        {feedback.text}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2.5">
                      {!firebaseUser.emailVerified && (
                        <button
                          type="button"
                          onClick={() => void handleResendEmail()}
                          className="px-4 py-2 rounded-xl bg-[#39775B] text-white text-xs sm:text-sm font-semibold hover:bg-[#2c6049]"
                        >
                          Reenviar e-mail de verificação
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRefreshAndRecheck()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#143D30]/20 text-xs sm:text-sm font-semibold text-[#143D30] hover:bg-[#F5F2E9]"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>Verificar acesso novamente</span>
                      </button>
                      <Link
                        to="/"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#143D30] text-white text-xs sm:text-sm font-semibold hover:bg-[#1e5241]"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Ir para Área do Morador</span>
                      </Link>
                    </div>

                    <p className="text-xs text-[#143D30]/65 leading-relaxed">
                      Ainda não enviou seu cadastro de Personal Trainer morador? Acesse a{' '}
                      <strong>Área do Morador &gt; Academia Conecta &gt; Personal Trainers</strong>{' '}
                      para solicitar seu cadastro gratuito. A aprovação e verificação manual do CREF
                      são feitas exclusivamente pelo Master.
                    </p>
                  </div>
                )}

                <p className="text-[11px] text-[#143D30]/55 border-t border-[#143D30]/10 pt-3">
                  {GYM_CREF_BADGE_DISCLAIMER}
                </p>
              </div>
            )}
          </section>
        </div>
      </main>

      <footer className="py-4 px-4 text-center text-xs text-[#143D30]/60 border-t border-[#143D30]/10">
        Chácara Conecta v{APP_VERSION} · Desenvolvido por MODTRAX
      </footer>
    </div>
  );
};
