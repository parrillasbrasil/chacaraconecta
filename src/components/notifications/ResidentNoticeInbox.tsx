/**
 * CHÁCARA CONECTA — NOTIFICAÇÕES INTERNAS DO MORADOR (Central de Avisos v1)
 * Funciona independentemente da autorização de Web Push.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckCheck, ChevronRight, Info, SlidersHorizontal } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { User as FirebaseUser } from 'firebase/auth';
import { formatSaoPaulo, NOTICE_INSTITUTIONAL_DISCLAIMER } from '../../../shared/notices';
import {
  loadMutedCategories,
  markAllInboxRead,
  markInboxRead,
  saveMutedCategories,
  useNoticeCategories,
  type InboxNotification,
} from '../../services/noticeCenterService';

export const ResidentNoticeInbox: React.FC<{
  tenantId: string;
  user: FirebaseUser | null;
  items: InboxNotification[];
  unreadCount: number;
  onNavigate?: () => void;
}> = ({ tenantId, user, items, unreadCount, onNavigate }) => {
  const navigate = useNavigate();
  const categories = useNoticeCategories(tenantId, Boolean(user));
  const [filter, setFilter] = useState<'all' | 'unread' | string>('all');
  const [showPrefs, setShowPrefs] = useState(false);
  const [muted, setMuted] = useState<string[]>([]);
  const [prefsMsg, setPrefsMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !showPrefs) return;
    loadMutedCategories(tenantId, user.uid)
      .then(setMuted)
      .catch(() => setMuted([]));
  }, [showPrefs, tenantId, user]);

  const usedCategories = useMemo(() => {
    const ids = new Set(items.map((i) => i.categoryId));
    return categories.filter((c) => ids.has(c.categoryId));
  }, [categories, items]);

  const visible = items.filter((i) =>
    filter === 'all' ? true : filter === 'unread' ? !i.read : i.categoryId === filter,
  );

  const open = async (n: InboxNotification) => {
    if (!n.read) await markInboxRead(tenantId, n.notificationId).catch(() => undefined);
    if (n.linkPath && n.linkPath.startsWith('/') && !n.linkPath.startsWith('//')) {
      onNavigate?.();
      navigate(n.linkPath);
    }
  };

  const toggleMuted = async (categoryId: string) => {
    if (!user) return;
    const next = muted.includes(categoryId) ? muted.filter((m) => m !== categoryId) : [...muted, categoryId];
    setMuted(next);
    try {
      await saveMutedCategories(tenantId, user.uid, next);
      setPrefsMsg('Preferências salvas.');
    } catch {
      setPrefsMsg('Não foi possível salvar. Tente novamente.');
    }
  };

  const chip = (active: boolean) =>
    `min-h-[36px] px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
      active ? 'bg-[#143D30] text-[#F5F2E9]' : 'bg-white text-[#143D30]/80 border border-[#143D30]/10'
    }`;

  return (
    <section className="space-y-3" aria-label="Avisos do Chácara Conecta">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#143D30]">
          Avisos {unreadCount > 0 && <span className="text-[#39775B]">({unreadCount} não lidos)</span>}
        </h3>
        <div className="flex items-center gap-1">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() =>
                void markAllInboxRead(
                  tenantId,
                  items.filter((i) => !i.read).map((i) => i.notificationId),
                )
              }
              className="min-h-[36px] px-2.5 rounded-lg text-[11px] font-semibold text-[#39775B] hover:bg-[#143D30]/5 inline-flex items-center gap-1 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" /> Marcar todas
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowPrefs((v) => !v)}
            aria-expanded={showPrefs}
            className="min-h-[36px] px-2.5 rounded-lg text-[11px] font-semibold text-[#143D30] hover:bg-[#143D30]/5 inline-flex items-center gap-1 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Preferências
          </button>
        </div>
      </div>

      {showPrefs && (
        <div className="rounded-2xl bg-white border border-[#143D30]/12 p-3 space-y-2">
          <p className="text-[11px] text-[#242424]/70">
            Desmarque as categorias que você não quer receber (no app e por Push). Avisos gerais
            sempre chegam.
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {categories
              .filter((c) => c.active)
              .map((c) => (
                <label key={c.categoryId} className="flex items-center gap-2 text-xs text-[#242424]/85 min-h-[32px]">
                  <input
                    type="checkbox"
                    disabled={c.essential}
                    checked={c.essential || !muted.includes(c.categoryId)}
                    onChange={() => void toggleMuted(c.categoryId)}
                    className="accent-[#143D30] w-4 h-4"
                  />
                  <span>{c.label}</span>
                </label>
              ))}
          </div>
          {prefsMsg && <p className="text-[11px] text-[#39775B]">{prefsMsg}</p>}
        </div>
      )}

      <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        <button type="button" className={chip(filter === 'all')} onClick={() => setFilter('all')}>
          Todos ({items.length})
        </button>
        <button type="button" className={chip(filter === 'unread')} onClick={() => setFilter('unread')}>
          Não lidos ({unreadCount})
        </button>
        {usedCategories.map((c) => (
          <button key={c.categoryId} type="button" className={chip(filter === c.categoryId)} onClick={() => setFilter(c.categoryId)}>
            {c.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-2xl bg-white/70 border border-[#143D30]/10 p-5 text-center text-xs text-[#242424]/65">
          {items.length === 0 ? 'Você ainda não recebeu avisos.' : 'Nenhum aviso neste filtro.'}
        </div>
      ) : (
        <ul className="space-y-2">
          {visible.map((n) => (
            <li key={n.notificationId}>
              <div
                className={`rounded-2xl p-3.5 border space-y-1.5 ${
                  n.read ? 'bg-white/70 border-[#143D30]/10' : 'bg-white border-[#39775B] shadow-xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#39775B] font-medium">
                    {n.categoryLabel} · {formatSaoPaulo(n.createdAtIso)}
                  </span>
                  {!n.read && <span className="font-mono text-[10px] font-semibold text-[#143D30]">Novo</span>}
                </div>
                <div className="text-xs font-semibold text-[#143D30]">{n.title}</div>
                {n.imageUrl && (
                  <img src={n.imageUrl} alt="" loading="lazy" className="w-full max-h-40 object-cover rounded-xl" />
                )}
                <p className="text-xs text-[#242424]/80 whitespace-pre-line">{n.body}</p>
                <div className="text-[10px] text-[#242424]/50">Enviado por {n.senderLabel}</div>
                <div className="flex gap-2 pt-1">
                  {n.linkPath && n.linkPath !== '/' && (
                    <button
                      type="button"
                      onClick={() => void open(n)}
                      className="min-h-[36px] px-3 rounded-lg bg-[#143D30] text-[#F5F2E9] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      Ver conteúdo <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => void markInboxRead(tenantId, n.notificationId)}
                      className="min-h-[36px] px-3 rounded-lg bg-[#F5F2E9] text-[#143D30] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Marcar como lida
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[10px] text-[#242424]/55 leading-snug flex gap-1.5">
        <Info className="w-3 h-3 shrink-0 mt-0.5" />
        <span>{NOTICE_INSTITUTIONAL_DISCLAIMER}</span>
      </p>
    </section>
  );
};
