/**
 * CHÁCARA CONECTA — ROTA DE CHECK-IN VIA CÂMERA NATIVA (/checkin) (CICLO C09)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Permite que o morador aponte a câmera nativa do celular (Android/iOS) diretamente
 * para o QR Code no local do evento:
 * - Se não estiver autenticado, preserva o contexto do evento (sessionStorage) e solicita login
 * - Após autenticar, conclui automaticamente o check-in no servidor e exibe a animação do carimbo
 * - Trata offline, cadastro pendente, QR inválido/revogado, janela encerrada e duplicidade
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Compass,
  Loader2,
  LogIn,
  QrCode,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import {
  ApprovalStatus,
  parseChacaraPassQrPayload,
} from '../domain/models';
import {
  executeResidentQrCheckin,
  ResidentCheckinResult,
} from '../services/chacaraPassService';
import { useTenant } from '../context/TenantContext';
import { ModtraxFooter } from '../components/ui/DesignSystem';
import { StampConquestOverlay } from '../components/pass/StampConquestOverlay';

const PENDING_CHECKIN_STORAGE_KEY = 'chacara_conecta_pending_checkin_search';

export const CheckinLandingPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    activeTenant,
    firebaseUser,
    authReady,
    profileLoading,
    approvalStatus,
    signInWithGoogle,
    signInWithEmail,
  } = useTenant();

  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  const [checkingIn, setCheckingIn] = useState(false);
  const [result, setResult] = useState<ResidentCheckinResult | null>(null);
  const executedKeyRef = useRef<string | null>(null);

  // Preserva o contexto do evento na URL ou restaura do sessionStorage após autenticação
  const effectiveSearch = useMemo(() => {
    if (location.search && location.search.includes('e=')) {
      try {
        sessionStorage.setItem(PENDING_CHECKIN_STORAGE_KEY, location.search);
      } catch {
        // Ignora bloqueio de storage
      }
      return location.search;
    }
    try {
      return sessionStorage.getItem(PENDING_CHECKIN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  }, [location.search]);

  const parsedPayload = useMemo(
    () => (effectiveSearch ? parseChacaraPassQrPayload(`/checkin${effectiveSearch}`) : null),
    [effectiveSearch],
  );

  const isAuthenticated = Boolean(firebaseUser && firebaseUser.emailVerified);
  const isApproved = approvalStatus === ApprovalStatus.APPROVED;

  useEffect(() => {
    if (!authReady || profileLoading || !isAuthenticated || !parsedPayload) return;
    const runKey = `${parsedPayload.eventId}:${parsedPayload.token}:${firebaseUser?.uid}`;
    if (executedKeyRef.current === runKey) return;
    executedKeyRef.current = runKey;

    const runCheckin = async () => {
      setCheckingIn(true);
      try {
        const res = await executeResidentQrCheckin({
          payload: parsedPayload,
          activeTenantId: activeTenant.tenantId,
          residentDisplayName: firebaseUser?.displayName || 'Morador',
          isApprovedInTenant: isApproved,
          source: 'qr_native_camera',
        });
        setResult(res);
        if (res.ok || res.code === 'already_checked_in') {
          try {
            sessionStorage.removeItem(PENDING_CHECKIN_STORAGE_KEY);
          } catch {
            // noop
          }
        }
      } finally {
        setCheckingIn(false);
      }
    };

    void runCheckin();
  }, [
    activeTenant.tenantId,
    authReady,
    profileLoading,
    firebaseUser?.displayName,
    firebaseUser?.uid,
    isApproved,
    isAuthenticated,
    parsedPayload,
  ]);

  const handleGoogleLogin = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Não foi possível entrar com sua conta Google.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithEmail(emailInput.trim(), passwordInput);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'E-mail ou senha inválidos. Verifique suas credenciais.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F2E9] text-[#242424]">
      <header className="bg-[#143D30] text-[#F5F2E9] border-b border-white/10 px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Compass className="w-5 h-5 text-[#C8AD77]" />
          <span className="font-editorial text-lg font-semibold">
            {activeTenant.name} · Chácara Pass
          </span>
        </div>
        <Link
          to="/"
          className="px-3.5 py-2 rounded-xl bg-white/10 text-xs font-semibold hover:bg-white/20 inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#C8AD77]" />
          <span>Abrir App</span>
        </Link>
      </header>

      <main className="flex-1 max-w-lg w-full mx-auto px-4 py-8 flex items-center justify-center">
        <div className="w-full rounded-3xl bg-[#FAF8F2] border border-[#143D30]/15 shadow-sm p-6 sm:p-8 space-y-5">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-[#143D30] text-[#C8AD77] flex items-center justify-center mx-auto">
              <QrCode className="w-7 h-7" />
            </div>
            <h1 className="font-editorial text-2xl font-semibold text-[#143D30]">
              Check-in Oficial de Evento
            </h1>
            <p className="text-xs text-[#242424]/70">
              Chácara Pass Digital · {activeTenant.name}
            </p>
          </div>

          {!parsedPayload ? (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs text-red-900 space-y-2">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>QR Code inválido ou incompleto</span>
              </div>
              <p className="leading-relaxed">
                O link escaneado não contém um código válido do Chácara Pass. Aponte a câmera novamente para o cartaz oficial no local do evento.
              </p>
            </div>
          ) : !authReady || profileLoading || checkingIn ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-xs text-[#143D30]">
              <Loader2 className="w-7 h-7 animate-spin text-[#39775B]" />
              <span className="font-medium">
                {!authReady || profileLoading
                  ? 'Verificando sua sessão de morador...'
                  : 'Validando seu check-in no servidor...'}
              </span>
            </div>
          ) : !isAuthenticated ? (
            /* Contexto preservado: solicita autenticação e retoma automaticamente */
            <div className="space-y-4 text-xs">
              <div className="rounded-2xl bg-[#143D30]/5 border border-[#143D30]/15 p-4 space-y-1.5">
                <div className="font-semibold text-[#143D30] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#39775B]" />
                  <span>Entre para receber seu carimbo automaticamente</span>
                </div>
                <p className="text-[#242424]/75 leading-relaxed">
                  O contexto do evento já foi preservado. Assim que você entrar com sua conta de morador aprovada, o check-in será concluído imediatamente.
                </p>
              </div>

              {authError && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-red-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleLogin()}
                className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-[#C8AD77]" />
                <span>{signingIn ? 'Entrando...' : 'Entrar com Google e concluir check-in'}</span>
              </button>

              <form onSubmit={handleEmailLogin} className="space-y-3 pt-2 border-t border-[#143D30]/10">
                <div className="font-semibold text-[#143D30]">Ou entre com e-mail e senha:</div>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="seu@email.com"
                  className="w-full min-h-[44px] rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2 text-[#242424]"
                />
                <input
                  type="password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Sua senha"
                  className="w-full min-h-[44px] rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2 text-[#242424]"
                />
                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#C8AD77] text-[#143D30] font-semibold hover:bg-[#d4bc89] disabled:opacity-50 cursor-pointer"
                >
                  Entrar e Validar Carimbo
                </button>
              </form>

              <div className="pt-2 border-t border-[#143D30]/10 text-center">
                <Link
                  to="/"
                  className="text-xs font-semibold text-[#39775B] hover:underline"
                >
                  Ainda não tem cadastro? Solicitar cadastro para aprovação
                </Link>
              </div>
            </div>
          ) : result && !result.ok ? (
            <div className="space-y-4 text-xs">
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-amber-950 space-y-2">
                <div className="font-semibold flex items-center gap-2 text-sm">
                  {result.code === 'offline' ? (
                    <WifiOff className="w-4 h-4 text-red-700 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-800 shrink-0" />
                  )}
                  <span>
                    {result.code === 'already_checked_in'
                      ? 'Carimbo já registrado'
                      : result.code === 'offline'
                        ? 'Sem conexão com a internet'
                        : 'Check-in não concluído'}
                  </span>
                </div>
                <p className="leading-relaxed">{result.message}</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/?tab=pass')}
                className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#143D30] text-[#F5F2E9] text-sm font-semibold hover:bg-[#1C5240] cursor-pointer"
              >
                Abrir Meu Chácara Pass
              </button>
            </div>
          ) : null}
        </div>
      </main>

      {result?.ok && (
        <StampConquestOverlay
          eventTitle={result.eventTitle || 'Evento da Comunidade'}
          stampImageUrl={result.stampImageUrl}
          checkedInAtIso={result.checkin?.checkedInAtIso}
          message={result.message}
          primaryActionLabel="Abrir Meu Chácara Pass"
          onPrimaryAction={() => navigate('/?tab=pass')}
          onClose={() => navigate('/?tab=pass')}
        />
      )}

      <ModtraxFooter />
    </div>
  );
};
