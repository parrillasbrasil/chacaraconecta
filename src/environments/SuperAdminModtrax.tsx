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
import { ModtraxFooter } from '../components/ui/DesignSystem';
import { FIRESTORE_ENTITIES_CATALOG, isValidResourceId } from '../domain/models';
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

const ROADMAP_CYCLES = [
  { code: 'C00', title: 'Fundação, arquitetura e identidade visual', status: 'CONCLUÍDO' },
  {
    code: 'C01',
    title: 'Autenticação, moradores, multi-tenancy e permissões',
    status: 'CONCLUÍDO',
  },
  { code: 'C02', title: 'Gestão de eventos e calendário', status: 'CONCLUÍDO' },
  {
    code: 'C04',
    title: 'Aplicativo dos moradores (integração real)',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C05',
    title: 'Comunicação e notificações (FCM / Web Push)',
    status: 'CONCLUÍDO',
  },
  { code: 'C06', title: 'Food Trucks e cardápios', status: 'CONCLUÍDO' },
  { code: 'C07', title: 'Patrocinadores e parceiros', status: 'CONCLUÍDO' },
  {
    code: 'C08',
    title: 'Participação comunitária, Calendário de Food Trucks & Pet do Chácara',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C09',
    title: 'Chácara Pass Digital, QR Code por evento e Clube de Benefícios (zero financeiro)',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C10',
    title: 'Sorteios comunitários auditáveis e enquetes com voto único anônimo',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C11',
    title: 'Indicadores operacionais, auditoria imutável e governança de segurança',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C12',
    title: 'Empacotamento Android (Capacitor) e validação iOS/PWA',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C13',
    title: 'Homologação e implantação (Coolify / VPS MODTRAX)',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C14',
    title: 'Segurança, Chácara Pass Digital (regra única), Carimbos, Web Push real e Homologação',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C15',
    title: 'Divulgação simplificada dos Patrocinadores (6 Oficiais + 1 Master, zero contratos/financeiro)',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C16',
    title: 'Guia Comercial Externo (catálogo curado de comércios e serviços do entorno, sem classificados)',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C17',
    title: 'Mural de Memórias e Melhorias de Engajamento Comunitário',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C18',
    title: 'Cancelado definitivamente (fora de escopo do produto)',
    status: 'CANCELADO',
  },
  {
    code: 'C19',
    title: 'Cancelado definitivamente (fora de escopo do produto)',
    status: 'CANCELADO',
  },
  {
    code: 'C20',
    title: 'Evolução de Experiência, Performance e Distribuição Mobile/PWA',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C21',
    title: 'Homologação Final da Expansão e Publicação Assistida',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C22',
    title: 'Academia Conecta — Equipamentos, Categorias, Grupos Musculares, Vídeos Demonstrativos e QR Codes individuais',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C23',
    title:
      'Academia Conecta — Personal trainers moradores, Portal Profissional (login/permissões), verificação CREF e gerenciamento bilateral de alunos',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C24',
    title:
      'Academia Conecta — Dashboard profissional, fichas de treino versionadas, biblioteca de modelos, execução, agenda privada, comunicação e termos',
    status: 'CONCLUÍDO',
  },
  {
    code: 'C25',
    title:
      'Academia Conecta — Acompanhamento de evolução real, privacidade LGPD, notificações, auditoria, Painel Master e testes de segurança do portal profissional',
    status: 'AGUARDANDO APROVAÇÃO',
  },
];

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
  const [newPrimaryColor, setNewPrimaryColor] = useState('#143D30');
  const [newSecondaryColor, setNewSecondaryColor] = useState('#39775B');
  const [newAccentColor, setNewAccentColor] = useState('#C8AD77');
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
          'Identificador do tenant inválido. Use apenas letras minúsculas, números e hífens (ex: reserva-das-aguas).',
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
        message: `Comunidade "${newTenantName}" (${normalizedSlug}) provisionada na arquitetura multi-tenant e sincronizada com o Cloud Firestore.`,
      });
    } catch (err) {
      setTenantBanner({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível provisionar a comunidade no Cloud Firestore.',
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
        message: `Documento do tenant "${activeTenant.name}" (${activeTenant.tenantId}) sincronizado em /tenants/${activeTenant.tenantId}.`,
      });
    } catch (err) {
      setTenantBanner({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Falha ao sincronizar documento do tenant no Cloud Firestore.',
      });
    } finally {
      setSubmittingTenant(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F2E9] text-[#242424]">
      <header className="sticky top-0 z-30 h-16 bg-[#0D2920] text-[#F5F2E9] border-b border-white/10 px-6 flex items-center justify-between gap-8">
        <div className="font-editorial text-lg font-semibold text-white whitespace-nowrap shrink-0">
          Super Admin MODTRAX · Governança SaaS Multi-Tenant (Ciclo C01)
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/admin"
            className="px-3.5 py-2 rounded-xl bg-white/10 text-[#F5F2E9] text-xs font-semibold hover:bg-white/15 whitespace-nowrap shrink-0"
          >
            Painel Admin ({activeTenant.name})
          </Link>
          <Link
            to="/"
            className="px-3.5 py-2 rounded-xl bg-[#C8AD77] text-[#143D30] text-xs font-semibold hover:bg-[#d4bc89] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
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
                ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {tenantBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#39775B]" />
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
              <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#143D30]">
                Comunidades (Tenants) & Isolamento de Dados (Ciclo C01)
              </h1>
              <p className="text-sm text-[#242424]/75 mt-1">
                Troque o tenant ativo abaixo ou provisione uma nova comunidade para validar a adaptação dinâmica de identidade visual, moradores e regras Firestore.
              </p>
            </div>
            <button
              type="button"
              disabled={submittingTenant}
              onClick={() => void handleSyncActiveTenant()}
              className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${submittingTenant ? 'animate-spin' : ''}`} />
              <span>Sincronizar Tenant Ativo no Firestore</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {tenants.map((t) => {
              const isSelected = t.tenantId === activeTenant.tenantId;
              return (
                <div
                  key={t.tenantId}
                  className={`rounded-3xl bg-white p-6 border transition-colors flex flex-col justify-between space-y-4 ${
                    isSelected ? 'border-[#143D30] shadow-sm' : 'border-[#143D30]/15'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-[#39775B] font-semibold">
                        tenantId: {t.tenantId}
                      </span>
                      <span className="font-mono uppercase text-[11px] text-[#143D30]">
                        {t.status}
                      </span>
                    </div>
                    <h2 className="font-editorial text-2xl font-semibold text-[#143D30]">
                      {t.name}
                    </h2>
                    <p className="text-xs text-[#242424]/75">{t.slogan}</p>
                    <p className="text-xs text-[#242424]/65 font-mono tabular-nums">
                      {t.cityState} · {t.householdsCount} unidades residenciais · {t.activeModules.length} módulos
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[#143D30]/10">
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
                          ? 'bg-[#143D30] text-[#F5F2E9]'
                          : 'bg-[#F5F2E9] text-[#143D30] hover:bg-[#ECE7DA]'
                      }`}
                    >
                      {isSelected ? 'Tenant Ativo na Sessão' : 'Ativar este Tenant'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* FORMULÁRIO DE PROVISIONAMENTO DE NOVA COMUNIDADE MULTI-TENANT (Ciclo C01) */}
        <section className="rounded-3xl bg-white border border-[#143D30]/10 p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2.5">
            <PlusCircle className="w-5 h-5 text-[#39775B]" />
            <div>
              <h2 className="font-editorial text-xl font-semibold text-[#143D30]">
                Provisionar Nova Comunidade (SaaS Multi-Tenant — Ciclo C01)
              </h2>
              <p className="text-xs text-[#242424]/70">
                Cria um novo tenant isolado em <code className="font-mono">/tenants/&#123;tenantId&#125;</code> com identidade visual e escopo de moradores próprios.
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateTenant} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#143D30] mb-1">
                Slug / tenantId (ex: reserva-do-lago)
              </label>
              <input
                type="text"
                required
                maxLength={64}
                value={newTenantId}
                onChange={(e) => setNewTenantId(e.target.value)}
                placeholder="reserva-do-lago"
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-xs font-mono text-[#242424]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#143D30] mb-1">
                Nome Oficial da Comunidade
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={newTenantName}
                onChange={(e) => setNewTenantName(e.target.value)}
                placeholder="Reserva do Lago"
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-xs text-[#242424]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#143D30] mb-1">
                Cidade / UF & Total de Residências
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={newTenantCity}
                  onChange={(e) => setNewTenantCity(e.target.value)}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2.5 text-xs text-[#242424]"
                />
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={newTenantHouseholds}
                  onChange={(e) => setNewTenantHouseholds(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2.5 text-xs font-mono text-[#242424]"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#143D30] mb-1">
                Slogan da Comunidade
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={newTenantSlogan}
                onChange={(e) => setNewTenantSlogan(e.target.value)}
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-xs text-[#242424]"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-[#143D30] mb-1">
                  Primária
                </label>
                <input
                  type="text"
                  value={newPrimaryColor}
                  onChange={(e) => setNewPrimaryColor(e.target.value)}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-2.5 py-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#143D30] mb-1">
                  Secundária
                </label>
                <input
                  type="text"
                  value={newSecondaryColor}
                  onChange={(e) => setNewSecondaryColor(e.target.value)}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-2.5 py-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#143D30] mb-1">
                  Destaque
                </label>
                <input
                  type="text"
                  value={newAccentColor}
                  onChange={(e) => setNewAccentColor(e.target.value)}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-2.5 py-2.5 text-xs font-mono"
                />
              </div>
            </div>

            <div className="md:col-span-3 flex justify-end pt-2">
              <button
                type="submit"
                disabled={submittingTenant}
                className="px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 text-[#C8AD77]" />
                <span>Provisionar Comunidade e Ativar</span>
              </button>
            </div>
          </form>
        </section>

        {/* TELEMETRIA REAL DO BACKEND NODE.JS (/api/health) E FIREBASE */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Activity className="w-5 h-5 text-[#39775B]" />
                <h2 className="font-editorial text-xl font-semibold text-[#143D30]">
                  Health Check do Backend Node.js (<code className="font-mono text-sm">/api/health</code>)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void checkBackendHealth()}
                className="px-3 py-1.5 rounded-xl bg-[#F5F2E9] text-xs font-semibold text-[#143D30] hover:bg-[#ECE7DA] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? 'animate-spin' : ''}`} />
                <span>Verificar</span>
              </button>
            </div>

            {health ? (
              <div className="rounded-2xl bg-[#F5F2E9] p-4 font-mono text-xs space-y-1.5 tabular-nums">
                <div>
                  <strong>Status:</strong> {health.status}
                </div>
                <div>
                  <strong>Serviço:</strong> {health.service} ({health.developer})
                </div>
                <div>
                  <strong>Versão / Ciclo:</strong> {health.version} · {health.cycle}
                </div>
                <div>
                  <strong>Modo Multi-Tenant:</strong> {health.multiTenantMode}
                </div>
                <div>
                  <strong>Timestamp Servidor:</strong> {health.timestamp}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#F5F2E9] p-4 text-xs text-[#242424]/75">
                Verificando endpoint <code className="font-mono">/api/health</code> do servidor Express...
              </div>
            )}
          </div>

          <div className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Database className="w-5 h-5 text-[#39775B]" />
              <h2 className="font-editorial text-xl font-semibold text-[#143D30]">
                Provisionamento Firebase & Cloud Firestore
              </h2>
            </div>
            <div className="rounded-2xl bg-[#F5F2E9] p-4 font-mono text-xs space-y-1.5 tabular-nums">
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
                {firebaseStatus?.message || 'Cloud Firestore provisionado e regras implantadas.'}
              </div>
            </div>
          </div>
        </section>

        {/* CATÁLOGO DAS 34 ENTIDADES FIRESTORE (Seção 21) */}
        <section className="rounded-3xl bg-white border border-[#143D30]/10 overflow-hidden">
          <div className="p-6 border-b border-[#143D30]/10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Layers className="w-5 h-5 text-[#39775B]" />
              <div>
                <h2 className="font-editorial text-xl font-semibold text-[#143D30]">
                  Modelagem Cloud Firestore — {FIRESTORE_ENTITIES_CATALOG.length} Entidades Multi-Tenant
                </h2>
                <p className="text-xs text-[#242424]/70">
                  Todas as coleções comunitárias possuem vínculo obrigatório com o <code className="font-mono">tenantId</code> verificado por Membership.
                </p>
              </div>
            </div>
            <span className="font-mono text-xs font-semibold text-[#143D30] tabular-nums">
              {FIRESTORE_ENTITIES_CATALOG.length} entidades mapeadas
            </span>
          </div>

          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-[#F5F2E9] border-b border-[#143D30]/10 text-[#242424]/70">
                <tr>
                  <th className="py-3 px-4 font-semibold">Entidade</th>
                  <th className="py-3 px-4 font-semibold">Caminho Firestore (Isolamento)</th>
                  <th className="py-3 px-4 font-semibold">Escopo</th>
                  <th className="py-3 px-4 font-semibold">Classificação LGPD</th>
                  <th className="py-3 px-4 font-semibold text-right">Ciclo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#143D30]/10">
                {FIRESTORE_ENTITIES_CATALOG.map((ent) => (
                  <tr key={ent.collection} className="hover:bg-[#F5F2E9]/50">
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#143D30]">
                      {ent.collection}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[#242424]/80">{ent.path}</td>
                    <td className="py-2.5 px-4">{ent.scope}</td>
                    <td className="py-2.5 px-4 text-[#39775B] font-medium">{ent.piiLevel}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{ent.cycle}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* GOVERNANÇA DO ROADMAP DE DESENVOLVIMENTO (C00 a C25 — Roadmap Oficial) */}
        <section className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-[#39775B]" />
            <h2 className="font-editorial text-xl font-semibold text-[#143D30]">
              Governança de Ciclos MODTRAX (C00 — C25)
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {ROADMAP_CYCLES.map((c) => {
              const isCompleted = c.status.startsWith('CONCLUÍDO');
              const isCancelled = c.status === 'CANCELADO';
              return (
                <div
                  key={c.code}
                  className={`rounded-2xl p-4 border ${
                    isCompleted
                      ? 'bg-[#143D30] text-[#F5F2E9] border-[#143D30]'
                      : isCancelled
                        ? 'bg-neutral-100 text-neutral-500 border-neutral-200 line-through opacity-75'
                        : 'bg-[#F5F2E9] text-[#242424] border-[#143D30]/15'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11px] mb-1">
                    <span className="font-bold">{c.code}</span>
                    <span
                      className={
                        isCompleted
                          ? 'text-[#C8AD77]'
                          : isCancelled
                            ? 'text-neutral-500'
                            : 'text-[#39775B]'
                      }
                    >
                      {c.status}
                    </span>
                  </div>
                  <div className="font-medium leading-snug">{c.title}</div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <ModtraxFooter />
    </div>
  );
};
