/**
 * CHÁCARA CONECTA — PAINEL MASTER: ACADEMIA CONECTA (CICLO C22)
 * Desenvolvido por MODTRAX | Versão 1.1.0
 *
 * Exclusivo para Gestor Master (COMMUNITY_ADMIN) e Super Admin MODTRAX:
 * - C22.1: Cadastro completo de equipamentos (fotos, grupos musculares, vídeo seguro,
 *   instruções, regulagens, segurança, fonte, quantidade informativa, ordem, publicar/desativar)
 * - C22.2: Gestão de Categorias e Grupos Musculares configuráveis por tenant
 * - C22.4: Validação de vídeo demonstrativo (YouTube, Vimeo, HTTPS) com bloqueio de HTML/scripts
 * - C22.5: QR Code individual e geração de etiquetas em lote (PNG, SVG e impressão)
 * - Configurações institucionais (iniciativa particular independente, sem vínculo administrativo)
 */

import { GymEquipmentImportModal } from './GymEquipmentImportModal';
import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  Dumbbell,
  Edit3,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sliders,
  Trash2,
  Users,
  Video,
  X,
  FileText,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import {
  canManageGymMaster,
  DEFAULT_GYM_DATA_SHARING_TERM_TEXT,
  DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT,
  DEFAULT_GYM_PROFESSIONAL_RESPONSIBILITY_TERM_TEXT,
  GYM_DEMO_VIDEO_DISCLAIMER,
  GYM_EQUIPMENT_STATUS_LABELS,
  GYM_LEGAL_REVIEW_PENDING_NOTICE,
  GYM_VIDEO_SOURCE_LABELS,
  GymEquipment,
  GymEquipmentCategory,
  GymEquipmentStatus,
  GymEquipmentUpsertInput,
  GymMuscleGroup,
  GymVideoSourceType,
  validateAndResolveGymVideoUrl,
} from '../../domain/models';
import { compressGymPhotoFile } from '../../services/gymService';
import { ImageUploadSpecBadge, ResilientImage } from '../ui/DesignSystem';
import { GymEquipmentQrModal } from './GymEquipmentQrModal';
import { AdminGymProfessionalsTab } from './AdminGymProfessionalsTab';
import { AdminGymAnalyticsAuditTab } from './AdminGymAnalyticsAuditTab';

type GymAdminSubTab = 'equipment' | 'professionals' | 'analytics' | 'taxonomy' | 'settings';

function slugifyId(prefix: string, name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${base || 'item'}-${rand}`;
}

export const AdminGymManager: React.FC = () => {
  const {
    activeTenant,
    activeRole,
    firebaseUser,
    gymSettings,
    gymCategories,
    gymMuscleGroups,
    adminGymEquipment,
    gymLoading,
    refreshGymModule,
    saveGymSettings,
    initializeGymTaxonomy,
    saveGymCategory,
    saveGymMuscleGroup,
    saveGymEquipment,
    toggleGymEquipmentStatus,
    reorderGymEquipment,
  } = useTenant();

  const isMaster = canManageGymMaster(activeRole);
  const [subTab, setSubTab] = useState<GymAdminSubTab>('equipment');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | GymEquipmentStatus>('all');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Modal de QR Code (individual ou lote)
  const [qrModalItems, setQrModalItems] = useState<GymEquipment[] | null>(null);
  // Importação em lote da ficha técnica
  const [importOpen, setImportOpen] = useState(false);

  // Modal de cadastro/edição de equipamento
  const [editingEquipment, setEditingEquipment] = useState<GymEquipmentUpsertInput | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);

  // Formulários rápidos de Taxonomia (C22.2)
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryDesc, setNewCategoryDesc] = useState('');
  const [editingCategory, setEditingCategory] = useState<GymEquipmentCategory | null>(null);
  const [newMuscleName, setNewMuscleName] = useState('');
  const [editingMuscle, setEditingMuscle] = useState<GymMuscleGroup | null>(null);

  // Formulário de Configurações Institucionais e Termos Versionados (C22 & C24.5)
  const [settingsDraft, setSettingsDraft] = useState(() => ({
    enabled: gymSettings.enabled,
    institutionalNotice: gymSettings.institutionalNotice,
    safetyGuidelines: gymSettings.safetyGuidelines,
    allowResidentFavorites: gymSettings.allowResidentFavorites,
    currentTermVersion: gymSettings.currentTermVersion || 'v1.0-c24',
    practiceTermText:
      gymSettings.practiceTermText || DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT,
    professionalTermText:
      gymSettings.professionalTermText || DEFAULT_GYM_PROFESSIONAL_RESPONSIBILITY_TERM_TEXT,
    dataSharingTermText:
      gymSettings.dataSharingTermText || DEFAULT_GYM_DATA_SHARING_TERM_TEXT,
    legalReviewPending: gymSettings.legalReviewPending !== false,
    notificationsEnabled: gymSettings.notificationsEnabled !== false,
    lockScreenNeutralPreview: gymSettings.lockScreenNeutralPreview !== false,
    requireAdultConfirmation: gymSettings.requireAdultConfirmation !== false,
  }));

  const activeCategories = useMemo(
    () => gymCategories.filter((c) => c.active),
    [gymCategories],
  );
  const activeMuscleGroups = useMemo(
    () => gymMuscleGroups.filter((m) => m.active),
    [gymMuscleGroups],
  );

  const hasPreviewTaxonomyOnly = useMemo(
    () => gymCategories.some((c) => c.isDefaultPreview) || gymMuscleGroups.some((m) => m.isDefaultPreview),
    [gymCategories, gymMuscleGroups],
  );

  const stats = useMemo(() => {
    const total = adminGymEquipment.length;
    const published = adminGymEquipment.filter((e) => e.status === 'published').length;
    const disabled = adminGymEquipment.filter((e) => e.status === 'disabled').length;
    const withoutVideo = adminGymEquipment.filter(
      (e) => e.videoSourceType === 'none' || !e.videoUrl,
    ).length;
    return { total, published, disabled, withoutVideo };
  }, [adminGymEquipment]);

  const filteredEquipment = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return adminGymEquipment.filter((item) => {
      if (filterCategoryId !== 'all' && item.categoryId !== filterCategoryId) return false;
      if (filterStatus !== 'all' && item.status !== filterStatus) return false;
      if (!q) return true;
      const hay = `${item.name} ${item.categoryName} ${item.manufacturer || ''} ${item.model || ''} ${item.muscleGroupNames.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [adminGymEquipment, filterCategoryId, filterStatus, searchTerm]);

  if (!isMaster) {
    return (
      <div className="bg-white rounded-2xl border border-amber-200 p-8 text-center">
        <ShieldCheck className="w-10 h-10 text-amber-600 mx-auto mb-3" />
        <h3 className="text-lg font-bold text-[#0B3B5A]">Acesso restrito ao Gestor Master</h3>
        <p className="text-sm text-[#0B3B5A]/75 mt-1 max-w-lg mx-auto">
          Somente o Gestor Master da comunidade (ou Super Admin MODTRAX) pode cadastrar
          equipamentos, gerenciar categorias, configurar vídeos demonstrativos e gerar etiquetas QR
          Code da Academia Conecta.
        </p>
      </div>
    );
  }

  const openNewEquipmentModal = () => {
    const firstCat = activeCategories[0] || gymCategories[0];
    const firstMg = activeMuscleGroups[0] || gymMuscleGroups[0];
    setEditingEquipment({
      equipmentId: slugifyId('eq', 'equipamento'),
      tenantId: activeTenant.tenantId,
      name: '',
      categoryId: firstCat?.categoryId || 'cat-musculacao',
      categoryName: firstCat?.name || 'Musculação',
      manufacturer: '',
      model: '',
      description: '',
      quantity: 1,
      primaryPhotoUrl: '',
      additionalPhotoUrls: [],
      muscleGroupIds: firstMg ? [firstMg.muscleGroupId] : ['mg-corpo-inteiro'],
      muscleGroupNames: firstMg ? [firstMg.name] : ['Corpo inteiro'],
      videoSourceType: 'none',
      videoUrl: '',
      usageInstructions: '',
      adjustmentInstructions: '',
      safetyGuidelines: '',
      contentSource: '',
      displayOrder: adminGymEquipment.length + 1,
      status: 'published',
    });
  };

  const openEditEquipmentModal = (item: GymEquipment) => {
    setEditingEquipment({
      equipmentId: item.equipmentId,
      tenantId: item.tenantId,
      name: item.name,
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      manufacturer: item.manufacturer || '',
      model: item.model || '',
      description: item.description,
      quantity: item.quantity,
      primaryPhotoUrl: item.primaryPhotoUrl || '',
      additionalPhotoUrls: [...(item.additionalPhotoUrls || [])],
      muscleGroupIds: [...item.muscleGroupIds],
      muscleGroupNames: [...item.muscleGroupNames],
      videoSourceType: item.videoSourceType,
      videoUrl: item.videoUrl || '',
      usageInstructions: item.usageInstructions || '',
      adjustmentInstructions: item.adjustmentInstructions || '',
      safetyGuidelines: item.safetyGuidelines || '',
      contentSource: item.contentSource || '',
      displayOrder: item.displayOrder,
      status: item.status,
    });
  };

  const handlePrimaryPhotoUpload = async (file: File | undefined) => {
    if (!file || !editingEquipment) return;
    setPhotoUploading(true);
    try {
      const compressed = await compressGymPhotoFile(file);
      setEditingEquipment((prev) => (prev ? { ...prev, primaryPhotoUrl: compressed } : prev));
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'Erro ao processar foto principal.',
      });
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleAdditionalPhotoUpload = async (file: File | undefined) => {
    if (!file || !editingEquipment) return;
    if (editingEquipment.additionalPhotoUrls.length >= 4) {
      setFeedback({ type: 'error', text: 'Limite máximo de 4 fotos complementares atingido.' });
      return;
    }
    setPhotoUploading(true);
    try {
      const compressed = await compressGymPhotoFile(file);
      setEditingEquipment((prev) =>
        prev
          ? { ...prev, additionalPhotoUrls: [...prev.additionalPhotoUrls, compressed].slice(0, 4) }
          : prev,
      );
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'Erro ao processar foto complementar.',
      });
    } finally {
      setPhotoUploading(false);
    }
  };

  const toggleMuscleGroupSelection = (mg: GymMuscleGroup) => {
    if (!editingEquipment) return;
    const exists = editingEquipment.muscleGroupIds.includes(mg.muscleGroupId);
    if (exists) {
      if (editingEquipment.muscleGroupIds.length <= 1) return; // manter ao menos 1
      const nextIds = editingEquipment.muscleGroupIds.filter((id) => id !== mg.muscleGroupId);
      const nextNames = nextIds.map(
        (id) => gymMuscleGroups.find((m) => m.muscleGroupId === id)?.name || id,
      );
      setEditingEquipment({
        ...editingEquipment,
        muscleGroupIds: nextIds,
        muscleGroupNames: nextNames,
      });
    } else {
      if (editingEquipment.muscleGroupIds.length >= 12) return;
      const nextIds = [...editingEquipment.muscleGroupIds, mg.muscleGroupId];
      const nextNames = [...editingEquipment.muscleGroupNames, mg.name];
      setEditingEquipment({
        ...editingEquipment,
        muscleGroupIds: nextIds,
        muscleGroupNames: nextNames,
      });
    }
  };

  const handleSaveEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEquipment) return;
    setBusy(true);
    setFeedback(null);
    const res = await saveGymEquipment(editingEquipment);
    setBusy(false);
    setFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
    if (res.ok) {
      setEditingEquipment(null);
    }
  };

  const handleToggleStatus = async (item: GymEquipment) => {
    const nextStatus: GymEquipmentStatus = item.status === 'published' ? 'disabled' : 'published';
    setBusy(true);
    const res = await toggleGymEquipmentStatus(item.equipmentId, nextStatus);
    setBusy(false);
    setFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
  };

  const handleStepOrder = async (item: GymEquipment, delta: number) => {
    const nextOrder = Math.max(0, Math.min(999, item.displayOrder + delta));
    setBusy(true);
    const res = await reorderGymEquipment(item.equipmentId, nextOrder);
    setBusy(false);
    if (!res.ok) setFeedback({ type: 'error', text: res.message });
  };

  const handleInitTaxonomy = async () => {
    setBusy(true);
    const res = await initializeGymTaxonomy();
    setBusy(false);
    setFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    setBusy(true);
    const res = await saveGymCategory({
      categoryId: editingCategory?.categoryId || slugifyId('cat', newCategoryName),
      tenantId: activeTenant.tenantId,
      name: newCategoryName.trim(),
      description: newCategoryDesc.trim(),
      displayOrder: editingCategory?.displayOrder ?? gymCategories.length + 1,
      active: editingCategory ? editingCategory.active : true,
    });
    setBusy(false);
    setFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
    if (res.ok) {
      setNewCategoryName('');
      setNewCategoryDesc('');
      setEditingCategory(null);
    }
  };

  const handleCreateMuscleGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMuscleName.trim()) return;
    setBusy(true);
    const res = await saveGymMuscleGroup({
      muscleGroupId: editingMuscle?.muscleGroupId || slugifyId('mg', newMuscleName),
      tenantId: activeTenant.tenantId,
      name: newMuscleName.trim(),
      displayOrder: editingMuscle?.displayOrder ?? gymMuscleGroups.length + 1,
      active: editingMuscle ? editingMuscle.active : true,
    });
    setBusy(false);
    setFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
    if (res.ok) {
      setNewMuscleName('');
      setEditingMuscle(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await saveGymSettings(settingsDraft);
    setBusy(false);
    setFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
  };

  const videoPreviewCheck = editingEquipment
    ? validateAndResolveGymVideoUrl(editingEquipment.videoUrl, editingEquipment.videoSourceType)
    : null;

  return (
    <div className="space-y-6">
      {/* Cabeçalho e premissa institucional */}
      <div className="bg-white rounded-2xl border border-[#0B3B5A]/10 p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#0B3B5A] text-[#8BC34A] flex items-center justify-center shrink-0">
              <Dumbbell className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-extrabold text-[#0B3B5A]">Academia Conecta</h2>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-[#2F7D24]/15 text-[#0B3B5A]">
                  Catálogo, Profissionais, Indicadores & Auditoria
                </span>
              </div>
              <p className="text-sm text-[#0B3B5A]/75 mt-1">
                Cadastre equipamentos reais da academia do bairro, vincule grupos musculares, vídeos
                demonstrativos verificados e imprima etiquetas QR Code individuais.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshGymModule()}
              disabled={gymLoading}
              className="px-3.5 py-2 rounded-xl border border-[#0B3B5A]/15 text-xs font-semibold text-[#0B3B5A] hover:bg-[#F1F6F6] transition flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${gymLoading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            {adminGymEquipment.filter((e) => e.status === 'published').length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setQrModalItems(adminGymEquipment.filter((e) => e.status === 'published'))
                }
                className="px-3.5 py-2 rounded-xl border border-[#8BC34A] bg-[#F1F6F6] text-xs font-bold text-[#0B3B5A] hover:bg-[#8BC34A]/20 transition flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                Etiquetas QR em Lote
              </button>
            )}
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="px-3.5 py-2 rounded-xl border border-[#0B3B5A]/25 bg-white text-xs font-bold text-[#0B3B5A] hover:bg-[#F1F6F6] transition flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5" />
              Importar lista
            </button>
            <button
              type="button"
              onClick={openNewEquipmentModal}
              className="px-4 py-2 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] transition flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Novo Equipamento
            </button>
          </div>
        </div>

        {/* Premissa institucional obrigatória */}
        <div className="mt-4 rounded-xl bg-[#F1F6F6] border border-[#8BC34A]/45 px-4 py-3 text-xs text-[#0B3B5A]/90 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-[#1B7F8C] shrink-0 mt-0.5" />
          <p>
            <strong>Escopo institucional:</strong> iniciativa particular de moradores, sem vínculo
            com a Administração do bairro. Não controla acesso físico, não reserva equipamentos, não
            gerencia manutenção e não prescreve treinos automaticamente. Não publique vídeos
            fictícios ou instruções técnicas não verificadas.
          </p>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          <div className="rounded-xl bg-[#F1F6F6]/70 border border-[#0B3B5A]/10 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0B3B5A]/60">
              Equipamentos cadastrados
            </p>
            <p className="text-2xl font-extrabold text-[#0B3B5A] mt-1">{stats.total}</p>
          </div>
          <div className="rounded-xl bg-[#2F7D24]/10 border border-[#2F7D24]/20 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0B3B5A]/70">
              Publicados no App
            </p>
            <p className="text-2xl font-extrabold text-[#2F7D24] mt-1">{stats.published}</p>
          </div>
          <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-900/75">
              Sem vídeo vinculado
            </p>
            <p className="text-2xl font-extrabold text-amber-800 mt-1">{stats.withoutVideo}</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              Desativados (histórico salvo)
            </p>
            <p className="text-2xl font-extrabold text-slate-700 mt-1">{stats.disabled}</p>
          </div>
        </div>
      </div>

      {/* Feedback de operação */}
      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 border ${
            feedback.type === 'ok'
              ? 'bg-[#2F7D24]/12 border-[#2F7D24]/30 text-[#0B3B5A]'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-[#2F7D24] shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 hover:bg-black/5 rounded-lg"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sub-navegação */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#0B3B5A]/10 pb-3">
        {[
          { id: 'equipment' as const, label: 'Equipamentos & QR Codes', icon: Dumbbell },
          { id: 'professionals' as const, label: 'Personal Trainers & CREF', icon: Users },
          { id: 'analytics' as const, label: 'Indicadores & Auditoria', icon: BarChart3 },
          { id: 'taxonomy' as const, label: 'Categorias & Grupos Musculares', icon: Layers },
          { id: 'settings' as const, label: 'Configurações & Segurança', icon: Settings },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                active
                  ? 'bg-[#0B3B5A] text-white shadow-xs'
                  : 'bg-white text-[#0B3B5A]/75 border border-[#0B3B5A]/12 hover:bg-[#F1F6F6]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ABA: PERSONAL TRAINERS & VERIFICAÇÃO CREF (CICLO C23) */}
      {subTab === 'professionals' && <AdminGymProfessionalsTab />}

      {/* ABA: INDICADORES AGREGADOS PRIVACIDADE-PRESERVADA & AUDITORIA (CICLO C25.5) */}
      {subTab === 'analytics' && (
        <AdminGymAnalyticsAuditTab
          tenantId={activeTenant.tenantId}
          gymEquipment={adminGymEquipment}
        />
      )}

      {/* ABA 1: EQUIPAMENTOS */}
      {subTab === 'equipment' && (
        <div className="space-y-4">
          {/* Barra de filtros */}
          <div className="bg-white rounded-2xl border border-[#0B3B5A]/10 p-4 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#0B3B5A]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por nome, fabricante, modelo ou grupo muscular..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F7D24]/30"
              />
            </div>
            <select
              value={filterCategoryId}
              onChange={(e) => setFilterCategoryId(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm bg-white text-[#0B3B5A]"
            >
              <option value="all">Todas as categorias</option>
              {gymCategories.map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'all' | GymEquipmentStatus)}
              className="px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm bg-white text-[#0B3B5A]"
            >
              <option value="all">Todos os status</option>
              <option value="published">Publicados</option>
              <option value="disabled">Desativados</option>
            </select>
          </div>

          {filteredEquipment.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-[#0B3B5A]/20 p-10 text-center">
              <Dumbbell className="w-10 h-10 text-[#0B3B5A]/35 mx-auto mb-3" />
              <h3 className="text-base font-bold text-[#0B3B5A]">
                {adminGymEquipment.length === 0
                  ? 'Nenhum equipamento cadastrado ainda'
                  : 'Nenhum equipamento encontrado para os filtros aplicados'}
              </h3>
              <p className="text-xs text-[#0B3B5A]/70 mt-1 max-w-md mx-auto">
                Cadastre os equipamentos reais da academia do bairro com fotos, grupos musculares e
                vídeos demonstrativos verificados. Cada item gera automaticamente um QR Code
                individual persistente.
              </p>
              <button
                type="button"
                onClick={openNewEquipmentModal}
                className="mt-4 px-4 py-2.5 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] transition inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Cadastrar primeiro equipamento
              </button>
              {adminGymEquipment.length === 0 && (
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="mt-4 ml-2 px-4 py-2.5 rounded-xl border border-[#0B3B5A]/25 bg-white text-[#0B3B5A] text-xs font-bold hover:bg-[#F1F6F6] transition inline-flex items-center gap-1.5"
                >
                  <FileText className="w-4 h-4" />
                  Importar lista com ficha técnica
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredEquipment.map((item) => {
                const hasVideo = item.videoSourceType !== 'none' && Boolean(item.videoUrl);
                return (
                  <div
                    key={item.equipmentId}
                    className={`bg-white rounded-2xl border p-4 flex flex-col lg:flex-row lg:items-center gap-4 transition ${
                      item.status === 'disabled'
                        ? 'border-slate-200 bg-slate-50/70 opacity-85'
                        : 'border-[#0B3B5A]/12 shadow-xs'
                    }`}
                  >
                    {/* Miniatura */}
                    <div className="w-full lg:w-28 h-36 lg:h-24 rounded-xl overflow-hidden bg-[#F1F6F6] border border-[#0B3B5A]/10 shrink-0 flex items-center justify-center">
                      {item.primaryPhotoUrl ? (
                        <ResilientImage
                          src={item.primaryPhotoUrl}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Dumbbell className="w-8 h-8 text-[#0B3B5A]/30" />
                      )}
                    </div>

                    {/* Dados principais */}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono text-[#0B3B5A]/55">
                          #{item.displayOrder}
                        </span>
                        <h4 className="font-bold text-base text-[#0B3B5A] truncate">
                          {item.name}
                        </h4>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                            item.status === 'published'
                              ? 'bg-[#2F7D24]/15 text-[#0B3B5A]'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {GYM_EQUIPMENT_STATUS_LABELS[item.status]}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#F1F6F6] text-[#0B3B5A]/80">
                          {item.categoryName}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md flex items-center gap-1 ${
                            hasVideo
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          <Video className="w-3 h-3" />
                          {hasVideo
                            ? GYM_VIDEO_SOURCE_LABELS[item.videoSourceType]
                            : 'Sem vídeo'}
                        </span>
                      </div>

                      <p className="text-xs text-[#0B3B5A]/75 mt-1 line-clamp-2">
                        {item.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-[11px] text-[#0B3B5A]/65">
                        <span>
                          <strong>Grupos:</strong> {item.muscleGroupNames.join(', ')}
                        </span>
                        <span>
                          <strong>Qtd. informativa:</strong> {item.quantity} un.
                        </span>
                        {(item.manufacturer || item.model) && (
                          <span>
                            <strong>Fabricante/Modelo:</strong>{' '}
                            {[item.manufacturer, item.model].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Ações */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleStepOrder(item, -1)}
                        disabled={busy || item.displayOrder <= 0}
                        title="Subir na ordem de exibição"
                        className="p-2 rounded-lg border border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6] disabled:opacity-40"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleStepOrder(item, 1)}
                        disabled={busy}
                        title="Descer na ordem de exibição"
                        className="p-2 rounded-lg border border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6] disabled:opacity-40"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrModalItems([item])}
                        className="px-3 py-2 rounded-lg bg-[#F1F6F6] border border-[#8BC34A] text-[#0B3B5A] text-xs font-bold hover:bg-[#8BC34A]/20 transition flex items-center gap-1.5"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        QR Code
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditEquipmentModal(item)}
                        className="px-3 py-2 rounded-lg border border-[#0B3B5A]/15 text-[#0B3B5A] text-xs font-semibold hover:bg-[#F1F6F6] transition flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleStatus(item)}
                        disabled={busy}
                        title="Desativar preserva o histórico de treinos dos moradores"
                        className={`px-3 py-2 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                          item.status === 'published'
                            ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            : 'bg-[#2F7D24] text-white hover:bg-[#1A5F86]'
                        }`}
                      >
                        {item.status === 'published' ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            Desativar
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            Publicar
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA 2: CATEGORIAS & GRUPOS MUSCULARES (C22.2) */}
      {subTab === 'taxonomy' && (
        <div className="space-y-4">
          {hasPreviewTaxonomyOnly && (
            <div className="rounded-2xl bg-[#F1F6F6] border border-[#8BC34A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-[#0B3B5A]">
                <strong>Taxonomia padrão pronta para gravar:</strong> as 6 categorias e 11 grupos
                musculares iniciais ainda estão em pré-visualização local. Clique ao lado para
                salvar todos na sua comunidade.
              </div>
              <button
                type="button"
                onClick={() => void handleInitTaxonomy()}
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] shrink-0"
              >
                Salvar categorias iniciais
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Categorias */}
            <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base text-[#0B3B5A] flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#2F7D24]" />
                  Categorias de Equipamentos ({gymCategories.length})
                </h3>
              </div>

              <form onSubmit={handleCreateCategory} className="space-y-2.5 bg-[#F1F6F6]/60 p-3.5 rounded-xl">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Nome da categoria (ex: Musculação, Pilates...)"
                  maxLength={80}
                  required
                  className="w-full px-3 py-2 rounded-lg border border-[#0B3B5A]/15 bg-white text-sm"
                />
                <input
                  type="text"
                  value={newCategoryDesc}
                  onChange={(e) => setNewCategoryDesc(e.target.value)}
                  placeholder="Descrição breve (opcional)"
                  maxLength={300}
                  className="w-full px-3 py-2 rounded-lg border border-[#0B3B5A]/15 bg-white text-xs"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-3.5 py-2 rounded-lg bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73]"
                  >
                    {editingCategory ? 'Salvar alterações' : 'Adicionar categoria'}
                  </button>
                  {editingCategory && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategory(null);
                        setNewCategoryName('');
                        setNewCategoryDesc('');
                      }}
                      className="px-3 py-2 rounded-lg text-xs text-[#0B3B5A]/70 hover:bg-black/5"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </form>

              <div className="divide-y divide-[#0B3B5A]/8">
                {gymCategories.map((cat) => (
                  <div key={cat.categoryId} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#0B3B5A]">
                        {cat.name}{' '}
                        {!cat.active && (
                          <span className="text-[10px] font-semibold text-slate-500 ml-1">
                            (Inativa)
                          </span>
                        )}
                      </p>
                      {cat.description && (
                        <p className="text-xs text-[#0B3B5A]/65">{cat.description}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCategory(cat);
                          setNewCategoryName(cat.name);
                          setNewCategoryDesc(cat.description || '');
                        }}
                        className="p-1.5 rounded-lg border border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6]"
                        title="Editar categoria"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void saveGymCategory({
                            categoryId: cat.categoryId,
                            tenantId: activeTenant.tenantId,
                            name: cat.name,
                            description: cat.description || '',
                            displayOrder: cat.displayOrder,
                            active: !cat.active,
                          })
                        }
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6]"
                      >
                        {cat.active ? 'Desativar' : 'Ativar'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Grupos Musculares */}
            <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-5 space-y-4">
              <h3 className="font-bold text-base text-[#0B3B5A] flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#2F7D24]" />
                Grupos Musculares ({gymMuscleGroups.length})
              </h3>

              <form onSubmit={handleCreateMuscleGroup} className="space-y-2.5 bg-[#F1F6F6]/60 p-3.5 rounded-xl">
                <input
                  type="text"
                  value={newMuscleName}
                  onChange={(e) => setNewMuscleName(e.target.value)}
                  placeholder="Nome do grupo muscular (ex: Lombar, Antebraço...)"
                  maxLength={80}
                  required
                  className="w-full px-3 py-2 rounded-lg border border-[#0B3B5A]/15 bg-white text-sm"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-3.5 py-2 rounded-lg bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73]"
                  >
                    {editingMuscle ? 'Salvar alterações' : 'Adicionar grupo muscular'}
                  </button>
                  {editingMuscle && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMuscle(null);
                        setNewMuscleName('');
                      }}
                      className="px-3 py-2 rounded-lg text-xs text-[#0B3B5A]/70 hover:bg-black/5"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </form>

              <div className="divide-y divide-[#0B3B5A]/8">
                {gymMuscleGroups.map((mg) => (
                  <div
                    key={mg.muscleGroupId}
                    className="py-2 flex items-center justify-between gap-2"
                  >
                    <p className="text-sm font-semibold text-[#0B3B5A]">
                      {mg.name}{' '}
                      {!mg.active && (
                        <span className="text-[10px] font-semibold text-slate-500 ml-1">
                          (Inativo)
                        </span>
                      )}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMuscle(mg);
                          setNewMuscleName(mg.name);
                        }}
                        className="p-1.5 rounded-lg border border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6]"
                        title="Editar grupo muscular"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void saveGymMuscleGroup({
                            muscleGroupId: mg.muscleGroupId,
                            tenantId: activeTenant.tenantId,
                            name: mg.name,
                            displayOrder: mg.displayOrder,
                            active: !mg.active,
                          })
                        }
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6]"
                      >
                        {mg.active ? 'Desativar' : 'Ativar'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 3: CONFIGURAÇÕES & SEGURANÇA */}
      {subTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-6 space-y-5 max-w-3xl"
        >
          <div>
            <h3 className="font-bold text-base text-[#0B3B5A]">
              Configurações Institucionais — Academia Conecta
            </h3>
            <p className="text-xs text-[#0B3B5A]/70 mt-1">
              Defina o aviso de independência institucional e as orientações gerais de segurança
              exibidas aos moradores na aba Academia.
            </p>
          </div>

          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-[#0B3B5A] cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.enabled}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="w-4 h-4 accent-[#0B3B5A]"
              />
              Módulo Academia Conecta ativo no App dos Moradores
            </label>

            <label className="flex items-center gap-2.5 text-sm font-semibold text-[#0B3B5A] cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.allowResidentFavorites}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    allowResidentFavorites: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#0B3B5A]"
              />
              Permitir que moradores favoritem equipamentos (privado)
            </label>

            <label className="flex items-center gap-2.5 text-sm font-semibold text-[#0B3B5A] cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.notificationsEnabled}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    notificationsEnabled: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#0B3B5A]"
              />
              Habilitar notificações privadas da Academia Conecta
            </label>

            <label className="flex items-center gap-2.5 text-sm font-semibold text-[#0B3B5A] cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.lockScreenNeutralPreview}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    lockScreenNeutralPreview: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#0B3B5A]"
              />
              Exigir prévia neutra obrigatória na tela bloqueada (zero dados privados)
            </label>

            <label className="flex items-center gap-2.5 text-sm font-semibold text-[#0B3B5A] cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.requireAdultConfirmation}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    requireAdultConfirmation: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#0B3B5A]"
              />
              Exigir confirmação de maioridade (18+) para treinos próprios (LGPD)
            </label>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#0B3B5A]/75 mb-1.5">
              Aviso de Independência Institucional
            </label>
            <textarea
              rows={4}
              value={settingsDraft.institutionalNotice}
              onChange={(e) =>
                setSettingsDraft((prev) => ({ ...prev, institutionalNotice: e.target.value }))
              }
              required
              minLength={20}
              maxLength={2000}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#0B3B5A]/75 mb-1.5">
              Orientações Gerais de Uso e Segurança
            </label>
            <textarea
              rows={6}
              value={settingsDraft.safetyGuidelines}
              onChange={(e) =>
                setSettingsDraft((prev) => ({ ...prev, safetyGuidelines: e.target.value }))
              }
              required
              minLength={20}
              maxLength={3000}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm"
            />
          </div>

          {/* C24.5: Termos de Ciência e Responsabilidade Versionados */}
          <div className="border-t border-[#0B3B5A]/12 pt-5 space-y-4">
            <div>
              <h4 className="font-bold text-sm text-[#0B3B5A]">
                Termos de Ciência e Responsabilidade
              </h4>
              <p className="text-xs text-[#0B3B5A]/70 mt-0.5">
                Configure a versão vigente e as minutas dos termos obrigatórios para prática de
                exercícios, prescrição profissional e compartilhamento de dados. Ao publicar uma nova
                versão, o sistema exige novo aceite rastreável com hash criptográfico.
              </p>
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950 font-semibold">
              {GYM_LEGAL_REVIEW_PENDING_NOTICE}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0B3B5A]/75 mb-1">
                  Versão Vigente dos Termos *
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={settingsDraft.currentTermVersion}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      currentTermVersion: e.target.value,
                    }))
                  }
                  placeholder="Ex.: v1.0"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#0B3B5A]/15 text-sm font-mono"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-[#0B3B5A] cursor-pointer pt-4">
                <input
                  type="checkbox"
                  checked={settingsDraft.legalReviewPending}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      legalReviewPending: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 accent-[#0B3B5A]"
                />
                <span>Manter aviso de minuta sujeita a revisão jurídica antes da publicação definitiva</span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#0B3B5A]/75 mb-1.5">
                Termo de Ciência — Prática de Exercícios Físicos (Morador)
              </label>
              <textarea
                rows={6}
                required
                minLength={30}
                maxLength={5000}
                value={settingsDraft.practiceTermText}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({ ...prev, practiceTermText: e.target.value }))
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#0B3B5A]/75 mb-1.5">
                Termo de Responsabilidade Profissional (Personal Trainer)
              </label>
              <textarea
                rows={4}
                required
                minLength={20}
                maxLength={4000}
                value={settingsDraft.professionalTermText}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    professionalTermText: e.target.value,
                  }))
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#0B3B5A]/75 mb-1.5">
                Termo de Autorização de Compartilhamento de Dados de Treino
              </label>
              <textarea
                rows={4}
                required
                minLength={20}
                maxLength={4000}
                value={settingsDraft.dataSharingTermText}
                onChange={(e) =>
                  setSettingsDraft((prev) => ({
                    ...prev,
                    dataSharingTermText: e.target.value,
                  }))
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-xs sm:text-sm"
              />
            </div>

            <div className="rounded-xl bg-[#F1F6F6] border border-[#0B3B5A]/12 p-3.5 text-xs text-[#0B3B5A]/80">
              <strong>Proteção de Dados Privados:</strong> Conforme as
              regras de segurança do sistema, o Master gerencia o catálogo de
              equipamentos, a verificação de CREF, os indicadores agregados e as minutas versionadas
              dos termos, sem acesso indiscriminado a conversas privadas, fichas de treino ou
              registros de execução pessoais dos alunos.
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] transition"
          >
            Salvar configurações e termos
          </button>
        </form>
      )}

      {/* MODAL DE CADASTRO / EDIÇÃO DE EQUIPAMENTO (C22.1 & C22.4) */}
      {editingEquipment && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-[#0B3B5A]/15">
            <div className="px-6 py-4 bg-[#0B3B5A] text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">
                  {adminGymEquipment.some((e) => e.equipmentId === editingEquipment.equipmentId)
                    ? `Editar Equipamento — ${editingEquipment.name}`
                    : 'Cadastrar Novo Equipamento'}
                </h3>
                <p className="text-xs text-white/75">
                  ID persistente para QR Code: <span className="font-mono">{editingEquipment.equipmentId}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingEquipment(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEquipment} className="p-6 overflow-y-auto space-y-5">
              {/* Identificação básica */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-[#0B3B5A] mb-1">
                    Nome do equipamento *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={editingEquipment.name}
                    onChange={(e) =>
                      setEditingEquipment({ ...editingEquipment, name: e.target.value })
                    }
                    placeholder="Ex: Leg Press 45°, Polia Cruzada (Crossover), Esteira Profissional..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3B5A] mb-1">
                    Categoria *
                  </label>
                  <select
                    value={editingEquipment.categoryId}
                    onChange={(e) => {
                      const cat = gymCategories.find((c) => c.categoryId === e.target.value);
                      setEditingEquipment({
                        ...editingEquipment,
                        categoryId: e.target.value,
                        categoryName: cat?.name || editingEquipment.categoryName,
                      });
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm bg-white"
                  >
                    {gymCategories.map((c) => (
                      <option key={c.categoryId} value={c.categoryId}>
                        {c.name} {!c.active ? '(Inativa)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#0B3B5A] mb-1">
                      Qtd. informativa *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      required
                      value={editingEquipment.quantity}
                      onChange={(e) =>
                        setEditingEquipment({
                          ...editingEquipment,
                          quantity: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0B3B5A] mb-1">
                      Ordem de exibição
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={editingEquipment.displayOrder}
                      onChange={(e) =>
                        setEditingEquipment({
                          ...editingEquipment,
                          displayOrder: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3B5A] mb-1">
                    Fabricante (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={editingEquipment.manufacturer || ''}
                    onChange={(e) =>
                      setEditingEquipment({ ...editingEquipment, manufacturer: e.target.value })
                    }
                    placeholder="Ex: Movement, Life Fitness, Technogym..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B3B5A] mb-1">
                    Modelo (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={editingEquipment.model || ''}
                    onChange={(e) =>
                      setEditingEquipment({ ...editingEquipment, model: e.target.value })
                    }
                    placeholder="Ex: LX 160 G4, Série Pro..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-[#0B3B5A] mb-1">
                    Descrição do equipamento *
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={5}
                    maxLength={1000}
                    value={editingEquipment.description}
                    onChange={(e) =>
                      setEditingEquipment({ ...editingEquipment, description: e.target.value })
                    }
                    placeholder="Descreva a finalidade geral do equipamento na academia..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm"
                  />
                </div>
              </div>

              {/* Grupos Musculares */}
              <div>
                <label className="block text-xs font-bold text-[#0B3B5A] mb-2">
                  Grupos musculares trabalhados * (selecione 1 ou mais)
                </label>
                <div className="flex flex-wrap gap-2">
                  {gymMuscleGroups
                    .filter((m) => m.active || editingEquipment.muscleGroupIds.includes(m.muscleGroupId))
                    .map((mg) => {
                      const selected = editingEquipment.muscleGroupIds.includes(mg.muscleGroupId);
                      return (
                        <button
                          key={mg.muscleGroupId}
                          type="button"
                          onClick={() => toggleMuscleGroupSelection(mg)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition border ${
                            selected
                              ? 'bg-[#0B3B5A] text-white border-[#0B3B5A]'
                              : 'bg-[#F1F6F6]/70 text-[#0B3B5A] border-[#0B3B5A]/15 hover:bg-[#F1F6F6]'
                          }`}
                        >
                          {mg.name}
                        </button>
                      );
                    })}
                </div>
              </div>

              {/* Fotos */}
              <div className="rounded-xl border border-[#0B3B5A]/12 p-4 space-y-3 bg-[#F1F6F6]/35">
                <p className="text-xs font-bold text-[#0B3B5A]">
                  Fotos do Equipamento (compressão automática segura)
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  {editingEquipment.primaryPhotoUrl ? (
                    <div className="relative w-28 h-24 rounded-xl overflow-hidden border border-[#0B3B5A]/20">
                      <img
                        src={editingEquipment.primaryPhotoUrl}
                        alt="Foto principal"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditingEquipment({ ...editingEquipment, primaryPhotoUrl: '' })
                        }
                        className="absolute top-1 right-1 p-1 rounded-md bg-black/60 text-white"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ) : null}

                  <label className="px-3.5 py-2 rounded-xl border border-dashed border-[#0B3B5A]/35 bg-white text-xs font-semibold text-[#0B3B5A] cursor-pointer hover:bg-[#F1F6F6] flex items-center gap-1.5">
                    <ImagePlus className="w-4 h-4 text-[#2F7D24]" />
                    {photoUploading
                      ? 'Processando...'
                      : editingEquipment.primaryPhotoUrl
                        ? 'Trocar foto principal'
                        : 'Enviar foto principal'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handlePrimaryPhotoUpload(e.target.files?.[0])}
                    />
                  </label>

                  <label className="px-3.5 py-2 rounded-xl border border-dashed border-[#0B3B5A]/25 bg-white text-xs font-semibold text-[#0B3B5A]/80 cursor-pointer hover:bg-[#F1F6F6] flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-[#2F7D24]" />
                    Foto complementar ({editingEquipment.additionalPhotoUrls.length}/4)
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleAdditionalPhotoUpload(e.target.files?.[0])}
                    />
                  </label>
                </div>
                <ImageUploadSpecBadge specKey="gymEquipment" />

                {editingEquipment.additionalPhotoUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {editingEquipment.additionalPhotoUrls.map((url, idx) => (
                      <div
                        key={idx}
                        className="relative w-20 h-16 rounded-lg overflow-hidden border border-[#0B3B5A]/15"
                      >
                        <img src={url} alt={`Foto extra ${idx + 1}`} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() =>
                            setEditingEquipment({
                              ...editingEquipment,
                              additionalPhotoUrls: editingEquipment.additionalPhotoUrls.filter(
                                (_, i) => i !== idx,
                              ),
                            })
                          }
                          className="absolute top-1 right-1 p-0.5 rounded bg-black/65 text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Vídeo demonstrativo (C22.4 — Validação estrita) */}
              <div className="rounded-xl border border-[#0B3B5A]/12 p-4 space-y-3 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#0B3B5A] flex items-center gap-1.5">
                    <Video className="w-4 h-4 text-[#2F7D24]" />
                    Vídeo Demonstrativo (YouTube, Vimeo ou HTTPS autorizado)
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <select
                    value={editingEquipment.videoSourceType}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        videoSourceType: e.target.value as GymVideoSourceType,
                        videoUrl: e.target.value === 'none' ? '' : editingEquipment.videoUrl,
                      })
                    }
                    className="px-3 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-xs font-semibold bg-white"
                  >
                    <option value="none">Sem vídeo vinculado</option>
                    <option value="youtube">YouTube (link oficial)</option>
                    <option value="vimeo">Vimeo (link oficial)</option>
                    <option value="https_url">URL HTTPS direta (.mp4/.webm)</option>
                  </select>

                  <input
                    type="url"
                    disabled={editingEquipment.videoSourceType === 'none'}
                    value={editingEquipment.videoUrl || ''}
                    onChange={(e) =>
                      setEditingEquipment({ ...editingEquipment, videoUrl: e.target.value })
                    }
                    placeholder={
                      editingEquipment.videoSourceType === 'youtube'
                        ? 'https://www.youtube.com/watch?v=...'
                        : editingEquipment.videoSourceType === 'vimeo'
                          ? 'https://vimeo.com/123456789'
                          : editingEquipment.videoSourceType === 'https_url'
                            ? 'https://.../video.mp4'
                            : 'Selecione o tipo de vídeo ao lado'
                    }
                    className="md:col-span-2 px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-sm disabled:bg-slate-50"
                  />
                </div>

                {videoPreviewCheck && !videoPreviewCheck.valid && (
                  <p className="text-xs font-semibold text-red-700">{videoPreviewCheck.error}</p>
                )}

                <p className="text-[11px] text-[#0B3B5A]/70 bg-[#F1F6F6] rounded-lg px-3 py-2">
                  <strong>Aviso obrigatório:</strong> {GYM_DEMO_VIDEO_DISCLAIMER} Não cadastre links
                  fictícios ou código HTML/iframe arbitrário.
                </p>
              </div>

              {/* Instruções, regulagens, segurança e fonte */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#0B3B5A] mb-1">
                    Instruções de utilização (verificadas)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={editingEquipment.usageInstructions || ''}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        usageInstructions: e.target.value,
                      })
                    }
                    placeholder="Passo a passo básico demonstrativo de utilização..."
                    className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/15 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3B5A] mb-1">
                    Instruções de regulagem
                  </label>
                  <textarea
                    rows={3}
                    maxLength={1500}
                    value={editingEquipment.adjustmentInstructions || ''}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        adjustmentInstructions: e.target.value,
                      })
                    }
                    placeholder="Ajuste de banco, encosto, pino de carga, travas..."
                    className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/15 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B3B5A] mb-1">
                    Orientações de segurança específicas
                  </label>
                  <textarea
                    rows={3}
                    maxLength={1500}
                    value={editingEquipment.safetyGuidelines || ''}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        safetyGuidelines: e.target.value,
                      })
                    }
                    placeholder="Cuidados posturais, travamento, amplitude segura..."
                    className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/15 text-xs"
                  />
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#0B3B5A] mb-1">
                      Fonte do conteúdo / referência
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={editingEquipment.contentSource || ''}
                      onChange={(e) =>
                        setEditingEquipment({
                          ...editingEquipment,
                          contentSource: e.target.value,
                        })
                      }
                      placeholder="Ex: Manual oficial do fabricante / Vídeo institucional"
                      className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/15 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0B3B5A] mb-1">Status</label>
                    <select
                      value={editingEquipment.status}
                      onChange={(e) =>
                        setEditingEquipment({
                          ...editingEquipment,
                          status: e.target.value as GymEquipmentStatus,
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/15 text-xs font-semibold bg-white"
                    >
                      <option value="published">Publicado (visível no App dos Moradores)</option>
                      <option value="disabled">Desativado (oculto, preserva histórico)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#0B3B5A]/10 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingEquipment(null)}
                  className="px-4 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-xs font-semibold text-[#0B3B5A] hover:bg-[#F1F6F6]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy || photoUploading}
                  className="px-5 py-2.5 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] disabled:opacity-50"
                >
                  {busy ? 'Salvando...' : 'Salvar equipamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE QR CODE & ETIQUETAS (C22.5) */}
      {importOpen && (
        <GymEquipmentImportModal
          tenantId={activeTenant.tenantId}
          existingEquipment={adminGymEquipment}
          actorDisplayName={firebaseUser?.displayName || undefined}
          onClose={() => setImportOpen(false)}
          onImported={() => refreshGymModule()}
        />
      )}

      {qrModalItems && (
        <GymEquipmentQrModal
          tenantId={activeTenant.tenantId}
          tenantName={activeTenant.name}
          equipments={qrModalItems}
          onClose={() => setQrModalItems(null)}
        />
      )}
    </div>
  );
};
