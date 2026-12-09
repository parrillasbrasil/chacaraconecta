/**
 * CHÁCARA CONECTA — SERVIÇO DO CALENDÁRIO DE FOOD TRUCKS
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Gerencia agendamentos de visitas de food trucks no Cloud Firestore:
 * `/tenants/{tenantId}/foodSchedules/{scheduleId}`
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  FoodTruckSchedule,
  FoodTruckScheduleInput,
  validateFoodTruckScheduleInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export async function listFoodTruckSchedulesFromFirestore(
  tenantId: string,
): Promise<FoodTruckSchedule[]> {
  const path = `tenants/${tenantId}/foodSchedules`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          scheduleId: String(data.scheduleId || d.id),
          tenantId: String(data.tenantId || tenantId),
          partnerId: String(data.partnerId || ''),
          partnerName: String(data.partnerName || 'Food Truck'),
          date: String(data.date || ''),
          timeRange: String(data.timeRange || ''),
          location: String(data.location || 'Praça do Coreto'),
          highlightDish: data.highlightDish ? String(data.highlightDish) : undefined,
          notes: data.notes ? String(data.notes) : undefined,
          status: data.status === 'cancelled' ? 'cancelled' : 'confirmed',
          authorId: String(data.authorId || ''),
          isDemoData: false,
        } satisfies FoodTruckSchedule;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveFoodTruckScheduleInFirestore(
  input: FoodTruckScheduleInput,
  existsInFirestore: boolean,
): Promise<FoodTruckSchedule> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para agendar food trucks.');
  }

  const validation = validateFoodTruckScheduleInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/foodSchedules/${input.scheduleId}`;
  const ref = doc(db, 'tenants', input.tenantId, 'foodSchedules', input.scheduleId);

  const sanitized = {
    partnerId: input.partnerId.trim(),
    partnerName: input.partnerName.trim(),
    date: input.date.trim(),
    timeRange: input.timeRange.trim(),
    location: input.location.trim(),
    highlightDish: (input.highlightDish || '').trim(),
    notes: (input.notes || '').trim(),
    status: input.status,
  };

  try {
    if (existsInFirestore) {
      await updateDoc(ref, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        scheduleId: input.scheduleId,
        tenantId: input.tenantId,
        ...sanitized,
        authorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }

  return {
    scheduleId: input.scheduleId,
    tenantId: input.tenantId,
    ...sanitized,
    highlightDish: sanitized.highlightDish || undefined,
    notes: sanitized.notes || undefined,
    authorId: user.uid,
    isDemoData: false,
  };
}

export async function deleteFoodTruckScheduleFromFirestore(
  tenantId: string,
  scheduleId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/foodSchedules/${scheduleId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'foodSchedules', scheduleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
