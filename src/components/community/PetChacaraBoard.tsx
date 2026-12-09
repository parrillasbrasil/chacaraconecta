/**
 * CHÁCARA CONECTA — PET DO CHÁCARA (CICLO C08)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Diretório comunitário de pets dos moradores (`/tenants/{tenantId}/pets/{petId}`),
 * com cadastro de foto (upload comprimido ou URL), nome do pet, espécie/raça,
 * nome do tutor, telefone, endereço no bairro e alerta rápido de pet perdido.
 * Restrito exclusivamente a membros aprovados do bairro (isolamento multi-tenant + LGPD).
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Edit3,
  Home,
  MapPin,
  PawPrint,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  canApproveResidents,
  CommunityPet,
  PET_SPECIES_LABELS,
  PET_STATUS_LABELS,
  PetSpecies,
  PetStatus,
} from '../../domain/models';
import { VISUAL_ASSETS } from '../../data/demoData';
import { useTenant } from '../../context/TenantContext';
import { ImageUploadSpecBadge } from '../ui/DesignSystem';
import { compressPetImageFile } from '../../services/petService';

interface PetFormState {
  petId: string;
  petName: string;
  species: PetSpecies;
  breed: string;
  ownerName: string;
  ownerPhone: string;
  address: string;
  photoUrl: string;
  notes: string;
  status: PetStatus;
}

const PET_PHOTO_PRESETS = [
  { label: 'Cachorro (Golden)', url: VISUAL_ASSETS.petGolden },
  { label: 'Gato (Caramelo)', url: VISUAL_ASSETS.petGato },
];

interface PetChacaraBoardProps {
  isAdminView?: boolean;
}

export const PetChacaraBoard: React.FC<PetChacaraBoardProps> = ({ isAdminView = false }) => {
  const {
    activeTenant,
    activeRole,
    firebaseUser,
    residentPrivateProfile,
    pets,
    refreshPets,
    saveCommunityPet,
    removeCommunityPet,
  } = useTenant();

  const [searchTerm, setSearchTerm] = useState('');
  const [speciesFilter, setSpeciesFilter] = useState<'all' | PetSpecies>('all');
  const [onlyLost, setOnlyLost] = useState(false);

  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPetId, setEditingPetId] = useState<string | null>(null);
  const [form, setForm] = useState<PetFormState>({
    petId: '',
    petName: '',
    species: 'dog',
    breed: '',
    ownerName: '',
    ownerPhone: '',
    address: '',
    photoUrl: VISUAL_ASSETS.petGolden,
    notes: '',
    status: 'active',
  });

  const isGeneralAdmin = canApproveResidents(activeRole);

  const canModifyPet = (pet: CommunityPet): boolean => {
    if (isGeneralAdmin) return true;
    if (firebaseUser?.uid && pet.ownerUserId === firebaseUser.uid) return true;
    if (!firebaseUser && pet.ownerUserId === 'demo-resident-uid') return true;
    return false;
  };

  const dogsCount = pets.filter((p) => p.species === 'dog').length;
  const catsAndOthersCount = pets.filter((p) => p.species !== 'dog').length;
  const lostCount = pets.filter((p) => p.status === 'lost').length;

  const filteredPets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...pets]
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'lost' ? -1 : 1;
        return a.petName.localeCompare(b.petName);
      })
      .filter((p) => {
        if (speciesFilter !== 'all' && p.species !== speciesFilter) return false;
        if (onlyLost && p.status !== 'lost') return false;
        if (!q) return true;
        return (
          p.petName.toLowerCase().includes(q) ||
          (p.breed || '').toLowerCase().includes(q) ||
          p.ownerName.toLowerCase().includes(q) ||
          p.address.toLowerCase().includes(q) ||
          p.ownerPhone.toLowerCase().includes(q)
        );
      });
  }, [pets, searchTerm, speciesFilter, onlyLost]);

  const openCreateModal = () => {
    const defaultAddress = residentPrivateProfile
      ? residentPrivateProfile.houseNumber
      : '';
    setEditingPetId(null);
    setForm({
      petId: `pet-${Date.now()}`,
      petName: '',
      species: 'dog',
      breed: '',
      ownerName: residentPrivateProfile?.fullName || firebaseUser?.displayName || '',
      ownerPhone: residentPrivateProfile?.phone || '',
      address: defaultAddress,
      photoUrl: VISUAL_ASSETS.petGolden,
      notes: '',
      status: 'active',
    });
    setModalOpen(true);
    setBanner(null);
  };

  const openEditModal = (pet: CommunityPet) => {
    setEditingPetId(pet.petId);
    setForm({
      petId: pet.petId,
      petName: pet.petName,
      species: pet.species,
      breed: pet.breed || '',
      ownerName: pet.ownerName,
      ownerPhone: pet.ownerPhone,
      address: pet.address,
      photoUrl: pet.photoUrl || (pet.species === 'cat' ? VISUAL_ASSETS.petGato : VISUAL_ASSETS.petGolden),
      notes: pet.notes || '',
      status: pet.status,
    });
    setModalOpen(true);
    setBanner(null);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setBanner(null);
    try {
      const dataUrl = await compressPetImageFile(file);
      setForm((prev) => ({ ...prev, photoUrl: dataUrl }));
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Não foi possível processar a imagem.',
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const res = await saveCommunityPet({
        tenantId: activeTenant.tenantId,
        ...form,
      });
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setModalOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLostStatus = async (pet: CommunityPet) => {
    setBanner(null);
    const nextStatus: PetStatus = pet.status === 'lost' ? 'active' : 'lost';
    const res = await saveCommunityPet({
      tenantId: activeTenant.tenantId,
      petId: pet.petId,
      petName: pet.petName,
      species: pet.species,
      breed: pet.breed,
      ownerName: pet.ownerName,
      ownerPhone: pet.ownerPhone,
      address: pet.address,
      photoUrl: pet.photoUrl,
      notes: pet.notes,
      status: nextStatus,
    });
    setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const handleDelete = async (pet: CommunityPet) => {
    setBanner(null);
    const res = await removeCommunityPet(pet.petId, pet.isDemoData);
    setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
    setConfirmDeleteId(null);
  };

  const handleSync = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      await refreshPets();
      setBanner({
        type: 'success',
        message: 'Lista do Pet do Chácara sincronizada com o Cloud Firestore.',
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho Pet do Chácara */}
      <div className="rounded-3xl bg-[#143D30] text-[#F5F2E9] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs text-[#C8AD77] font-semibold">
            <PawPrint className="w-4 h-4" />
            <span>Comunidade Pet Friendly · {activeTenant.name}</span>
          </div>
          <h2 className="font-editorial text-xl sm:text-2xl font-semibold">
            Pet do Chácara
          </h2>
          <p className="text-xs text-[#F5F2E9]/80 max-w-2xl">
            Cadastre seus pets com foto, nome, telefone e endereço no bairro. Assim, todos os vizinhos se conhecem e podem ajudar rapidamente caso algum bichinho escape.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdminView && (
            <button
              type="button"
              onClick={() => void handleSync()}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/10 border border-white/20 text-xs font-semibold text-[#F5F2E9] hover:bg-white/20 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Sincronizar</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#C8AD77] text-[#143D30] text-xs font-semibold hover:bg-[#d8be89] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Cadastrar Pet</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <div className="text-xs text-[#242424]/65">Pets Cadastrados</div>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {pets.length}
          </div>
          <div className="text-[11px] text-[#39775B]">Visível apenas para moradores</div>
        </div>

        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <div className="text-xs text-[#242424]/65">Cachorros</div>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {dogsCount}
          </div>
          <div className="text-[11px] text-[#242424]/60">Companheiros de passeio</div>
        </div>

        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <div className="text-xs text-[#242424]/65">Gatos & Outros</div>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {catsAndOthersCount}
          </div>
          <div className="text-[11px] text-[#242424]/60">Felinos e pets da vizinhança</div>
        </div>

        <div
          className={`rounded-2xl border p-4 space-y-1 ${
            lostCount > 0
              ? 'bg-red-50 border-red-200'
              : 'bg-white border-[#143D30]/10'
          }`}
        >
          <div className={`text-xs ${lostCount > 0 ? 'text-red-800 font-semibold' : 'text-[#242424]/65'}`}>
            Alerta de Pet Perdido
          </div>
          <div
            className={`font-mono text-2xl font-semibold tabular-nums ${
              lostCount > 0 ? 'text-red-700' : 'text-[#39775B]'
            }`}
          >
            {lostCount}
          </div>
          <div className="text-[11px] text-[#242424]/65">
            {lostCount > 0 ? 'Atenção redobrada no bairro' : 'Todos os pets em casa'}
          </div>
        </div>
      </div>

      {/* Aviso de Privacidade */}
      <div className="rounded-2xl bg-[#143D30]/5 border border-[#143D30]/15 p-3.5 text-xs text-[#143D30] flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
        <span>
          <strong>Acesso Restrito ao Bairro:</strong> As informações de telefone e endereço do Pet do Chácara são protegidas no Cloud Firestore e exibidas exclusivamente para membros aprovados do <strong>{activeTenant.name}</strong>.
        </span>
      </div>

      {banner && (
        <div
          className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
            banner.type === 'success'
              ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {/* Filtros e Busca */}
      <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#242424]/50 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nome do pet, tutor, raça ou endereço..."
            className="w-full rounded-xl border border-[#143D30]/15 bg-[#F5F2E9]/70 pl-9 pr-3 py-2 text-xs text-[#242424]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'dog', label: 'Cachorros' },
              { id: 'cat', label: 'Gatos' },
              { id: 'other', label: 'Outros' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSpeciesFilter(item.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                speciesFilter === item.id
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'bg-[#F5F2E9] text-[#242424]/75 hover:text-[#143D30]'
              }`}
            >
              {item.label}
            </button>
          ))}

          {lostCount > 0 && (
            <button
              type="button"
              onClick={() => setOnlyLost((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                onlyLost
                  ? 'bg-red-700 text-white'
                  : 'bg-red-50 text-red-800 border border-red-200'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Procurando ({lostCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Grid de Cards dos Pets */}
      {filteredPets.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#143D30]/10 p-10 text-center space-y-3">
          <PawPrint className="w-9 h-9 text-[#39775B] mx-auto" />
          <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
            Nenhum pet encontrado
          </h3>
          <p className="text-xs text-[#242424]/70">
            Ajuste os filtros ou clique em <strong>Cadastrar Pet</strong> para incluir seu companheiro no Pet do Chácara.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredPets.map((pet) => {
            const modifiable = canModifyPet(pet);
            const photoSrc =
              pet.photoUrl ||
              (pet.species === 'cat' ? VISUAL_ASSETS.petGato : VISUAL_ASSETS.petGolden);
            const cleanPhone = pet.ownerPhone.replace(/\D/g, '');
            const whatsappPhone =
              cleanPhone.length >= 10 && !cleanPhone.startsWith('55')
                ? `55${cleanPhone}`
                : cleanPhone;

            return (
              <article
                key={pet.petId}
                className={`rounded-3xl bg-white border overflow-hidden flex flex-col justify-between ${
                  pet.status === 'lost'
                    ? 'border-red-300 ring-2 ring-red-200'
                    : 'border-[#143D30]/10'
                }`}
              >
                <div>
                  <div className="relative aspect-[4/3] bg-[#F5F2E9] overflow-hidden">
                    <img
                      src={photoSrc}
                      alt={pet.petName}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#143D30]/80 via-transparent to-transparent" />
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="px-2.5 py-1 rounded-lg bg-[#143D30]/85 text-[#F5F2E9]">
                        {PET_SPECIES_LABELS[pet.species]}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-lg inline-flex items-center gap-1 ${
                          pet.status === 'lost'
                            ? 'bg-red-700 text-white'
                            : 'bg-[#39775B] text-white'
                        }`}
                      >
                        {pet.status === 'lost' ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : (
                          <Home className="w-3 h-3" />
                        )}
                        <span>{PET_STATUS_LABELS[pet.status]}</span>
                      </span>
                    </div>
                    <div className="absolute bottom-3 left-4 right-4 text-white">
                      <h3 className="font-editorial text-xl font-semibold leading-tight">
                        {pet.petName}
                      </h3>
                      {pet.breed && (
                        <div className="text-xs text-[#F5F2E9]/90">{pet.breed}</div>
                      )}
                    </div>
                  </div>

                  <div className="p-4 space-y-2.5 text-xs">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-[#143D30] font-semibold">
                        <User className="w-3.5 h-3.5 text-[#39775B] shrink-0" />
                        <span>Tutor: {pet.ownerName}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[#242424]/85 font-mono">
                        <Phone className="w-3.5 h-3.5 text-[#39775B] shrink-0" />
                        <span>{pet.ownerPhone}</span>
                      </div>
                      <div className="flex items-start gap-2 text-[#242424]/85">
                        <MapPin className="w-3.5 h-3.5 text-[#39775B] shrink-0 mt-0.5" />
                        <span>{pet.address}</span>
                      </div>
                    </div>

                    {pet.notes && (
                      <p className="rounded-xl bg-[#F5F2E9] p-2.5 text-[11px] text-[#242424]/80 leading-relaxed">
                        {pet.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-[#143D30]/10 bg-[#F5F2E9]/50 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <a
                    href={`https://wa.me/${whatsappPhone}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold inline-flex items-center gap-1.5 hover:bg-[#1C5240]"
                  >
                    <Phone className="w-3 h-3 text-[#C8AD77]" />
                    <span>Chamar Tutor</span>
                  </a>

                  {modifiable && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleLostStatus(pet)}
                        className={`px-2.5 py-1.5 rounded-xl font-semibold border cursor-pointer ${
                          pet.status === 'lost'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        {pet.status === 'lost' ? 'Encontrado' : 'Alertar Perdido'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(pet)}
                        className="p-1.5 rounded-xl bg-white border border-[#143D30]/15 text-[#143D30] hover:bg-[#F5F2E9] cursor-pointer"
                        title="Editar pet"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === pet.petId ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDelete(pet)}
                            className="px-2 py-1.5 rounded-xl bg-red-700 text-white font-semibold cursor-pointer"
                          >
                            Excluir
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-xl bg-white border border-[#143D30]/15 cursor-pointer"
                          >
                            Não
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(pet.petId)}
                          className="p-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
                          title="Excluir pet"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Cadastrar / Editar Pet */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#143D30]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-[#143D30]/15 p-6 sm:p-7 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#143D30]/10 pb-3">
              <div>
                <div className="text-xs font-semibold text-[#39775B]">
                  Pet do Chácara · {activeTenant.name}
                </div>
                <h2 className="font-editorial text-xl font-semibold text-[#143D30]">
                  {editingPetId ? 'Editar Cadastro do Pet' : 'Cadastrar Novo Pet'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-xl bg-[#F5F2E9] text-[#143D30] hover:bg-[#ECE7DA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Foto do Pet */}
            <div className="rounded-2xl bg-[#F5F2E9]/80 p-4 flex flex-col sm:flex-row items-center gap-4">
              <img
                src={form.photoUrl || VISUAL_ASSETS.petGolden}
                alt="Prévia do pet"
                className="w-28 h-24 rounded-2xl object-cover border border-[#143D30]/15 shrink-0"
              />
              <div className="space-y-2 text-xs flex-1 w-full">
                <div className="font-semibold text-[#143D30]">Foto do Pet</div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold inline-flex items-center gap-1.5 hover:bg-[#1C5240] cursor-pointer">
                    <Camera className="w-3.5 h-3.5 text-[#C8AD77]" />
                    <span>{uploadingPhoto ? 'Processando...' : 'Enviar Foto do Celular/PC'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                  {PET_PHOTO_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setForm({ ...form, photoUrl: preset.url })}
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-[#143D30]/15 text-[11px] font-medium text-[#143D30] cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <ImageUploadSpecBadge specKey="petPhoto" />
                <p className="text-[11px] text-[#242424]/65">
                  A imagem é redimensionada automaticamente no seu navegador antes de salvar.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  Nome do Pet *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={form.petName}
                  onChange={(e) => setForm({ ...form, petName: e.target.value })}
                  placeholder="Ex.: Bento"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/70 px-3.5 py-2.5 text-[#242424]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#143D30] mb-1">Espécie *</label>
                <select
                  value={form.species}
                  onChange={(e) => setForm({ ...form, species: e.target.value as PetSpecies })}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/70 px-3.5 py-2.5 text-[#143D30]"
                >
                  <option value="dog">Cachorro</option>
                  <option value="cat">Gato</option>
                  <option value="other">Outro Pet</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  Raça / Pelagem (opcional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={form.breed}
                  onChange={(e) => setForm({ ...form, breed: e.target.value })}
                  placeholder="Ex.: Golden Retriever, SRD..."
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/70 px-3.5 py-2.5 text-[#242424]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#143D30] mb-1">Situação *</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as PetStatus })}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/70 px-3.5 py-2.5 text-[#143D30]"
                >
                  <option value="active">Em Casa</option>
                  <option value="lost">Procurando (Pet Perdido)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  Nome do Tutor *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={form.ownerName}
                  onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                  placeholder="Ex.: Fernanda Lemos"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/70 px-3.5 py-2.5 text-[#242424]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  Telefone / WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  minLength={8}
                  maxLength={40}
                  value={form.ownerPhone}
                  onChange={(e) => setForm({ ...form, ownerPhone: e.target.value })}
                  placeholder="(51) 99999-0000"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/70 px-3.5 py-2.5 font-mono text-[#242424]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#143D30] mb-1">
                  Endereço no Bairro (Rua e Número/Lote) *
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={180}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Ex.: Alameda das Nascentes, Casa 142"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/70 px-3.5 py-2.5 text-[#242424]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#143D30] mb-1">
                  Observações (coleira, temperamento, cuidados)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Ex.: Usa coleira verde com medalha, muito dócil com crianças."
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/70 px-3.5 py-2.5 text-[#242424]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#143D30]/10">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-[#F5F2E9] text-[#143D30] text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || uploadingPhoto}
                className="px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-[#C8AD77]" />
                <span>{saving ? 'Salvando...' : 'Salvar Pet'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
