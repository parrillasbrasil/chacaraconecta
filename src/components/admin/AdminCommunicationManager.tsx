/**
 * CHÁCARA CONECTA — GESTÃO DE COMUNICAÇÃO E NOTIFICAÇÕES (CICLO C05)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * CRUD completo de comunicados oficiais no Cloud Firestore (`/tenants/{tenantId}/announcements`),
 * gestão de status (draft / published / expired), separação RBAC (`canManageCommunications` vs
 * exclusão exclusiva da Administração Oficial), cópia formatada para WhatsApp (Zero PII) e
 * painel de assinaturas Web Push / FCM (`/notificationSubscriptions`).
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Lock,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  Announcement,
  AnnouncementChannel,
  ANNOUNCEMENT_PRIORITY_LABELS,
  ANNOUNCEMENT_STATUS_LABELS,
  AnnouncementPriority,
  AnnouncementStatus,
  canApproveResidents,
  canManageCommunications,
  NOTIFICATION_TOPIC_LABELS,
  ROLE_LABELS,
  UserRole,
} from '../../domain/models';
import { useTenant } from '../../context/TenantContext';
import {
  buildWhatsAppAnnouncementText,
  dispatchServerWebPushNotification,
  fetchPushServerStatus,
  PushServerStatusResponse,
} from '../../services/communicationService';

const CHANNEL_OPTIONS: Array<{ id: AnnouncementChannel; label: string }> = [
  { id: 'app', label: 'App dos Moradores' },
  { id: 'push', label: 'Alerta Push / FCM' },
  { id: 'whatsapp', label: 'Texto p/ WhatsApp' },
  { id: 'email', label: 'E-mail Comunitário' },
];

const CATEGORY_PRESETS = [
  'Comunicado Oficial',
  'Eventos & Programação',
  'Portaria & Segurança',
  'Infraestrutura & Obras',
  'Gastronomia & Parceiros',
  'Convivência & Regras',
];

function slugifyAnnouncementId(title: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 32);
  return `ann-${base || 'comunicado'}-${Date.now().toString().slice(-4)}`;
}

export const AdminCommunicationManager: React.FC = () => {
  const {
    activeTenant,
    activeRole,
    adminAnnouncements,
    refreshAnnouncements,
    saveAnnouncement,
    removeAnnouncement,
    tenantNotificationSubscriptions,
    refreshNotificationSubscriptions,
  } = useTenant();

  const canManage = canManageCommunications(activeRole);
  const canDelete = canApproveResidents(activeRole);
  const isSuperAdmin = activeRole === UserRole.SUPER_ADMIN_MODTRAX;

  const [statusFilter, setStatusFilter] = useState<'all' | AnnouncementStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | AnnouncementPriority>('all');
  const [syncing, setSyncing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dispatchingPushId, setDispatchingPushId] = useState<string | null>(null);
  const [pushServerStatus, setPushServerStatus] = useState<PushServerStatusResponse | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    void fetchPushServerStatus().then(setPushServerStatus);
  }, []);

  // Modal de Criação / Edição
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Comunicado Oficial');
  const [priority, setPriority] = useState<AnnouncementPriority>('normal');
  const [status, setStatus] = useState<AnnouncementStatus>('published');
  const [expiresAt, setExpiresAt] = useState('');
  const [channels, setChannels] = useState<AnnouncementChannel[]>(['app', 'whatsapp']);
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const published = adminAnnouncements.filter((a) => a.status === 'published').length;
    const drafts = adminAnnouncements.filter((a) => a.status === 'draft').length;
    const highOrUrgent = adminAnnouncements.filter(
      (a) => a.status === 'published' && (a.priority === 'urgent' || a.priority === 'high'),
    ).length;
    const activeSubs = tenantNotificationSubscriptions.filter((s) => s.enabled).length;
    const validPushTokens = tenantNotificationSubscriptions.filter(
      (s) => s.enabled && s.tokenStatus === 'active' && Boolean(s.pushEndpoint),
    ).length;
    const invalidPushTokens = tenantNotificationSubscriptions.filter(
      (s) => s.tokenStatus === 'invalid',
    ).length;
    return { published, drafts, highOrUrgent, activeSubs, validPushTokens, invalidPushTokens };
  }, [adminAnnouncements, tenantNotificationSubscriptions]);

  const filteredAnnouncements = useMemo(() => {
    return adminAnnouncements.filter((ann) => {
      if (statusFilter !== 'all' && ann.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && ann.priority !== priorityFilter) return false;
      return true;
    });
  }, [adminAnnouncements, priorityFilter, statusFilter]);

  const handleSync = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      const [, , statusRes] = await Promise.all([
        refreshAnnouncements(),
        refreshNotificationSubscriptions(),
        fetchPushServerStatus(),
      ]);
      setPushServerStatus(statusRes);
      setBanner({
        type: 'success',
        message: 'Comunicados, assinaturas e status do servidor Web Push sincronizados.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleDispatchWebPush = async (ann: Announcement) => {
    setBanner(null);
    setDispatchingPushId(ann.announcementId);
    try {
      const topic =
        ann.priority === 'urgent'
          ? 'urgent'
          : ann.category.toLowerCase().includes('evento')
            ? 'events'
            : ann.category.toLowerCase().includes('gastro')
              ? 'gastronomy'
              : 'general';

      const result = await dispatchServerWebPushNotification({
        tenantId: activeTenant.tenantId,
        title: ann.title,
        body: ann.body.slice(0, 240),
        topic,
        url: '/',
        subscriptions: tenantNotificationSubscriptions,
      });

      if (result.invalidUserIds.length > 0) {
        await refreshNotificationSubscriptions();
      }
      setBanner({
        type: result.ok ? 'success' : 'error',
        message: result.message,
      });
    } finally {
      setDispatchingPushId(null);
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    setTitle('');
    setCategory('Comunicado Oficial');
    setPriority('normal');
    setStatus('published');
    setExpiresAt('');
    setChannels(['app', 'whatsapp']);
    setBody('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (ann: Announcement) => {
    setEditingId(ann.announcementId);
    setTitle(ann.title);
    setCategory(ann.category || 'Comunicado Oficial');
    setPriority(ann.priority);
    setStatus(ann.status);
    setExpiresAt(ann.expiresAt || '');
    setChannels(ann.channels && ann.channels.length > 0 ? ann.channels : ['app']);
    setBody(ann.body);
    setFormError(null);
    setModalOpen(true);
  };

  const toggleChannel = (ch: AnnouncementChannel) => {
    setChannels((prev) => {
      if (prev.includes(ch)) {
        const next = prev.filter((item) => item !== ch);
        return next.length > 0 ? next : ['app'];
      }
      return [...prev, ch].slice(0, 4);
    });
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBanner(null);
    setSaving(true);
    try {
      const announcementId = editingId || slugifyAnnouncementId(title);
      const res = await saveAnnouncement({
        announcementId,
        tenantId: activeTenant.tenantId,
        title,
        body,
        category,
        priority,
        channels,
        expiresAt,
        status,
      });
      if (!res.ok) {
        setFormError(res.message);
        return;
      }
      setModalOpen(false);
      setBanner({ type: 'success', message: res.message });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (ann: Announcement, nextStatus: AnnouncementStatus) => {
    setBanner(null);
    setBusyId(ann.announcementId);
    try {
      const res = await saveAnnouncement({
        announcementId: ann.announcementId,
        tenantId: ann.tenantId,
        title: ann.title,
        body: ann.body,
        category: ann.category || 'Comunicado Oficial',
        priority: ann.priority,
        channels: ann.channels && ann.channels.length > 0 ? ann.channels : ['app'],
        expiresAt: ann.expiresAt || '',
        status: nextStatus,
      });
      setBanner({
        type: res.ok ? 'success' : 'error',
        message: res.message,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (ann: Announcement) => {
    setBanner(null);
    setBusyId(ann.announcementId);
    try {
      const res = await removeAnnouncement(ann.announcementId, Boolean(ann.isDemoData));
      setBanner({
        type: res.ok ? 'success' : 'error',
        message: res.message,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyWhatsApp = async (ann: Announcement) => {
    const formatted = buildWhatsAppAnnouncementText(activeTenant.name, ann);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(formatted);
      }
      setCopiedId(ann.announcementId);
      setBanner({
        type: 'success',
        message: `Texto formatado de "${ann.title}" copiado para a área de transferência (pronto para grupos de WhatsApp, sem PII).`,
      });
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === ann.announcementId ? null : curr));
      }, 2500);
    } catch {
      setBanner({
        type: 'error',
        message: 'Não foi possível acessar a área de transferência automaticamente neste navegador.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* KPIs de Comunicação & Notificações (Ciclo C05) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <span className="text-xs text-[#242424]/65">Comunicados Publicados</span>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {stats.published} ativos
          </div>
          <span className="text-[11px] text-[#39775B]">Visíveis no App dos Moradores</span>
        </div>

        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <span className="text-xs text-[#242424]/65">Rascunhos em Revisão</span>
          <div className="font-mono text-2xl font-semibold text-amber-800 tabular-nums">
            {stats.drafts} rascunhos
          </div>
          <span className="text-[11px] text-[#242424]/60">Ocultos até publicação oficial</span>
        </div>

        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <span className="text-xs text-[#242424]/65">Prioridade Alta / Urgente</span>
          <div className="font-mono text-2xl font-semibold text-red-800 tabular-nums">
            {stats.highOrUrgent} avisos
          </div>
          <span className="text-[11px] text-[#242424]/60">Destaque na Central de Notificações</span>
        </div>

        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <span className="text-xs text-[#242424]/65">Assinantes Push / FCM</span>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {stats.activeSubs} / {tenantNotificationSubscriptions.length}
          </div>
          <span className="text-[11px] text-[#39775B]">
            Opt-ins ativos no Firestore (Zero PII)
          </span>
        </div>
      </div>

      {/* Governança RBAC + Barra de Ações */}
      {!canManage ? (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-5 text-xs text-amber-950 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-sm">
              Separação RBAC de Comunicação Oficial (Ciclo C05)
            </div>
            <p className="leading-relaxed">
              O perfil selecionado (<strong>{ROLE_LABELS[activeRole]}</strong>) possui acesso somente leitura. Apenas o{' '}
              <strong>Gestor de Comunicação</strong>, o <strong>Administrador da Comunidade</strong> e o{' '}
              <strong>Super Admin MODTRAX</strong> podem criar, editar ou publicar comunicados no Cloud Firestore.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#143D30]/5 border border-[#143D30]/15 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-[#143D30]">
            <ShieldCheck className="w-4 h-4 text-[#39775B] shrink-0" />
            <span>
              <strong>Central de Comunicação C05:</strong> Publicação direta no App dos Moradores,
              texto pronto para WhatsApp e controle de expiração. Exclusão definitiva restrita à Administração Oficial.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={syncing}
              className="px-3 py-2 rounded-xl bg-white border border-[#143D30]/15 text-xs font-semibold text-[#143D30] hover:bg-[#F5F2E9] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Sincronizar</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#C8AD77]" />
              <span>Novo Comunicado</span>
            </button>
          </div>
        </div>
      )}

      {banner && (
        <div
          className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
            banner.type === 'success'
              ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#39775B]" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {/* Filtros por Status e Prioridade */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Todos (${adminAnnouncements.length})` },
              { id: 'published', label: `Publicados (${stats.published})` },
              { id: 'draft', label: `Rascunhos (${stats.drafts})` },
              { id: 'expired', label: 'Expirados' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'bg-white border border-[#143D30]/10 text-[#242424]/75 hover:text-[#143D30]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="priority-filter" className="text-[#242424]/65 font-medium">
            Prioridade:
          </label>
          <select
            id="priority-filter"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | AnnouncementPriority)}
            className="rounded-xl border border-[#143D30]/15 bg-white px-3 py-2 text-xs text-[#143D30] font-medium"
          >
            <option value="all">Todas</option>
            <option value="urgent">Urgente</option>
            <option value="high">Alta Prioridade</option>
            <option value="normal">Informativo</option>
          </select>
        </div>
      </div>

      {/* Lista de Comunicados */}
      <div className="space-y-4">
        {filteredAnnouncements.length === 0 ? (
          <div className="rounded-3xl bg-white border border-[#143D30]/10 p-10 text-center space-y-3">
            <Megaphone className="w-8 h-8 text-[#39775B] mx-auto" />
            <div className="font-editorial text-lg font-semibold text-[#143D30]">
              Nenhum comunicado encontrado com os filtros selecionados
            </div>
            <p className="text-xs text-[#242424]/65">
              Ajuste os filtros de status ou prioridade, ou crie um novo comunicado oficial para os moradores.
            </p>
          </div>
        ) : (
          filteredAnnouncements.map((ann) => {
            const isLockedExpired = ann.status === 'expired' && !isSuperAdmin;
            const isBusy = busyId === ann.announcementId;
            return (
              <article
                key={ann.announcementId}
                className="rounded-3xl bg-white border border-[#143D30]/10 p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                      <span
                        className={
                          ann.priority === 'urgent'
                            ? 'text-red-700'
                            : ann.priority === 'high'
                            ? 'text-amber-800'
                            : 'text-[#39775B]'
                        }
                      >
                        {ANNOUNCEMENT_PRIORITY_LABELS[ann.priority]}
                      </span>
                      <span className="text-[#242424]/30">·</span>
                      <span className="text-[#242424]/70">{ann.category}</span>
                      <span className="text-[#242424]/30">·</span>
                      <span
                        className={
                          ann.status === 'published'
                            ? 'text-[#143D30]'
                            : ann.status === 'draft'
                            ? 'text-amber-700'
                            : 'text-[#242424]/55'
                        }
                      >
                        Status: {ANNOUNCEMENT_STATUS_LABELS[ann.status]}
                      </span>
                      <span className="text-[#242424]/30">·</span>
                      <span className="font-mono text-[#242424]/55">
                        {ann.isDemoData ? 'Demonstrativo' : 'Cloud Firestore'}
                      </span>
                    </div>

                    <h3 className="font-editorial text-xl font-semibold text-[#143D30]">
                      {ann.title}
                    </h3>
                    <p className="text-xs text-[#242424]/80 leading-relaxed whitespace-pre-line">
                      {ann.body}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyWhatsApp(ann)}
                      className="px-3 py-1.5 rounded-xl bg-[#F5F2E9] border border-[#143D30]/15 text-[11px] font-semibold text-[#143D30] hover:bg-[#ECE7DA] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedId === ann.announcementId ? (
                        <Check className="w-3.5 h-3.5 text-[#39775B]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#39775B]" />
                      )}
                      <span>
                        {copiedId === ann.announcementId ? 'Copiado!' : 'Copiar WhatsApp'}
                      </span>
                    </button>

                    {canManage && ann.status === 'draft' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQuickStatus(ann, 'published')}
                        className="px-3 py-1.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-[11px] font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Send className="w-3 h-3 text-[#C8AD77]" />
                        <span>Publicar</span>
                      </button>
                    )}

                    {canManage && ann.status === 'published' && (
                      <>
                        <button
                          type="button"
                          disabled={dispatchingPushId === ann.announcementId}
                          onClick={() => void handleDispatchWebPush(ann)}
                          className="px-3 py-1.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-[11px] font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <BellRing className="w-3 h-3 text-[#C8AD77]" />
                          <span>
                            {dispatchingPushId === ann.announcementId
                              ? 'Enviando...'
                              : 'Disparar Push'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleQuickStatus(ann, 'expired')}
                          className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                        >
                          Expirar
                        </button>
                      </>
                    )}

                    {canManage && (
                      <button
                        type="button"
                        disabled={isBusy || isLockedExpired}
                        title={
                          isLockedExpired
                            ? 'Comunicados expirados são bloqueados para edição conforme firestore.rules (somente Super Admin).'
                            : 'Editar comunicado'
                        }
                        onClick={() => openEditModal(ann)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-[#143D30]/15 text-[11px] font-semibold text-[#143D30] hover:bg-[#F5F2E9] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isLockedExpired ? (
                          <Lock className="w-3 h-3" />
                        ) : (
                          <Edit3 className="w-3 h-3" />
                        )}
                        <span>{isLockedExpired ? 'Expirado' : 'Editar'}</span>
                      </button>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDelete(ann)}
                        className="px-2.5 py-1.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[11px] font-semibold hover:bg-red-100 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Excluir</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#143D30]/10 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#242424]/65">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>
                      Publicado em <strong className="font-mono">{ann.publishedAt}</strong>
                    </span>
                    {ann.expiresAt && (
                      <span>
                        Validade: <strong className="font-mono">{ann.expiresAt}</strong>
                      </span>
                    )}
                    <span>
                      Canais:{' '}
                      <strong>
                        {(ann.channels && ann.channels.length > 0 ? ann.channels : ['app'])
                          .map((ch) => CHANNEL_OPTIONS.find((o) => o.id === ch)?.label || ch)
                          .join(', ')}
                      </strong>
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-[#242424]/50">
                    ID: {ann.announcementId}
                  </span>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Painel Auditado de Assinaturas & Prontidão Web Push (Ciclo C14.4) */}
      <section className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#143D30]/10 pb-4">
          <div className="flex items-center gap-2.5">
            <BellRing className="w-5 h-5 text-[#39775B]" />
            <div>
              <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                Auditoria & Base de Assinaturas Web Push (C14.4 · Zero PII)
              </h3>
              <p className="text-xs text-[#242424]/65">
                Registros persistidos em <code className="font-mono">/notificationSubscriptions</code> com validação de tokens ativos e descarte automático de tokens inválidos (HTTP 404/410).
              </p>
            </div>
          </div>
          <span className="font-mono text-xs text-[#143D30] font-semibold tabular-nums">
            {stats.validPushTokens} tokens ativos · {stats.invalidPushTokens} inválidos · {stats.activeSubs}/{tenantNotificationSubscriptions.length} opt-ins
          </span>
        </div>

        {/* Diagnóstico Real do Servidor Web Push + Matriz Android / iOS / PWA */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-2xl bg-[#F5F2E9] border border-[#143D30]/10 p-3.5 space-y-1">
            <div className="font-semibold text-[#143D30]">Servidor Web Push (VAPID)</div>
            <div
              className={`font-mono text-[11px] font-semibold ${
                pushServerStatus?.vapidConfigured ? 'text-[#39775B]' : 'text-amber-800'
              }`}
            >
              {pushServerStatus?.vapidConfigured
                ? 'VAPID Configurado e Pronto'
                : 'Aguardando VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY'}
            </div>
            <p className="text-[11px] text-[#242424]/70">
              Service Worker: <code className="font-mono">{pushServerStatus?.serviceWorkerPushScript || '/sw-push.js'}</code>
            </p>
          </div>

          <div className="rounded-2xl bg-[#F5F2E9] border border-[#143D30]/10 p-3.5 space-y-1">
            <div className="font-semibold text-[#143D30]">Android & Desktop PWA</div>
            <div className="text-[11px] text-[#39775B] font-semibold">
              Primeiro e segundo plano suportados
            </div>
            <p className="text-[11px] text-[#242424]/70">
              Chrome, Edge, Firefox e PWA instalado suportam PushManager + Service Worker nativamente.
            </p>
          </div>

          <div className="rounded-2xl bg-[#F5F2E9] border border-[#143D30]/10 p-3.5 space-y-1">
            <div className="font-semibold text-[#143D30]">iOS (iPhone / iPad)</div>
            <div className="text-[11px] text-amber-800 font-semibold">
              Requer PWA na Tela de Início (iOS 16.4+)
            </div>
            <p className="text-[11px] text-[#242424]/70">
              A Apple habilita Web Push somente quando o morador instala o app na Tela de Início via Safari.
            </p>
          </div>
        </div>

        {tenantNotificationSubscriptions.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#143D30]/10 text-[#242424]/60 bg-[#F5F2E9]/60">
                  <th className="py-2.5 px-3 font-medium">Dispositivo / Plataforma</th>
                  <th className="py-2.5 px-3 font-medium">Permissão</th>
                  <th className="py-2.5 px-3 font-medium">Token Web Push</th>
                  <th className="py-2.5 px-3 font-medium">Tópicos Assinados</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium text-right">Atualizado em</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#143D30]/10">
                {tenantNotificationSubscriptions.map((sub) => (
                  <tr key={sub.userId}>
                    <td className="py-2.5 px-3 font-medium text-[#143D30]">
                      {sub.deviceLabel}{' '}
                      <span className="font-mono text-[10px] text-[#242424]/55">
                        ({sub.platform})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">{sub.permissionStatus}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">
                      {sub.tokenStatus === 'active' && sub.pushEndpoint ? (
                        <span className="text-[#39775B] font-semibold">Ativo (VAPID)</span>
                      ) : sub.tokenStatus === 'invalid' ? (
                        <span className="text-red-700 font-semibold" title={sub.lastDispatchError}>
                          Inválido (404/410)
                        </span>
                      ) : (
                        <span className="text-[#242424]/55">Apenas 1º plano</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-[#242424]/80">
                      {sub.topics.map((t) => NOTIFICATION_TOPIC_LABELS[t] || t).join(', ')}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">
                      <span className={sub.enabled ? 'text-[#39775B]' : 'text-[#242424]/55'}>
                        {sub.enabled ? 'Ativo' : 'Pausado'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                      {sub.updatedAtLabel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal de Criação / Edição de Comunicado */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Editor de Comunicado Oficial"
        >
          <form
            onSubmit={handleSubmitForm}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-[#143D30]/15 p-6 sm:p-8 space-y-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#143D30]/10 pb-4">
              <div>
                <div className="text-xs font-semibold text-[#39775B]">
                  Comunicação Oficial · {activeTenant.name}
                </div>
                <h2 className="font-editorial text-2xl font-semibold text-[#143D30]">
                  {editingId ? 'Editar Comunicado' : 'Novo Comunicado Comunitário'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-xl hover:bg-[#F5F2E9] text-[#242424]/70 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#143D30] mb-1">
                  Título do Comunicado (mín. 4, máx. 140 caracteres)
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Horário especial da portaria durante o Natal Encantado"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-xs text-[#242424]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#143D30] mb-1">
                    Categoria
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2.5 text-xs text-[#242424]"
                  >
                    {CATEGORY_PRESETS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#143D30] mb-1">
                    Prioridade
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2.5 text-xs text-[#242424]"
                  >
                    <option value="normal">Informativo</option>
                    <option value="high">Alta Prioridade</option>
                    <option value="urgent">Urgente</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#143D30] mb-1">
                    Status de Publicação
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AnnouncementStatus)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2.5 text-xs text-[#242424]"
                  >
                    <option value="published">Publicado (Imediato no App)</option>
                    <option value="draft">Rascunho (Revisão Interna)</option>
                    <option value="expired">Expirado (Arquivado)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#143D30] mb-1">
                    Data de Validade (Opcional)
                  </label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-xs font-mono text-[#242424]"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#143D30] mb-1.5">
                    Canais de Distribuição (máx. 4)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {CHANNEL_OPTIONS.map((ch) => (
                      <label
                        key={ch.id}
                        className="flex items-center gap-2 text-xs text-[#242424] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={channels.includes(ch.id)}
                          onChange={() => toggleChannel(ch.id)}
                          className="rounded border-[#143D30]/30 accent-[#143D30]"
                        />
                        <span>{ch.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#143D30] mb-1">
                  Texto do Comunicado (mín. 10, máx. 4000 caracteres)
                </label>
                <textarea
                  required
                  minLength={10}
                  maxLength={4000}
                  rows={5}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Escreva a orientação completa aos moradores, sem incluir dados pessoais sensíveis (Zero PII)..."
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-xs text-[#242424] leading-relaxed"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#143D30]/10">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-[#F5F2E9] text-xs font-semibold text-[#242424] hover:bg-[#ECE7DA] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 text-[#C8AD77]" />
                <span>{saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Publicar / Salvar'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
