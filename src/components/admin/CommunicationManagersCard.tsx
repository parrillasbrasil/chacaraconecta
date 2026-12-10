/**
 * Configurações do Master: convidar por e-mail quem publica comunicados
 * (acesso somente ao Mural de Comunicados) e remover esse acesso.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Megaphone, UserMinus } from 'lucide-react';
import {
  inviteCommunicationManager,
  listCommunicationManagers,
  revokeCommunicationManager,
  type CommunicationManagerItem,
} from '../../services/communicationManagerService';

export const CommunicationManagersCard: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const [managers, setManagers] = useState<CommunicationManagerItem[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const reload = useCallback(async () => {
    setManagers(await listCommunicationManagers(tenantId));
  }, [tenantId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('invite');
    setMessage(null);
    const res = await inviteCommunicationManager(tenantId, name, email);
    setMessage({ ok: res.ok, text: res.message });
    if (res.ok) {
      setName('');
      setEmail('');
    }
    await reload();
    setBusy(null);
  };

  const revoke = async (m: CommunicationManagerItem) => {
    setBusy(m.uid);
    setMessage(null);
    const res = await revokeCommunicationManager(tenantId, m.uid);
    setMessage({ ok: res.ok, text: res.ok ? `Acesso de ${m.name} removido.` : res.message });
    await reload();
    setBusy(null);
  };

  return (
    <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 space-y-4">
      <div className="flex items-start gap-3">
        <Megaphone className="w-5 h-5 text-[#2F7D24] shrink-0 mt-0.5" />
        <div>
          <h3 className="text-sm font-semibold text-[#0B3B5A]">Gestor de comunicados</h3>
          <p className="text-xs text-[#16232D]/65">
            Quem você convidar recebe um e-mail para criar a senha e entra no painel vendo só o Mural de
            Comunicados — sem acesso a moradores ou outros módulos.
          </p>
        </div>
      </div>

      <form onSubmit={invite} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nome"
          required
          minLength={2}
          maxLength={120}
          className="min-h-[44px] px-3 rounded-xl border border-[#0B3B5A]/20 text-sm"
        />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="E-mail"
          required
          maxLength={254}
          className="min-h-[44px] px-3 rounded-xl border border-[#0B3B5A]/20 text-sm"
        />
        <button
          type="submit"
          disabled={busy !== null}
          className="min-h-[44px] px-4 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          {busy === 'invite' && <Loader2 className="w-4 h-4 animate-spin" />}
          Convidar
        </button>
      </form>

      {message && (
        <p
          role="status"
          className={`text-xs rounded-xl px-3 py-2 ${
            message.ok ? 'bg-green-50 text-green-900 border border-green-200' : 'bg-red-50 text-red-900 border border-red-200'
          }`}
        >
          {message.text}
        </p>
      )}

      {managers.length > 0 && (
        <ul className="divide-y divide-[#0B3B5A]/10">
          {managers.map((m) => (
            <li key={m.uid} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#16232D] truncate">{m.name}</div>
                <div className="text-xs text-[#16232D]/60 truncate">{m.email}</div>
              </div>
              <button
                type="button"
                onClick={() => void revoke(m)}
                disabled={busy !== null}
                className="min-h-[44px] px-3 rounded-xl border border-red-300 text-red-800 text-xs font-semibold inline-flex items-center gap-2 hover:bg-red-50 disabled:opacity-60 cursor-pointer"
              >
                {busy === m.uid ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserMinus className="w-4 h-4" />}
                Remover acesso
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
