/**
 * CHÁCARA CONECTA — FEIRA ORGÂNICA (leitura pelos moradores, gravação pelo gestor)
 *   tenants/{tenantId}/settings/organicFair
 */

import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  DEFAULT_ORGANIC_FAIR,
  localDateKey,
  validateOrganicFairConfig,
  type OrganicFairConfig,
} from '../domain/organicFair';
import { auth, db } from './firebase';

/** Sem documento salvo (ou sem acesso), vale o padrão: toda quinta, 17h às 20h. */
export async function loadOrganicFair(tenantId: string): Promise<OrganicFairConfig> {
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'settings', 'organicFair'));
    if (!snap.exists()) return DEFAULT_ORGANIC_FAIR;
    const d = snap.data();
    const config: OrganicFairConfig = {
      enabled: Boolean(d.enabled),
      weekday: Number(d.weekday),
      startTime: String(d.startTime || ''),
      endTime: String(d.endTime || ''),
      skipDates: Array.isArray(d.skipDates) ? d.skipDates.map(String) : [],
    };
    return validateOrganicFairConfig(config).valid ? config : DEFAULT_ORGANIC_FAIR;
  } catch {
    return DEFAULT_ORGANIC_FAIR;
  }
}

export async function saveOrganicFair(tenantId: string, config: OrganicFairConfig): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Faça login novamente.');
  const today = localDateKey(new Date());
  // Datas canceladas que já passaram não precisam ficar guardadas
  const cleaned = { ...config, skipDates: config.skipDates.filter((d) => d >= today).sort() };
  const validation = validateOrganicFairConfig(cleaned);
  if (!validation.valid) throw new Error(validation.errors.join(' '));
  await setDoc(doc(db, 'tenants', tenantId, 'settings', 'organicFair'), {
    ...cleaned,
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
  });
}
