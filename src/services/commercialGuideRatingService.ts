/**
 * CHÁCARA CONECTA — AVALIAÇÃO POR ESTRELAS DO GUIA COMERCIAL (somente "De Fora")
 *   tenants/{tenantId}/commercialGuide/{businessId}/ratings/{userId}
 * Uma nota por morador (id do documento = uid); a média vem de uma agregação no servidor.
 */

import {
  average,
  collection,
  count,
  doc,
  getAggregateFromServer,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { isValidGuideRatingStars } from '../domain/models';
import { db } from './firebase';

export interface GuideRatingSummary {
  average: number | null;
  count: number;
  /** Nota do próprio morador (null se ainda não avaliou). */
  mine: number | null;
}

function ratingsPath(tenantId: string, businessId: string) {
  return collection(db, 'tenants', tenantId, 'commercialGuide', businessId, 'ratings');
}

export async function loadGuideRating(
  tenantId: string,
  businessId: string,
  uid: string | null,
): Promise<GuideRatingSummary> {
  const [agg, mineSnap] = await Promise.all([
    getAggregateFromServer(ratingsPath(tenantId, businessId), { avg: average('stars'), n: count() }),
    uid ? getDoc(doc(ratingsPath(tenantId, businessId), uid)) : Promise.resolve(null),
  ]);
  const data = agg.data();
  const mineStars = mineSnap && mineSnap.exists() ? Number(mineSnap.data().stars) : null;
  return {
    average: typeof data.avg === 'number' ? data.avg : null,
    count: data.n,
    mine: isValidGuideRatingStars(mineStars) ? mineStars : null,
  };
}

/** Cria ou troca a nota do morador (nunca soma uma segunda nota). */
export async function saveMyGuideRating(
  tenantId: string,
  businessId: string,
  uid: string,
  stars: number,
  alreadyRated: boolean,
): Promise<void> {
  if (!isValidGuideRatingStars(stars)) throw new Error('Escolha de 1 a 5 estrelas.');
  const ref = doc(ratingsPath(tenantId, businessId), uid);
  if (alreadyRated) {
    await updateDoc(ref, { stars, updatedAt: serverTimestamp() });
    return;
  }
  await setDoc(ref, {
    userId: uid,
    tenantId,
    businessId,
    stars,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}
