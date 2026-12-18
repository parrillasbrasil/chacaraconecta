/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * CHÁCARA CONECTA — ESTRUTURA DE ROTAS, CODE SPLITTING E AMBIENTES INTEGRADOS (CICLO C20)
 * Desenvolvido por MODTRAX | Versão 0.6.0
 */

import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AccessGate } from './components/auth/AccessGate';
import {
  AppShellSkeleton,
  ErrorBoundary,
  OfflineBanner,
  PWAUpdatePrompt,
} from './components/ui/DesignSystem';
import { TenantProvider } from './context/TenantContext';
import { NotificationClickBridge } from './components/notifications/NotificationClickBridge';
import { UserRole } from './domain/models';

/** Erro típico de arquivo de versão antiga que sumiu depois de um deploy. */
export function isStaleChunkError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  return /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|error loading dynamically|ChunkLoadError|Loading chunk|module script|Unable to preload CSS|text\/html/i.test(
    msg,
  );
}

/**
 * Carrega a tela sob demanda; se o arquivo for de uma versão que não existe mais
 * (o celular estava com o app antigo aberto durante a atualização), recarrega a
 * página uma vez para pegar a versão nova em vez de mostrar "Algo deu errado".
 */
function lazyWithReload<T extends React.ComponentType<any>>(loader: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const mod = await loader();
      try {
        sessionStorage.removeItem('cc-chunk-reload');
      } catch {
        /* sem armazenamento */
      }
      return mod;
    } catch (err) {
      let alreadyReloaded = false;
      try {
        alreadyReloaded = sessionStorage.getItem('cc-chunk-reload') === '1';
        if (!alreadyReloaded) sessionStorage.setItem('cc-chunk-reload', '1');
      } catch {
        alreadyReloaded = true;
      }
      if (isStaleChunkError(err) && !alreadyReloaded) {
        window.location.reload();
        return new Promise<{ default: T }>(() => undefined);
      }
      throw err;
    }
  });
}

const ResidentApp = lazyWithReload(() =>
  import('./environments/ResidentApp').then((m) => ({ default: m.ResidentApp })),
);
const AdminDashboard = lazyWithReload(() =>
  import('./environments/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const SuperAdminModtrax = lazyWithReload(() =>
  import('./environments/SuperAdminModtrax').then((m) => ({ default: m.SuperAdminModtrax })),
);
const CheckinLandingPage = lazyWithReload(() =>
  import('./environments/CheckinLandingPage').then((m) => ({ default: m.CheckinLandingPage })),
);
const GymEquipmentQrPage = lazyWithReload(() =>
  import('./environments/GymEquipmentQrPage').then((m) => ({ default: m.GymEquipmentQrPage })),
);
const PersonalTrainerLoginPage = lazyWithReload(() =>
  import('./environments/PersonalTrainerLoginPage').then((m) => ({
    default: m.PersonalTrainerLoginPage,
  })),
);
const PersonalTrainerPortalPage = lazyWithReload(() =>
  import('./environments/PersonalTrainerPortalPage').then((m) => ({
    default: m.PersonalTrainerPortalPage,
  })),
);

const FoodTruckSignupPage = lazyWithReload(() =>
  import('./environments/FoodTruckSignupPage').then((m) => ({ default: m.FoodTruckSignupPage })),
);
const SponsorSignupPage = lazyWithReload(() =>
  import('./environments/SponsorSignupPage').then((m) => ({ default: m.SponsorSignupPage })),
);

export default function App() {
  return (
    <ErrorBoundary>
      <TenantProvider>
        <BrowserRouter>
          <OfflineBanner />
          <NotificationClickBridge />
          <PWAUpdatePrompt />
          <Suspense fallback={<AppShellSkeleton />}>
            <Routes>
              {/* Ambiente A: Aplicativo dos Moradores (Bloqueado para visitantes não aprovados) */}
              <Route
                path="/"
                element={
                  <AccessGate>
                    <ResidentApp />
                  </AccessGate>
                }
              />

              {/* Rota de Check-in via Câmera Nativa (Chácara Pass Digital — exige login e aprovação) */}
              <Route path="/checkin" element={<CheckinLandingPage />} />

              {/* Rota de QR Code individual de equipamento da Academia Conecta (Ciclo C22.5 — exige login e aprovação) */}
              <Route
                path="/academia/equipamento/:equipmentId"
                element={
                  <AccessGate areaLabel="a Academia Conecta">
                    <GymEquipmentQrPage />
                  </AccessGate>
                }
              />

              {/* Portal Exclusivo do Personal Trainer — Login Individual & Área Profissional (Ciclo C23) */}
              <Route path="/academia/personal/login" element={<PersonalTrainerLoginPage />} />
              <Route path="/academia/personal" element={<PersonalTrainerPortalPage />} />

              {/* Ambiente B: Painel Administrativo (Gestor Geral, Gestor Agenda Trucks e Super Admin) */}
              <Route
                path="/admin"
                element={
                  <AccessGate
                    allowedRoles={[
                      UserRole.COMMUNITY_ADMIN,
                      UserRole.FOOD_PARTNER,
                      UserRole.SUPER_ADMIN_MODTRAX,
                      UserRole.COMMUNICATION_MANAGER,
                    ]}
                    areaLabel="o Painel Administrativo"
                  >
                    <AdminDashboard />
                  </AccessGate>
                }
              />

              {/* Portal dos Parceiros removido na v1: rota antiga redireciona para o início */}
              <Route path="/parceiros" element={<Navigate to="/" replace />} />

              {/* Ambiente D: Super Admin MODTRAX */}
              <Route
                path="/super-admin"
                element={
                  <AccessGate
                    allowedRoles={[UserRole.SUPER_ADMIN_MODTRAX]}
                    areaLabel="o Painel Super Admin MODTRAX"
                  >
                    <SuperAdminModtrax />
                  </AccessGate>
                }
              />

              {/* Fallback seguro para rota inicial */}
              {/* Cadastro público de food truck (sem login) — entra na fila de aprovação do Master */}
              <Route path="/cadastro-foodtruck" element={<FoodTruckSignupPage />} />
              {/* Cadastro de patrocinador por convite (sem conta; token no fragmento #c=) */}
              <Route path="/patrocinadores/cadastro" element={<SponsorSignupPage />} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </TenantProvider>
    </ErrorBoundary>
  );
}
