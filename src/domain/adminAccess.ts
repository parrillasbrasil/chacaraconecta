/**
 * CHÁCARA CONECTA — O QUE CADA PERFIL VÊ NO PAINEL ADMIN
 * Gestor de comunicados: somente o Mural de Comunicados (sem dados de moradores).
 */
import { UserRole } from './models';

const COMMUNICATION_ONLY = ['communication'];

export function visibleAdminSectionIds(role: UserRole): string[] | 'all' {
  return role === UserRole.COMMUNICATION_MANAGER ? COMMUNICATION_ONLY : 'all';
}

export function defaultAdminSection(role: UserRole): string {
  return role === UserRole.COMMUNICATION_MANAGER ? 'communication' : 'dashboard';
}

/** O gestor de comunicados não usa o app dos moradores: vai direto ao painel. */
export function shouldRedirectToAdmin(role: UserRole): boolean {
  return role === UserRole.COMMUNICATION_MANAGER;
}
