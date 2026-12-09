/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * CHÁCARA CONECTA — ESTRUTURA DE ROTAS, CODE SPLITTING E AMBIENTES INTEGRADOS (CICLO C20)
 * Desenvolvido por MODTRAX | Versão 0.6.0
 */

import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AccessGate } from './components/auth/AccessGate';
import {
  AppShellSkeleton,
  ErrorBoundary,
  OfflineBanner,
  PWAUpdatePrompt,
} from './components/ui/DesignSystem';
import { TenantProvider } from './context/TenantContext';
import { UserRole } from './domain/models';

const ResidentApp = lazy(() =>
  import('./environments/ResidentApp').then((m) => ({ default: m.ResidentApp })),
);
const AdminDashboard = lazy(() =>
  import('./environments/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const PartnerPortal = lazy(() =>
  import('./environments/PartnerPortal').then((m) => ({ default: m.PartnerPortal })),
);
const SuperAdminModtrax = lazy(() =>
  import('./environments/SuperAdminModtrax').then((m) => ({ default: m.SuperAdminModtrax })),
);
const CheckinLandingPage = lazy(() =>
  import('./environments/CheckinLandingPage').then((m) => ({ default: m.CheckinLandingPage })),
);

export default function App() {
  return (
    <ErrorBoundary>
      <TenantProvider>
        <BrowserRouter>
          <OfflineBanner />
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

              {/* Ambiente B: Painel Administrativo (Gestor Geral, Gestor Agenda Trucks e Super Admin) */}
              <Route
                path="/admin"
                element={
                  <AccessGate
                    allowedRoles={[
                      UserRole.COMMUNITY_ADMIN,
                      UserRole.FOOD_PARTNER,
                      UserRole.SUPER_ADMIN_MODTRAX,
                    ]}
                    areaLabel="o Painel Administrativo"
                  >
                    <AdminDashboard />
                  </AccessGate>
                }
              />

              {/* Ambiente C: Portal dos Parceiros Gastronômicos e Patrocinadores */}
              <Route
                path="/parceiros"
                element={
                  <AccessGate
                    allowedRoles={[
                      UserRole.FOOD_PARTNER,
                      UserRole.COMMUNITY_ADMIN,
                      UserRole.SUPER_ADMIN_MODTRAX,
                    ]}
                    areaLabel="o Portal de Parceiros"
                  >
                    <PartnerPortal />
                  </AccessGate>
                }
              />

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
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </TenantProvider>
    </ErrorBoundary>
  );
}
