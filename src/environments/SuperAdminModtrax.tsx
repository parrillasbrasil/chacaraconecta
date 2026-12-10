/**
 * CHÁCARA CONECTA — AMBIENTE E: SUPER ADMIN MODTRAX (CICLO C22)
 * Desenvolvido por MODTRAX | Versão 1.1.0
 *
 * Gerenciamento multi-tenant de comunidades com persistência no Cloud Firestore,
 * catálogo das entidades Firestore, health check em tempo real do backend Node.js (/api/health)
 * e governança C00–C25 (C18 e C19 cancelados definitivamente; C22–C25 Academia Conecta & Portal Profissional).
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Database,
  Layers,
  PlusCircle,
  RefreshCw,
} from 'lucide-react';
import { BrandSymbol, ModtraxFooter } from '../components/ui/DesignSystem';
import { isValidResourceId } from '../domain/models';
import { useTenant } from '../context/TenantContext';
import { FIREBASE_RUNTIME_INFO } from '../services/firebase';

interface BackendHealthResponse {
  status: string;
  service: string;
  developer: string;
  version: string;
  cycle: string;
  multiTenantMode: string;
  timestamp: string;
}

export const SuperAdminModtrax: React.FC = () => {
  const {
    tenants,
    activeTenant,
    setActiveTenantId,
    firebaseStatus,
    saveTenantConfig,
    provisionTenantInFirestore,
  } = useTenant();

  const [health, setHealth] = useState<BackendHealthResponse | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);

  // C01: Provisionamento de novo Tenant / Comunidade
  const [newTenantId, setNewTenantId] = useState('');
  const [newTenantName, setNewTenantName] = useState('');
  const [newTenantSlogan, setNewTenantSlogan] = useState(
    'Conectando pessoas. Fortalecendo nossa comunidade.',
  );
  const [newTenantCity, setNewTenantCity] = useState('Porto Alegre / RS');
  const [newTenantHouseholds, setNewTenantHouseholds] = useState(250);
  const [newPrimaryColor, setNewPrimaryColor] = useState('#0B3B5A');
  const [newSecondaryColor, setNewSecondaryColor] = useState('#2F7D24');
  const [newAccentColor, setNewAccentColor] = useState('#8BC34A');
  const [submittingTenant, setSubmittingTenant] = useState(false);
  const [tenantBanner, setTenantBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const checkBackendHealth = async () => {
    setLoadingHealth(true);
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = (await res.json()) as BackendHealthResponse;
        setHealth(data);
      }
    } catch {
      setHealth(null);
    } finally {
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    void checkBackendHealth();
  }, []);

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setTenantBanner(null);

    const normalizedSlug = newTenantId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-');

    if (!isValidResourceId(normalizedSlug)) {
      setTenantBanner({
        type: 'error',
        message:
          'Identificador da comunidade inválido. Use apenas letras minúsculas, números e hífens (ex: reserva-das-aguas).',
      });
      return;
    }

    setSubmittingTenant(true);
    try {
      await saveTenantConfig({
        tenantId: normalizedSlug,
        slug: normalizedSlug,
        name: newTenantName.trim(),
        slogan: newTenantSlogan.trim(),
        primaryColor: newPrimaryColor,
        secondaryColor: newSecondaryColor,
        accentColor: newAccentColor,
        status: 'active',
      });
      setActiveTenantId(normalizedSlug);
      setNewTenantId('');
      setNewTenantName('');
      setTenantBanner({
        type: 'success',
        message: `Comunidade "${newTenantName}" (${normalizedSlug}) cadastrada com sucesso.`,
      });
    } catch (err) {
      setTenantBanner({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível cadastrar a comunidade.',
      });
    } finally {
      setSubmittingTenant(false);
    }
  };

  const handleSyncActiveTenant = async () => {
    setTenantBanner(null);
    setSubmittingTenant(true);
    try {
      await provisionTenantInFirestore(activeTenant);
      setTenantBanner({
        type: 'success',
        message: `Comunidade "${activeTenant.name}" sincronizada.`,
      });
    } catch (err) {
      setTenantBanner({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível sincronizar a comunidade.',
      });
    } finally {
      setSubmittingTenant(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F6F6] text-[#16232D]">
      <header className="sticky top-0 z-30 h-16 bg-[#072B42] text-[#F1F6F6] border-b border-white/10 px-6 flex items-center justify-between gap-8">
        <div className="inline-flex items-center gap-3 font-editorial text-lg font-semibold text-white whitespace-nowrap shrink-0">
          <BrandSymbol size={38} onDark />
          <span>Super Admin MODTRAX · Gestão de Comunidades</span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/admin"
            className="px-3.5 py-2 rounded-xl bg-white/10 text-[#F1F6F6] text-xs font-semibold hover:bg-white/15 whitespace-nowrap shrink-0"
          >
            Painel Admin ({activeTenant.name})
          </Link>
          <Link
            to="/"
            className="px-3.5 py-2 rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-xs font-semibold hover:bg-[#9DD05E] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>App dos Moradores</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 space-y-8">
        {tenantBanner && (
          <div
            className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
              tenantBanner.type === 'success'
                ? 'bg-[#0B3B5A]/10 border-[#0B3B5A]/25 text-[#0B3B5A]'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {tenantBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#2F7D24]" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
            )}
            <span>{tenantBanner.message}</span>
          </div>
        )}

        {/* SELETOR MULTI-TENANT DE COMUNIDADES (Seção 3 e 26.2) */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B3B5A]">
                Comunidades
              </h1>
              <p className="text-sm text-[#16232D]/75 mt-1">
                Selecione a comunidade ativa ou cadastre uma nova comunidade.
              </p>
            </div>
            <button
              type="button"
              disabled={submittingTenant}
              onClick={() => void handleSyncActiveTenant()}
              className="px-4 py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${submittingTenant ? 'animate-spin' : ''}`} />
              <span>Sincronizar comunidade ativa</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {tenants.map((t) => {
              const isSelected = t.tenantId === activeTenant.tenantId;
              return (
                <div
                  key={t.tenantId}
                  className={`rounded-3xl bg-white p-6 border transition-colors flex flex-col justify-between space-y-4 ${
                    isSelected ? 'border-[#0B3B5A] shadow-sm' : 'border-[#0B3B5A]/15'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-[#2F7D24] font-semibold">
                        tenantId: {t.tenantId}
                      </span>
                      <span className="font-mono uppercase text-[11px] text-[#0B3B5A]">
                        {t.status}
                      </span>
                    </div>
                    <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                      {t.name}
                    </h2>
                    <p className="text-xs text-[#16232D]/75">{t.slogan}</p>
                    <p className="text-xs text-[#16232D]/65 font-mono tabular-nums">
                      {t.cityState} · {t.householdsCount} unidades residenciais · {t.activeModules.length} módulos
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[#0B3B5A]/10">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-5 h-5 rounded-full border border-black/10"
                        style={{ backgroundColor: t.primaryColor }}
                        title={`Primária: ${t.primaryColor}`}
                      />
                      <span
                        className="w-5 h-5 rounded-full border border-black/10"
                        style={{ backgroundColor: t.secondaryColor }}
                        title={`Secundária: ${t.secondaryColor}`}
                      />
                      <span
                        className="w-5 h-5 rounded-full border border-black/10"
                        style={{ backgroundColor: t.accentColor }}
                        title={`Destaque: ${t.accentColor}`}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveTenantId(t.tenantId)}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold min-h-[40px] cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                          : 'bg-[#F1F6F6] text-[#0B3B5A] hover:bg-[#E1ECEC]'
                      }`}
                    >
                      {isSelected ? 'Comunidade ativa' : 'Ativar esta comunidade'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* CADASTRO DE NOVA COMUNIDADE */}
        <section className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2.5">
            <PlusCircle className="w-5 h-5 text-[#2F7D24]" />
            <div>
              <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                Cadastrar Nova Comunidade
              </h2>
              <p className="text-xs text-[#16232D]/70">
                Cria uma nova comunidade, com identidade visual e moradores próprios, separada das demais.
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateTenant} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                Identificador da comunidade (ex: reserva-do-lago)
              </label>
              <input
                type="text"
                required
                maxLength={64}
                value={newTenantId}
                onChange={(e) => setNewTenantId(e.target.value)}
                placeholder="reserva-do-lago"
                className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-xs font-mono text-[#16232D]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                Nome Oficial da Comunidade
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={newTenantName}
                onChange={(e) => setNewTenantName(e.target.value)}
                placeholder="Reserva do Lago"
                className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-xs text-[#16232D]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                Cidade / UF & Total de Residências
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={newTenantCity}
                  onChange={(e) => setNewTenantCity(e.target.value)}
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3 py-2.5 text-xs text-[#16232D]"
                />
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={newTenantHouseholds}
                  onChange={(e) => setNewTenantHouseholds(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3 py-2.5 text-xs font-mono text-[#16232D]"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                Slogan da Comunidade
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={newTenantSlogan}
                onChange={(e) => setNewTenantSlogan(e.target.value)}
                className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-xs text-[#16232D]"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-[#0B3B5A] mb-1">
                  Primária
                </label>
                <input
                  type="text"
                  value={newPrimaryColor}
                  onChange={(e) => setNewPrimaryColor(e.target.value)}
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-2.5 py-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0B3B5A] mb-1">
                  Secundária
                </label>
                <input
                  type="text"
                  value={newSecondaryColor}
                  onChange={(e) => setNewSecondaryColor(e.target.value)}
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-2.5 py-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0B3B5A] mb-1">
                  Destaque
                </label>
                <input
                  type="text"
                  value={newAccentColor}
                  onChange={(e) => setNewAccentColor(e.target.value)}
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-2.5 py-2.5 text-xs font-mono"
                />
              </div>
            </div>

            <div className="md:col-span-3 flex justify-end pt-2">
              <button
                type="submit"
                disabled={submittingTenant}
                className="px-5 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 text-[#8BC34A]" />
                <span>Provisionar Comunidade e Ativar</span>
              </button>
            </div>
          </form>
        </section>

        {/* TELEMETRIA REAL DO BACKEND NODE.JS (/api/health) E FIREBASE */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Activity className="w-5 h-5 text-[#2F7D24]" />
                <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                  Status do Servidor
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void checkBackendHealth()}
                className="px-3 py-1.5 rounded-xl bg-[#F1F6F6] text-xs font-semibold text-[#0B3B5A] hover:bg-[#E1ECEC] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? 'animate-spin' : ''}`} />
                <span>Verificar</span>
              </button>
            </div>

            {health ? (
              <div className="rounded-2xl bg-[#F1F6F6] p-4 font-mono text-xs space-y-1.5 tabular-nums">
                <div>
                  <strong>Status:</strong> {health.status}
                </div>
                <div>
                  <strong>Serviço:</strong> {health.service} ({health.developer})
                </div>
                <div>
                  <strong>Versão:</strong> {health.version}
                </div>
                <div>
                  <strong>Horário do servidor:</strong> {health.timestamp}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#F1F6F6] p-4 text-xs text-[#16232D]/75">
                Verificando o servidor...
              </div>
            )}
          </div>

          <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Database className="w-5 h-5 text-[#2F7D24]" />
              <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                Banco de Dados
              </h2>
            </div>
            <div className="rounded-2xl bg-[#F1F6F6] p-4 font-mono text-xs space-y-1.5 tabular-nums">
              <div>
                <strong>Project ID:</strong> {FIREBASE_RUNTIME_INFO.projectId}
              </div>
              <div>
                <strong>Database ID:</strong> {FIREBASE_RUNTIME_INFO.firestoreDatabaseId}
              </div>
              <div>
                <strong>Auth Domain:</strong> {FIREBASE_RUNTIME_INFO.authDomain}
              </div>
              <div>
                <strong>Status de Conexão:</strong>{' '}
                {firebaseStatus?.message || 'Conectado.'}
              </div>
            </div>
          </div>
        </section>

      </main>

      <ModtraxFooter />
    </div>
  );
};
