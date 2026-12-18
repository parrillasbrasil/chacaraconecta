/**
 * CHÁCARA CONECTA — CENTRAL DE AVISOS (PAINEL MASTER · v1)
 *
 * Criação, rascunho, prévia, destinatários, envio imediato/programado (America/Sao_Paulo),
 * cancelamento, duplicação, histórico e indicadores mensuráveis.
 * Toda escrita passa pela API do backend (validação, confirmação, limites e auditoria).
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Copy,
  Image as ImageIcon,
  Info,
  Megaphone,
  Pencil,
  Plus,
  Search,
  Send,
  Tags,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { pollPhase } from '../../../shared/pollContest';
import { ApprovalStatus, EventStatus, UserRole } from '../../domain/models';
import { auth } from '../../services/firebase';
import { isBootstrappedSuperAdminEmail } from '../../services/residentService';
import {
  noticeApi,
  saveNoticeCategory,
  useNoticeCategories,
  useTenantNotices,
  type NoticeDoc,
} from '../../services/noticeCenterService';
import {
  formatSaoPaulo,
  NOTICE_CATEGORY_DEFAULT_LINK,
  NOTICE_INSTITUTIONAL_DISCLAIMER,
  NOTICE_LINK_TARGETS,
  NOTICE_SENDER_LABEL,
  NOTICE_STATUS_LABELS,
  saoPauloLocalToUtcIso,
  utcIsoToSaoPauloLocal,
  validateNoticeDraft,
  type NoticeAudienceType,
  type NoticeCategory,
  type NoticeDraftInput,
  type NoticeStatus,
} from '../../../shared/notices';

const STATUS_STYLE: Record<NoticeStatus, string> = {
  draft: 'bg-gray-100 text-gray-700',
  scheduled: 'bg-blue-50 text-blue-800',
  processing: 'bg-amber-50 text-amber-800',
  sent: 'bg-emerald-50 text-emerald-800',
  cancelled: 'bg-gray-100 text-gray-500 line-through',
  failed: 'bg-red-50 text-red-800',
};

interface EditorState extends NoticeDraftInput {
  noticeId?: string;
}

const emptyEditor = (): EditorState => ({
  title: '',
  body: '',
  imageUrl: '',
  categoryId: 'avisos-gerais',
  linkPath: '/',
  audience: { type: 'all' },
});

async function uploadNoticeImage(tenantId: string, file: File): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sessão expirada.');
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Use PNG, JPG ou WebP.');
  if (file.size > 2 * 1024 * 1024) throw new Error('A imagem deve ter no máximo 2 MB.');
  const resp = await fetch(`/api/v1/uploads/notice-image?tenantId=${encodeURIComponent(tenantId)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': file.type },
    body: file,
  });
  const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!resp.ok || !data.url) throw new Error(data.error || 'Falha ao enviar a imagem.');
  return data.url;
}

export const AdminNoticeCenter: React.FC = () => {
  const { activeTenant, activeRole, firebaseUser, events, polls, residentDirectory } = useTenant();
  const tenantId = activeTenant.tenantId;
  const isMaster =
    activeRole === UserRole.SUPER_ADMIN_MODTRAX ||
    activeRole === UserRole.COMMUNITY_ADMIN ||
    isBootstrappedSuperAdminEmail(firebaseUser?.email);

  const { items: notices, error: listError } = useTenantNotices(tenantId, isMaster);
  const categories = useNoticeCategories(tenantId, isMaster);
  const [tab, setTab] = useState<'notices' | 'categories'>('notices');
  const [statusFilter, setStatusFilter] = useState<'all' | NoticeStatus>('all');
  const [server, setServer] = useState<{ adminConfigured: boolean; adminError: string | null; pushConfigured: boolean } | null>(null);
  const [opened, setOpened] = useState<Record<string, number>>({});
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<{
    noticeId: string;
    title: string;
    body: string;
    mode: 'now' | 'schedule';
    scheduledAtIso?: string;
    recipients: number;
    withPush: number;
  } | null>(null);

  useEffect(() => {
    if (!isMaster) return;
    noticeApi
      .status(tenantId)
      .then(setServer)
      .catch((err) => setServer({ adminConfigured: false, adminError: err.message, pushConfigured: false }));
  }, [isMaster, tenantId]);

  const sentIds = useMemo(() => notices.filter((n) => n.status === 'sent').map((n) => n.noticeId).slice(0, 50), [notices]);
  useEffect(() => {
    if (!sentIds.length || !server?.adminConfigured) return;
    noticeApi
      .opened(tenantId, sentIds)
      .then((r) => setOpened(r.opened))
      .catch(() => undefined);
  }, [sentIds.join(','), server?.adminConfigured, tenantId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isMaster) {
    return (
      <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-6 text-sm">
        Somente o Master (Gestor geral) pode criar e disparar avisos.
      </div>
    );
  }

  const counts = notices.reduce<Record<string, number>>((acc, n) => {
    acc[n.status] = (acc[n.status] || 0) + 1;
    return acc;
  }, {});
  const visible = notices.filter((n) => statusFilter === 'all' || n.status === statusFilter);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setBanner(null);
    try {
      await fn();
    } catch (err) {
      setBanner({ ok: false, text: err instanceof Error ? err.message : 'Falha na operação.' });
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = async (state: EditorState): Promise<string> => {
    const errors = validateNoticeDraft(state);
    if (errors.length) throw new Error(errors.join(' '));
    const { noticeId, ...draft } = state;
    const res = await noticeApi.saveDraft(tenantId, { ...draft, imageUrl: draft.imageUrl || undefined }, noticeId);
    return res.noticeId;
  };

  const prepareSend = (state: EditorState, mode: 'now' | 'schedule', localDateTime?: string) =>
    run(async () => {
      let scheduledAtIso: string | undefined;
      if (mode === 'schedule') {
        if (!localDateTime) throw new Error('Informe a data e o horário do envio.');
        scheduledAtIso = saoPauloLocalToUtcIso(localDateTime);
        if (Date.parse(scheduledAtIso) < Date.now() + 60_000) throw new Error('Escolha um horário futuro (mínimo 1 minuto).');
      }
      const noticeId = await saveDraft(state);
      setEditor({ ...state, noticeId });
      const est = await noticeApi.estimate(tenantId, noticeId);
      setConfirm({ noticeId, title: state.title.trim(), body: state.body.trim(), mode, scheduledAtIso, ...est });
    });

  const doSend = (allowDuplicate = false) =>
    run(async () => {
      if (!confirm) return;
      try {
        await noticeApi.send(tenantId, confirm.noticeId, {
          mode: confirm.mode,
          scheduledAtIso: confirm.scheduledAtIso,
          confirmTitle: confirm.title,
          confirmRecipients: confirm.recipients,
          allowDuplicate,
        });
      } catch (err) {
        if ((err as { code?: string }).code === 'duplicate' && window.confirm(`${(err as Error).message}\n\nEnviar mesmo assim?`)) {
          await noticeApi.send(tenantId, confirm.noticeId, {
            mode: confirm.mode,
            scheduledAtIso: confirm.scheduledAtIso,
            confirmTitle: confirm.title,
            confirmRecipients: confirm.recipients,
            allowDuplicate: true,
          });
        } else {
          throw err;
        }
      }
      setBanner({
        ok: true,
        text:
          confirm.mode === 'now'
            ? `Aviso "${confirm.title}" enviado para processamento.`
            : `Aviso "${confirm.title}" programado para ${formatSaoPaulo(confirm.scheduledAtIso)} (horário de Brasília).`,
      });
      setConfirm(null);
      setEditor(null);
    });

  const editFrom = (n: NoticeDoc): EditorState => ({
    noticeId: n.noticeId,
    title: n.title,
    body: n.body,
    imageUrl: n.imageUrl,
    categoryId: n.categoryId,
    linkPath: n.linkPath,
    audience: n.audience,
  });

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-[#2F7D24] inline-flex items-center gap-1.5">
            <Megaphone className="w-3.5 h-3.5" /> Central de Avisos
          </div>
          <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">Avisos e notificações</h2>
          <p className="text-xs text-[#16232D]/70 mt-1 max-w-xl">
            Notificação interna no app e Web Push. Horários no fuso de Brasília (America/Sao_Paulo).
          </p>
        </div>
        <button
          type="button"
          disabled={!server?.adminConfigured}
          onClick={() => {
            setBanner(null);
            setEditor(emptyEditor());
          }}
          className="min-h-[44px] px-4 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> Novo aviso
        </button>
      </div>

      {server && !server.adminConfigured && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 flex gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>Central de Avisos indisponível no servidor.</strong> {server.adminError} Configure a variável
            de runtime <code>FIREBASE_SERVICE_ACCOUNT_JSON</code> no Coolify.
          </span>
        </div>
      )}
      {server && server.adminConfigured && !server.pushConfigured && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 flex gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Chaves VAPID não configuradas: os avisos chegam apenas como notificação interna no app.
          </span>
        </div>
      )}
      {(banner || listError) && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-xs font-medium border ${
            banner?.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {banner?.text || listError}
        </div>
      )}

      <div className="inline-flex rounded-xl bg-[#F1F6F6] p-1 border border-[#0B3B5A]/10">
        {(
          [
            { id: 'notices', label: 'Avisos', icon: Bell },
            { id: 'categories', label: 'Categorias', icon: Tags },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === t.id ? 'bg-[#0B3B5A] text-[#F1F6F6]' : 'text-[#0B3B5A]/75'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'categories' ? (
        <CategoryManager tenantId={tenantId} categories={categories} />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {(['draft', 'scheduled', 'sent', 'cancelled', 'failed'] as NoticeStatus[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(statusFilter === st ? 'all' : st)}
                className={`rounded-2xl border p-3 text-left cursor-pointer ${
                  statusFilter === st ? 'border-[#0B3B5A] bg-white' : 'border-[#0B3B5A]/10 bg-white/70'
                }`}
              >
                <div className="text-[11px] text-[#16232D]/65">{NOTICE_STATUS_LABELS[st]}</div>
                <div className="font-mono text-xl font-semibold text-[#0B3B5A] tabular-nums">
                  {(counts[st] || 0) + (st === 'scheduled' ? counts.processing || 0 : 0)}
                </div>
              </button>
            ))}
          </div>

          <p className="text-[11px] text-[#16232D]/60 flex gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              “Push aceitos” significa que o serviço de push do navegador aceitou a mensagem; isso não
              confirma entrega no aparelho nem leitura. “Abertas” conta notificações internas que o
              morador abriu ou marcou como lidas.
            </span>
          </p>

          {visible.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-8 text-center text-xs text-[#16232D]/65">
              Nenhum aviso {statusFilter !== 'all' ? `com status "${NOTICE_STATUS_LABELS[statusFilter]}"` : 'criado ainda'}.
            </div>
          ) : (
            <div className="space-y-2.5">
              {visible.map((n) => (
                <article key={n.noticeId} className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${STATUS_STYLE[n.status]}`}>
                      {NOTICE_STATUS_LABELS[n.status]}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#F1F6F6] text-[10px] font-semibold text-[#0B3B5A]">
                      {n.categoryLabel}
                    </span>
                    <span className="text-[11px] text-[#16232D]/60">
                      {n.audience.type === 'all'
                        ? 'Todos os moradores'
                        : n.audience.type === 'event'
                          ? `Inscritos: ${events.find((e) => e.eventId === n.audience.eventId)?.title || n.audience.eventId}`
                          : `${n.audience.userIds?.length || 0} selecionado(s)`}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#0B3B5A]">{n.title}</h3>
                    <p className="text-xs text-[#16232D]/75 line-clamp-2">{n.body}</p>
                  </div>
                  <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 text-[11px] text-[#16232D]/70">
                    <div>
                      <dt className="inline">{n.status === 'sent' ? 'Disparo: ' : n.status === 'scheduled' ? 'Programado: ' : 'Criado: '}</dt>
                      <dd className="inline font-mono">
                        {formatSaoPaulo(n.status === 'sent' ? n.processedAtIso : n.status === 'scheduled' || n.status === 'processing' ? n.scheduledAtIso : n.createdAtIso)}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline">Responsável: </dt>
                      <dd className="inline">{n.sentByEmail || n.createdByEmail || '—'}</dd>
                    </div>
                    {n.status === 'sent' && (
                      <>
                        <div>
                          <dt className="inline">Destinatários: </dt>
                          <dd className="inline font-mono">{n.stats.recipients}</dd>
                        </div>
                        <div>
                          <dt className="inline">Internas criadas: </dt>
                          <dd className="inline font-mono">{n.stats.inappCreated}</dd>
                        </div>
                        <div>
                          <dt className="inline">Push aceitos: </dt>
                          <dd className="inline font-mono">{n.stats.pushAccepted}</dd>
                        </div>
                        <div>
                          <dt className="inline">Falhas push: </dt>
                          <dd className="inline font-mono">{n.stats.pushFailed + n.stats.pushExpired}</dd>
                        </div>
                        <div>
                          <dt className="inline">Sem push ativo: </dt>
                          <dd className="inline font-mono">{n.stats.pushNoSubscription}</dd>
                        </div>
                        <div>
                          <dt className="inline">Abertas: </dt>
                          <dd className="inline font-mono">{opened[n.noticeId] ?? '—'}</dd>
                        </div>
                        {n.stats.skippedByPreference > 0 && (
                          <div>
                            <dt className="inline">Silenciadas pelo morador: </dt>
                            <dd className="inline font-mono">{n.stats.skippedByPreference}</dd>
                          </div>
                        )}
                      </>
                    )}
                  </dl>
                  {n.lastError && (n.status === 'failed' || n.status === 'scheduled') && (
                    <p className="text-[11px] text-red-700">
                      Última falha ({n.attempts} tentativa(s)): {n.lastError}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {n.status === 'draft' && (
                      <>
                        <ActionBtn icon={Pencil} label="Editar" onClick={() => setEditor(editFrom(n))} />
                        <ActionBtn
                          icon={Trash2}
                          label="Excluir"
                          danger
                          onClick={() =>
                            window.confirm(`Excluir o rascunho "${n.title}"?`) &&
                            void run(async () => {
                              await noticeApi.remove(tenantId, n.noticeId);
                              setBanner({ ok: true, text: 'Rascunho excluído.' });
                            })
                          }
                        />
                      </>
                    )}
                    {n.status === 'scheduled' && (
                      <ActionBtn
                        icon={XCircle}
                        label="Cancelar envio"
                        danger
                        onClick={() =>
                          window.confirm(`Cancelar o envio programado de "${n.title}"?`) &&
                          void run(async () => {
                            await noticeApi.cancel(tenantId, n.noticeId);
                            setBanner({ ok: true, text: 'Envio cancelado.' });
                          })
                        }
                      />
                    )}
                    <ActionBtn
                      icon={Copy}
                      label="Duplicar"
                      onClick={() =>
                        void run(async () => {
                          await noticeApi.duplicate(tenantId, n.noticeId);
                          setBanner({ ok: true, text: 'Aviso duplicado como novo rascunho.' });
                        })
                      }
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {editor && (
        <NoticeEditor
          tenantId={tenantId}
          state={editor}
          busy={busy}
          categories={categories.filter((c) => c.active)}
          events={events.map((e) => ({ id: e.eventId, title: e.title }))}
          linkEvents={events
            .filter((e) => e.status !== EventStatus.DRAFT && e.status !== EventStatus.CANCELLED && e.status !== EventStatus.COMPLETED)
            .map((e) => ({ id: e.eventId, title: e.title }))}
          linkPolls={polls
            .filter((p) => pollPhase(p) !== 'closed')
            .map((p) => ({ id: p.pollId, title: p.question }))}
          residents={residentDirectory
            .filter((r) => r.membership.status === ApprovalStatus.APPROVED)
            .map((r) => ({
              id: r.membership.userId,
              name: r.privateInfo?.fullName || r.membership.displayName,
              detail: r.privateInfo ? `${r.privateInfo.street} ${r.privateInfo.houseNumber}`.trim() : '',
            }))}
          onClose={() => setEditor(null)}
          onSaveDraft={(state) =>
            void run(async () => {
              const id = await saveDraft(state);
              setEditor({ ...state, noticeId: id });
              setBanner({ ok: true, text: 'Rascunho salvo.' });
            })
          }
          onSend={prepareSend}
        />
      )}

      {confirm && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 space-y-4 shadow-2xl">
            <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
              {confirm.mode === 'now' ? 'Confirmar envio imediato' : 'Confirmar envio programado'}
            </h3>
            <div className="rounded-2xl bg-[#F1F6F6] p-4 space-y-1.5">
              <div className="text-sm font-semibold text-[#0B3B5A]">{confirm.title}</div>
              <p className="text-xs text-[#16232D]/80 whitespace-pre-line">{confirm.body}</p>
            </div>
            <ul className="text-xs text-[#16232D]/80 space-y-1">
              <li>
                Destinatários estimados: <strong className="font-mono">{confirm.recipients}</strong> morador(es) aprovado(s)
              </li>
              <li>
                Com Push ativo no momento: <strong className="font-mono">{confirm.withPush}</strong>
              </li>
              {confirm.mode === 'schedule' && (
                <li>
                  Envio em: <strong>{formatSaoPaulo(confirm.scheduledAtIso)}</strong> (horário de Brasília)
                </li>
              )}
            </ul>
            {confirm.recipients === 0 && (
              <p className="text-xs text-red-700">Nenhum destinatário elegível. Revise o público.</p>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirm(null)} className="flex-1 min-h-[44px] rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold cursor-pointer">
                Voltar
              </button>
              <button
                type="button"
                disabled={busy || confirm.recipients === 0}
                onClick={() => void doSend()}
                className="flex-1 min-h-[44px] rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Enviando…' : confirm.mode === 'now' ? 'Enviar agora' : 'Programar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ActionBtn: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  danger?: boolean;
  onClick: () => void;
}> = ({ icon: Icon, label, danger, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`min-h-[36px] px-3 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
      danger ? 'bg-red-50 text-red-800 border border-red-200' : 'bg-[#F1F6F6] text-[#0B3B5A]'
    }`}
  >
    <Icon className="w-3.5 h-3.5" /> {label}
  </button>
);

// ----------------------------------------------------------------------------
// Editor
// ----------------------------------------------------------------------------

const NoticeEditor: React.FC<{
  tenantId: string;
  state: EditorState;
  busy: boolean;
  categories: NoticeCategory[];
  events: Array<{ id: string; title: string }>;
  linkEvents: Array<{ id: string; title: string }>;
  linkPolls: Array<{ id: string; title: string }>;
  residents: Array<{ id: string; name: string; detail: string }>;
  onClose: () => void;
  onSaveDraft: (s: EditorState) => void;
  onSend: (s: EditorState, mode: 'now' | 'schedule', localDateTime?: string) => void;
}> = ({ tenantId, state, busy, categories, events, linkEvents, linkPolls, residents, onClose, onSaveDraft, onSend }) => {
  const [s, setS] = useState<EditorState>(state);
  const [when, setWhen] = useState(() => utcIsoToSaoPauloLocal(new Date(Date.now() + 3600_000).toISOString()));
  const [residentQuery, setResidentQuery] = useState('');
  const [imgError, setImgError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  useEffect(() => setS((prev) => ({ ...prev, noticeId: state.noticeId })), [state.noticeId]);

  const errors = validateNoticeDraft(s);
  const category = categories.find((c) => c.categoryId === s.categoryId);
  const selected = new Set(s.audience.userIds || []);
  const filteredResidents = residents.filter((r) =>
    `${r.name} ${r.detail}`.toLowerCase().includes(residentQuery.trim().toLowerCase()),
  );
  const setAudience = (type: NoticeAudienceType) =>
    setS({
      ...s,
      audience: type === 'all' ? { type } : type === 'event' ? { type, eventId: events[0]?.id || '' } : { type, userIds: [] },
    });
  const toggleResident = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setS({ ...s, audience: { type: 'selected', userIds: [...next] } });
  };

  const inputCls = 'w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-sm sm:text-xs';
  const labelCls = 'block text-xs font-semibold text-[#0B3B5A] mb-1';

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-5xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl">
        <div className="sticky top-0 z-10 bg-[#0B3B5A] text-[#F1F6F6] px-6 py-4 flex items-center justify-between">
          <h3 className="font-editorial text-lg font-semibold">{s.noticeId ? 'Editar rascunho' : 'Novo aviso'}</h3>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1.5 rounded-xl bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3 space-y-4">
            <div>
              <label className={labelCls}>Título * <span className="font-normal text-[#16232D]/50">({s.title.length}/80)</span></label>
              <input maxLength={80} value={s.title} onChange={(e) => setS({ ...s, title: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Mensagem * <span className="font-normal text-[#16232D]/50">({s.body.length}/500)</span></label>
              <textarea rows={4} maxLength={500} value={s.body} onChange={(e) => setS({ ...s, body: e.target.value })} className={inputCls} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Categoria *</label>
                <select
                  value={s.categoryId}
                  onChange={(e) => {
                    const categoryId = e.target.value;
                    // Sugere a página da categoria enquanto o gestor não escolheu outra
                    const linkPath = s.linkPath === '/' ? NOTICE_CATEGORY_DEFAULT_LINK[categoryId] || '/' : s.linkPath;
                    setS({ ...s, categoryId, linkPath });
                  }}
                  className={inputCls}
                >
                  {categories.map((c) => (
                    <option key={c.categoryId} value={c.categoryId}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Ao tocar no Push, abrir</label>
                <select value={s.linkPath} onChange={(e) => setS({ ...s, linkPath: e.target.value })} className={inputCls}>
                  <optgroup label="Páginas do app">
                    {NOTICE_LINK_TARGETS.map((l) => (
                      <option key={l.path} value={l.path}>{l.label}</option>
                    ))}
                  </optgroup>
                  {linkPolls.length > 0 && (
                    <optgroup label="Enquete ou concurso específico">
                      {linkPolls.map((p) => (
                        <option key={p.id} value={`/?tab=polls&poll=${p.id}`}>{p.title.slice(0, 70)}</option>
                      ))}
                    </optgroup>
                  )}
                  {linkEvents.length > 0 && (
                    <optgroup label="Evento específico">
                      {linkEvents.map((ev) => (
                        <option key={ev.id} value={`/?tab=events&event=${ev.id}`}>{ev.title.slice(0, 70)}</option>
                      ))}
                    </optgroup>
                  )}
                  {!NOTICE_LINK_TARGETS.some((l) => l.path === s.linkPath) &&
                    !linkPolls.some((p) => s.linkPath === `/?tab=polls&poll=${p.id}`) &&
                    !linkEvents.some((ev) => s.linkPath === `/?tab=events&event=${ev.id}`) && (
                      <option value={s.linkPath}>Página salva anteriormente</option>
                    )}
                </select>
                <p className="mt-1 text-[11px] text-[#16232D]/55">O morador cai direto nesta tela ao tocar na notificação.</p>
              </div>
            </div>

            <div className="space-y-2">
              <label className={labelCls}>Imagem (opcional)</label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="min-h-[40px] px-3.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <ImageIcon className="w-4 h-4" /> {uploading ? 'Enviando…' : s.imageUrl ? 'Trocar imagem' : 'Enviar imagem'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    disabled={uploading}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setUploading(true);
                      setImgError(null);
                      try {
                        const url = await uploadNoticeImage(tenantId, file);
                        setS((prev) => ({ ...prev, imageUrl: url }));
                      } catch (err) {
                        setImgError(err instanceof Error ? err.message : 'Falha no envio.');
                      } finally {
                        setUploading(false);
                      }
                    }}
                  />
                </label>
                {s.imageUrl && (
                  <button type="button" onClick={() => setS({ ...s, imageUrl: '' })} className="text-xs text-red-700 underline cursor-pointer">
                    Remover imagem
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#16232D]/55">PNG, JPG ou WebP até 2 MB. Recomendado 1200×600 px (2:1).</p>
              {imgError && <p className="text-xs text-red-700">{imgError}</p>}
            </div>

            <fieldset className="space-y-2">
              <legend className={labelCls}>Destinatários *</legend>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: 'Todos os moradores aprovados' },
                    { id: 'event', label: 'Inscritos em um evento' },
                    { id: 'selected', label: 'Selecionar moradores' },
                  ] as const
                ).map((o) => (
                  <label key={o.id} className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${s.audience.type === o.id ? 'border-[#0B3B5A] bg-[#0B3B5A] text-[#F1F6F6]' : 'border-[#0B3B5A]/15 text-[#0B3B5A]'}`}>
                    <input type="radio" name="audience" className="sr-only" checked={s.audience.type === o.id} onChange={() => setAudience(o.id)} />
                    {o.label}
                  </label>
                ))}
              </div>
              {s.audience.type === 'event' && (
                <select
                  value={s.audience.eventId || ''}
                  onChange={(e) => setS({ ...s, audience: { type: 'event', eventId: e.target.value } })}
                  className={inputCls}
                  aria-label="Evento"
                >
                  {events.length === 0 && <option value="">Nenhum evento cadastrado</option>}
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>{ev.title}</option>
                  ))}
                </select>
              )}
              {s.audience.type === 'selected' && (
                <div className="rounded-2xl border border-[#0B3B5A]/15 p-3 space-y-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#0B3B5A]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input value={residentQuery} onChange={(e) => setResidentQuery(e.target.value)} placeholder="Buscar morador por nome ou endereço" className={`${inputCls} pl-9`} />
                  </div>
                  <div className="text-[11px] text-[#16232D]/60">{selected.size} selecionado(s)</div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-[#0B3B5A]/8">
                    {filteredResidents.map((r) => (
                      <label key={r.id} className="flex items-center gap-2 py-2 text-xs cursor-pointer">
                        <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleResident(r.id)} className="accent-[#0B3B5A] w-4 h-4" />
                        <span className="font-medium text-[#0B3B5A]">{r.name}</span>
                        {r.detail && <span className="text-[#16232D]/55">{r.detail}</span>}
                      </label>
                    ))}
                    {filteredResidents.length === 0 && <p className="py-3 text-xs text-[#16232D]/60">Nenhum morador aprovado encontrado.</p>}
                  </div>
                </div>
              )}
            </fieldset>
          </div>

          {/* Prévia */}
          <div className="lg:col-span-2 space-y-3">
            <div className="text-xs font-semibold text-[#0B3B5A]">Prévia</div>
            <div className="rounded-2xl bg-[#16232D] text-white p-3 space-y-1 shadow">
              <div className="flex items-center gap-2 text-[10px] text-white/60">
                <img src="/pwa-192x192.png" alt="" className="w-4 h-4 rounded" /> {NOTICE_SENDER_LABEL} · agora
              </div>
              <div className="text-sm font-semibold">{s.title || 'Título do aviso'}</div>
              <div className="text-xs text-white/80 line-clamp-3">{s.body || 'Mensagem do aviso'}</div>
              {s.imageUrl && <img src={s.imageUrl} alt="" className="w-full max-h-32 object-cover rounded-lg mt-1" />}
            </div>
            <p className="text-[10px] text-[#16232D]/55">Notificação Push (aparência varia por aparelho e navegador).</p>
            <div className="rounded-2xl bg-white border border-[#2F7D24] p-3.5 space-y-1.5">
              <div className="text-[11px] text-[#2F7D24] font-medium">{category?.label || 'Categoria'} · agora</div>
              <div className="text-xs font-semibold text-[#0B3B5A]">{s.title || 'Título do aviso'}</div>
              {s.imageUrl && <img src={s.imageUrl} alt="" className="w-full max-h-32 object-cover rounded-xl" />}
              <p className="text-xs text-[#16232D]/80 whitespace-pre-line">{s.body || 'Mensagem do aviso'}</p>
              <div className="text-[10px] text-[#16232D]/50">Enviado por {NOTICE_SENDER_LABEL}</div>
            </div>
            <p className="text-[10px] text-[#16232D]/55 leading-snug">{NOTICE_INSTITUTIONAL_DISCLAIMER}</p>
          </div>
        </div>

        <div className="px-6 pb-6 space-y-3">
          {errors.length > 0 && (s.title || s.body) && (
            <ul className="text-[11px] text-red-700 list-disc pl-4">
              {errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
          <div className="flex flex-col lg:flex-row gap-2 lg:items-end">
            <button type="button" disabled={busy || errors.length > 0} onClick={() => onSaveDraft(s)} className="min-h-[44px] px-4 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold cursor-pointer disabled:opacity-50">
              Salvar rascunho
            </button>
            <div className="flex-1" />
            <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
              <div>
                <label className="block text-[11px] font-semibold text-[#0B3B5A] mb-1">Programar (horário de Brasília)</label>
                <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={inputCls} />
              </div>
              <button type="button" disabled={busy || errors.length > 0} onClick={() => onSend(s, 'schedule', when)} className="min-h-[44px] px-4 rounded-xl bg-white border border-[#0B3B5A]/20 text-[#0B3B5A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
                <CalendarClock className="w-4 h-4" /> Programar envio
              </button>
              <button type="button" disabled={busy || errors.length > 0} onClick={() => onSend(s, 'now')} className="min-h-[44px] px-4 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
                <Send className="w-4 h-4" /> Enviar agora
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// Categorias
// ----------------------------------------------------------------------------

const CategoryManager: React.FC<{ tenantId: string; categories: NoticeCategory[] }> = ({ tenantId, categories }) => {
  const [draft, setDraft] = useState<Record<string, NoticeCategory>>({});
  const [newLabel, setNewLabel] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (c: NoticeCategory) => {
    try {
      await saveNoticeCategory(tenantId, c);
      setDraft((d) => {
        const next = { ...d };
        delete next[c.categoryId];
        return next;
      });
      setMsg({ ok: true, text: `Categoria "${c.label}" salva.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'Falha ao salvar.' });
    }
  };

  const add = () => {
    const label = newLabel.trim();
    if (label.length < 2) return;
    const id = label
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    if (!id || categories.some((c) => c.categoryId === id)) {
      setMsg({ ok: false, text: 'Já existe uma categoria com esse nome.' });
      return;
    }
    void save({ categoryId: id, label, active: true, displayOrder: categories.length + 1 });
    setNewLabel('');
  };

  return (
    <div className="space-y-3">
      {msg && (
        <div className={`rounded-xl px-4 py-3 text-xs border ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'}`}>{msg.text}</div>
      )}
      <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 divide-y divide-[#0B3B5A]/8">
        {categories.map((c) => {
          const d = draft[c.categoryId] || c;
          const dirty = Boolean(draft[c.categoryId]);
          return (
            <div key={c.categoryId} className="p-3 flex flex-wrap items-center gap-2">
              <input
                value={d.label}
                maxLength={40}
                onChange={(e) => setDraft({ ...draft, [c.categoryId]: { ...d, label: e.target.value } })}
                className="flex-1 min-w-[160px] rounded-xl border border-[#0B3B5A]/15 px-3 py-2 text-xs"
                aria-label={`Nome da categoria ${c.label}`}
              />
              <label className="text-xs inline-flex items-center gap-1.5 min-h-[36px]">
                <input type="checkbox" checked={d.active} onChange={(e) => setDraft({ ...draft, [c.categoryId]: { ...d, active: e.target.checked } })} className="accent-[#0B3B5A]" />
                Ativa
              </label>
              <label className="text-xs inline-flex items-center gap-1.5 min-h-[36px]" title="Moradores não podem silenciar categorias essenciais">
                <input type="checkbox" checked={Boolean(d.essential)} onChange={(e) => setDraft({ ...draft, [c.categoryId]: { ...d, essential: e.target.checked } })} className="accent-[#0B3B5A]" />
                Essencial
              </label>
              <button type="button" disabled={!dirty} onClick={() => void save(d)} className="min-h-[36px] px-3 rounded-lg bg-[#0B3B5A] text-[#F1F6F6] text-[11px] font-semibold cursor-pointer disabled:opacity-40">
                Salvar
              </button>
            </div>
          );
        })}
      </div>
      <div className="flex gap-2">
        <input value={newLabel} maxLength={40} onChange={(e) => setNewLabel(e.target.value)} placeholder="Nova categoria" className="flex-1 rounded-xl border border-[#0B3B5A]/15 px-3 py-2 text-xs" />
        <button type="button" onClick={add} className="min-h-[40px] px-4 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold cursor-pointer">Adicionar</button>
      </div>
      <p className="text-[11px] text-[#16232D]/60">
        Categorias não são excluídas para preservar o histórico; desative as que não forem mais usadas.
      </p>
    </div>
  );
};
