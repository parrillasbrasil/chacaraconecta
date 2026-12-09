/**
 * CHÁCARA CONECTA — PÁGINA DE DESTINO DO QR CODE DO EQUIPAMENTO (CICLO C22.5)
 * Desenvolvido por MODTRAX | Versão 1.1.0
 *
 * Rota: `/academia/equipamento/:equipmentId?t={tenantId}`
 * Protegida por AccessGate (somente moradores autenticados e aprovados).
 * Carrega o equipamento escaneado diretamente do Cloud Firestore (ou do cache
 * do TenantContext) e exibe fotos, vídeo demonstrativo, regulagens e segurança.
 */

import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Dumbbell, QrCode } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { GymEquipment } from '../domain/models';
import { getGymEquipmentByIdFromFirestore } from '../services/gymService';
import { GymEquipmentDetailView } from '../components/gym/GymEquipmentDetailView';
import { ModtraxFooter } from '../components/ui/DesignSystem';

export const GymEquipmentQrPage: React.FC = () => {
  const { equipmentId = '' } = useParams<{ equipmentId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const {
    activeTenant,
    gymSettings,
    gymEquipment,
    favoriteGymEquipmentIds,
    toggleFavoriteGymEquipment,
  } = useTenant();

  const [equipment, setEquipment] = useState<GymEquipment | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const requestedTenantId = searchParams.get('t') || activeTenant.tenantId;

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setErrorMessage(null);

      // Isolamento multi-tenant: impede leitura cruzada de outro tenant
      if (requestedTenantId !== activeTenant.tenantId) {
        setEquipment(null);
        setErrorMessage('Este QR Code pertence a outra comunidade.');
        setLoading(false);
        return;
      }

      const fromContext = gymEquipment.find((e) => e.equipmentId === equipmentId);
      if (fromContext) {
        setEquipment(fromContext);
        setLoading(false);
        return;
      }

      try {
        const fetched = await getGymEquipmentByIdFromFirestore(
          activeTenant.tenantId,
          equipmentId,
        );
        if (!active) return;
        if (!fetched || fetched.status !== 'published') {
          setEquipment(null);
          setErrorMessage(
            'Este equipamento não está disponível no catálogo ativo no momento.',
          );
        } else {
          setEquipment(fetched);
        }
      } catch {
        if (active) {
          setErrorMessage('Não foi possível carregar os dados do equipamento agora.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [activeTenant.tenantId, equipmentId, gymEquipment, requestedTenantId]);

  return (
    <div className="min-h-screen bg-[#F5F2E9] text-[#242424] flex flex-col">
      <header className="sticky top-0 z-30 bg-[#143D30] text-[#F5F2E9] border-b border-[#C8AD77]/25 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#C8AD77]/20 border border-[#C8AD77]/40 flex items-center justify-center text-[#C8AD77] shrink-0">
            <QrCode className="w-4 h-4" />
          </div>
          <div className="truncate">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#C8AD77]">
              Academia Conecta · Leitura QR
            </p>
            <p className="text-xs text-white/85 truncate">{activeTenant.name}</p>
          </div>
        </div>

        <Link
          to="/?tab=gym"
          className="px-3.5 py-2 rounded-xl bg-[#C8AD77] text-[#143D30] text-xs font-bold hover:brightness-105 transition inline-flex items-center gap-1.5 shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Abrir Academia
        </Link>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6">
        {loading ? (
          <div className="bg-white rounded-3xl border border-[#143D30]/12 p-10 text-center space-y-3">
            <Dumbbell className="w-10 h-10 text-[#39775B] mx-auto animate-pulse" />
            <p className="text-sm font-bold text-[#143D30]">
              Carregando informações do equipamento...
            </p>
          </div>
        ) : !equipment ? (
          <div className="bg-white rounded-3xl border border-[#143D30]/12 p-10 text-center space-y-4">
            <Dumbbell className="w-10 h-10 text-[#143D30]/35 mx-auto" />
            <h1 className="text-lg font-extrabold text-[#143D30]">
              Equipamento indisponível
            </h1>
            <p className="text-sm text-[#143D30]/75 max-w-md mx-auto">
              {errorMessage || 'O código QR escaneado não corresponde a um equipamento publicado.'}
            </p>
            <button
              type="button"
              onClick={() => navigate('/?tab=gym')}
              className="px-5 py-2.5 rounded-xl bg-[#143D30] text-white text-xs font-bold hover:bg-[#1E5241]"
            >
              Ver catálogo da Academia Conecta
            </button>
          </div>
        ) : (
          <GymEquipmentDetailView
            equipment={equipment}
            gymSettings={gymSettings}
            isFavorite={favoriteGymEquipmentIds.includes(equipment.equipmentId)}
            onToggleFavorite={() => void toggleFavoriteGymEquipment(equipment.equipmentId)}
            onBack={() => navigate('/?tab=gym')}
            backLabel="Ver todos os equipamentos"
          />
        )}
      </main>

      <ModtraxFooter />
    </div>
  );
};
