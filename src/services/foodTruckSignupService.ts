/**
 * CHÁCARA CONECTA — CADASTRO PÚBLICO DE FOOD TRUCKS (navegador)
 * Página pública: envio sem login. Painel do Master: lista, aprova e recusa.
 */

import { collection, getDocs, query, where } from 'firebase/firestore';
import type { FoodTruckSubmission, FoodTruckSubmissionInput } from '../domain/models';
import { auth, db } from './firebase';

export const SIGNUP_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const SIGNUP_PDF_MAX_BYTES = 10 * 1024 * 1024;

async function readError(resp: Response, fallback: string): Promise<Error> {
  try {
    const data = (await resp.json()) as { error?: string };
    return new Error(data.error || fallback);
  } catch {
    return new Error(fallback);
  }
}

/** Envia logo ou cardápio e devolve o nome do arquivo guardado no servidor. */
export async function uploadSignupFile(kind: 'logo' | 'menu', file: File): Promise<string> {
  let resp: Response;
  try {
    resp = await fetch(`/api/v1/public/foodtruck-signup/file?kind=${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
  } catch {
    throw new Error('Sem conexão. Verifique a internet e tente novamente.');
  }
  if (!resp.ok) throw await readError(resp, 'Não foi possível enviar o arquivo.');
  const data = (await resp.json()) as { file: string };
  return data.file;
}

export async function submitFoodTruckSignup(input: FoodTruckSubmissionInput): Promise<void> {
  let resp: Response;
  try {
    resp = await fetch('/api/v1/public/foodtruck-signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  } catch {
    throw new Error('Sem conexão. Verifique a internet e tente novamente.');
  }
  if (!resp.ok) throw await readError(resp, 'Não foi possível enviar o cadastro.');
}

export async function listPendingSubmissions(tenantId: string): Promise<FoodTruckSubmission[]> {
  const snap = await getDocs(
    query(collection(db, 'tenants', tenantId, 'foodTruckSubmissions'), where('status', '==', 'pending')),
  );
  return snap.docs
    .map((d) => d.data() as FoodTruckSubmission)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

async function reviewSubmission(tenantId: string, id: string, action: 'approve' | 'reject') {
  const user = auth.currentUser;
  if (!user) throw new Error('Faça login novamente.');
  const token = await user.getIdToken();
  const params = new URLSearchParams({ tenantId });
  const resp = await fetch(`/api/v1/foodtruck-submissions/${encodeURIComponent(id)}/${action}?${params}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) throw await readError(resp, 'Não foi possível concluir a análise.');
  return (await resp.json()) as { ok: true; partnerId?: string };
}

export async function approveSubmission(tenantId: string, id: string): Promise<string> {
  const data = await reviewSubmission(tenantId, id, 'approve');
  return data.partnerId || '';
}

export async function rejectSubmission(tenantId: string, id: string): Promise<void> {
  await reviewSubmission(tenantId, id, 'reject');
}
