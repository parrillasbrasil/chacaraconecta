/**
 * CHÁCARA CONECTA — CONVITE PARA ATIVAR NOTIFICAÇÕES
 *
 * Cartão em destaque no Início que leva o morador a ativar o Push em um toque:
 * - Android / computador: botão "Ativar notificações" (pede a permissão e já grava a inscrição).
 * - iPhone fora da Tela de Início: passo a passo para adicionar o app (exigência da Apple).
 * - Permissão bloqueada: como desbloquear no aparelho.
 * Também refaz a inscrição em silêncio quando a permissão já foi dada mas o aparelho
 * não está registrado (ex.: permitiu e nunca salvou, trocou de celular, token expirou).
 */

import React, { useEffect, useRef, useState } from 'react';
import { BellRing, Loader2, PlusSquare, Share, X } from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { ApprovalStatus, type NotificationPermissionState, type NotificationTopic } from '../../domain/models';
import { detectDeviceNotificationContext } from '../../services/communicationService';

const SNOOZE_KEY = 'cc-push-optin-snooze-until';
const SNOOZE_DAYS = 3;
const DEFAULT_TOPICS: NotificationTopic[] = ['events', 'urgent', 'general', 'gastronomy'];

function readSnooze(): number {
  try {
    return Number(window.localStorage.getItem(SNOOZE_KEY) || 0);
  } catch {
    return 0;
  }
}

function writeSnooze(untilMs: number) {
  try {
    window.localStorage.setItem(SNOOZE_KEY, String(untilMs));
  } catch {
    // navegador sem armazenamento: o cartão volta na próxima visita
  }
}

async function localPushEndpoint(): Promise<string | null> {
  try {
    if (!('serviceWorker' in navigator)) return null;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return sub?.endpoint || null;
  } catch {
    return null;
  }
}

export const PushOptInCard: React.FC = () => {
  const {
    firebaseUser,
    approvalStatus,
    notificationSubscription,
    saveNotificationOptIn,
    isResidentCloudSynced,
  } = useTenant();
  const [device] = useState(() => detectDeviceNotificationContext());
  const [permission, setPermission] = useState<NotificationPermissionState>(device.permissionStatus);
  const [hidden, setHidden] = useState(() => readSnooze() > Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [deviceRegistered, setDeviceRegistered] = useState<boolean | null>(null);
  const syncedOnce = useRef(false);

  const isApproved =
    Boolean(firebaseUser?.emailVerified) && approvalStatus === ApprovalStatus.APPROVED;
  const pausedByResident = notificationSubscription?.enabled === false;
  const topics =
    notificationSubscription?.topics && notificationSubscription.topics.length > 0
      ? notificationSubscription.topics
      : DEFAULT_TOPICS;

  // Este aparelho está mesmo inscrito? (permissão dada + inscrição local = a gravada no servidor)
  useEffect(() => {
    if (!isApproved || !isResidentCloudSynced || permission !== 'granted') {
      setDeviceRegistered(null);
      return;
    }
    let cancelled = false;
    void localPushEndpoint().then((endpoint) => {
      if (cancelled) return;
      setDeviceRegistered(
        Boolean(
          endpoint &&
            notificationSubscription?.tokenStatus === 'active' &&
            notificationSubscription.pushEndpoint === endpoint,
        ),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [isApproved, isResidentCloudSynced, permission, notificationSubscription]);

  // Permissão já concedida mas aparelho não registrado: registra sozinho, uma vez por visita
  useEffect(() => {
    if (syncedOnce.current || deviceRegistered !== false || pausedByResident) return;
    if (device.iosRequiresHomeScreen) return;
    syncedOnce.current = true;
    void saveNotificationOptIn({ enabled: true, topics, permissionStatus: 'granted' }).catch(
      () => undefined,
    );
  }, [deviceRegistered, pausedByResident, device.iosRequiresHomeScreen, saveNotificationOptIn, topics]);

  if (!isApproved || !isResidentCloudSynced || hidden || pausedByResident) return null;

  const iosNeedsHomeScreen = device.iosRequiresHomeScreen;
  const unsupported = !iosNeedsHomeScreen && (permission === 'unsupported' || !device.supportsPushManager);
  if (unsupported) return null;
  if (message?.ok) {
    return (
      <section className="rounded-3xl bg-[#2F7D24]/10 border border-[#2F7D24]/30 p-4 flex items-center gap-3 text-sm text-[#0B3B5A]">
        <BellRing className="w-5 h-5 text-[#2F7D24] shrink-0" />
        <span className="font-semibold">{message.text}</span>
      </section>
    );
  }
  // Já está tudo certo neste aparelho
  if (!iosNeedsHomeScreen && permission === 'granted' && deviceRegistered !== false) return null;

  const snooze = () => {
    writeSnooze(Date.now() + SNOOZE_DAYS * 24 * 3600 * 1000);
    setHidden(true);
  };

  const activate = async () => {
    setMessage(null);
    if (!('Notification' in window)) return;
    setBusy(true);
    try {
      const result = (await window.Notification.requestPermission()) as NotificationPermissionState;
      setPermission(result);
      if (result !== 'granted') {
        if (result === 'denied') {
          setMessage({ ok: false, text: 'As notificações ficaram bloqueadas. Veja abaixo como liberar.' });
        }
        return;
      }
      const res = await saveNotificationOptIn({ enabled: true, topics, permissionStatus: 'granted' });
      setMessage({
        ok: res.ok,
        text: res.ok
          ? 'Pronto! Você vai receber os avisos da comunidade neste aparelho.'
          : res.message,
      });
    } finally {
      setBusy(false);
    }
  };

  const isAndroid = /Android/i.test(navigator.userAgent || '');

  return (
    <section
      aria-labelledby="push-optin-title"
      className="relative rounded-3xl bg-gradient-to-br from-[#0B3B5A] to-[#134E73] text-[#F1F6F6] p-5 sm:p-6 shadow-sm"
    >
      <button
        type="button"
        onClick={snooze}
        aria-label="Lembrar depois"
        className="absolute top-3 right-3 min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#F1F6F6]/70 hover:bg-white/10 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>

      <div className="flex items-start gap-4 pr-8">
        <div className="w-12 h-12 rounded-2xl bg-[#8BC34A] text-[#0B3B5A] flex items-center justify-center shrink-0">
          <BellRing className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 id="push-optin-title" className="font-editorial text-lg sm:text-xl font-semibold leading-tight">
            {permission === 'denied' && !iosNeedsHomeScreen
              ? 'Suas notificações estão bloqueadas'
              : 'Não perca nenhum aviso da comunidade'}
          </h2>
          <p className="text-sm text-[#F1F6F6]/80 leading-relaxed">
            Eventos, enquetes, concursos, food trucks e avisos urgentes chegam direto no seu celular.
          </p>
        </div>
      </div>

      {iosNeedsHomeScreen ? (
        <div className="mt-4 rounded-2xl bg-white/10 p-4 space-y-2.5 text-sm">
          <p className="font-semibold text-[#8BC34A]">No iPhone, são 3 passos rápidos:</p>
          <ol className="space-y-2">
            <li className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#8BC34A] text-[#0B3B5A] text-xs font-bold flex items-center justify-center shrink-0">1</span>
              <span>
                Toque em <strong>Compartilhar</strong> <Share className="inline w-4 h-4 -mt-1" aria-label="ícone Compartilhar" /> na barra do Safari
              </span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#8BC34A] text-[#0B3B5A] text-xs font-bold flex items-center justify-center shrink-0">2</span>
              <span>
                Escolha <strong>Adicionar à Tela de Início</strong> <PlusSquare className="inline w-4 h-4 -mt-1" aria-hidden="true" />
              </span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#8BC34A] text-[#0B3B5A] text-xs font-bold flex items-center justify-center shrink-0">3</span>
              <span>
                Abra o <strong>Chácara Conecta</strong> pelo ícone novo e toque em <strong>Ativar notificações</strong>
              </span>
            </li>
          </ol>
          <p className="text-[11px] text-[#F1F6F6]/65">A Apple só libera notificações para apps adicionados à Tela de Início.</p>
        </div>
      ) : permission === 'denied' ? (
        <div className="mt-4 rounded-2xl bg-white/10 p-4 space-y-1.5 text-sm">
          <p className="font-semibold text-[#8BC34A]">Como liberar:</p>
          {device.isIOS ? (
            <p>Abra <strong>Ajustes › Notificações › Chácara Conecta</strong> e ative <strong>Permitir Notificações</strong>.</p>
          ) : isAndroid ? (
            <p>
              Toque no <strong>cadeado</strong> (ou nos 3 pontinhos › <strong>Informações do site</strong>) ao lado do endereço,
              entre em <strong>Permissões › Notificações</strong> e escolha <strong>Permitir</strong>. Depois, volte aqui.
            </p>
          ) : (
            <p>
              Clique no <strong>cadeado</strong> ao lado do endereço do site, libere <strong>Notificações</strong> e recarregue a página.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void activate()}
            className="min-h-[48px] px-6 rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-sm font-bold hover:bg-[#9DD05E] disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}
            {busy ? 'Ativando…' : 'Ativar notificações'}
          </button>
          <button
            type="button"
            onClick={snooze}
            className="min-h-[48px] px-4 rounded-xl text-sm font-semibold text-[#F1F6F6]/80 hover:bg-white/10 cursor-pointer"
          >
            Agora não
          </button>
        </div>
      )}

      {message && (
        <p className={`mt-3 text-sm font-medium ${message.ok ? 'text-[#8BC34A]' : 'text-amber-200'}`}>{message.text}</p>
      )}
    </section>
  );
};
