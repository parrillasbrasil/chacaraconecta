/**
 * CHÁCARA CONECTA — FILA DE CADASTROS PÚBLICOS DE FOOD TRUCKS (Admin SDK)
 *   tenants/{tenantId}/foodTruckSubmissions/{submissionId}
 * O app só lê (Master); toda escrita passa pelo servidor.
 */

import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type { FoodTruckSubmission } from '../../shared/foodTruckSignup';
import { HttpError } from '../tenantAuth';

export interface SignupStore {
  create(tenantId: string, s: FoodTruckSubmission): Promise<void>;
  get(tenantId: string, id: string): Promise<FoodTruckSubmission | null>;
  /** Nomes dos arquivos usados por cadastros ainda pendentes (para a limpeza de órfãos). */
  listPendingFiles(tenantId: string): Promise<Set<string>>;
  /**
   * Muda o status só se o atual for 'pending' (senão HttpError 409 already_reviewed).
   * Com `partner`, cria tenants/{tenantId}/foodPartners/{partner.partnerId} na mesma transação.
   */
  review(
    tenantId: string,
    id: string,
    patch: Partial<FoodTruckSubmission>,
    partner?: Record<string, unknown>,
  ): Promise<void>;
}

const SERVER_TIMESTAMP_FIELDS = ['createdAt', 'updatedAt'];

export class FirestoreSignupStore implements SignupStore {
  constructor(private readonly db: Firestore) {}

  private ref(tenantId: string, id: string) {
    return this.db.doc(`tenants/${tenantId}/foodTruckSubmissions/${id}`);
  }

  async create(tenantId: string, s: FoodTruckSubmission): Promise<void> {
    await this.ref(tenantId, s.submissionId).create({ ...s });
  }

  async get(tenantId: string, id: string): Promise<FoodTruckSubmission | null> {
    const snap = await this.ref(tenantId, id).get();
    return snap.exists ? (snap.data() as FoodTruckSubmission) : null;
  }

  async listPendingFiles(tenantId: string): Promise<Set<string>> {
    const snap = await this.db
      .collection(`tenants/${tenantId}/foodTruckSubmissions`)
      .where('status', '==', 'pending')
      .select('logoFile', 'menuFile')
      .get();
    const files = new Set<string>();
    for (const d of snap.docs) {
      const data = d.data();
      if (data.logoFile) files.add(String(data.logoFile));
      if (data.menuFile) files.add(String(data.menuFile));
    }
    return files;
  }

  async review(
    tenantId: string,
    id: string,
    patch: Partial<FoodTruckSubmission>,
    partner?: Record<string, unknown>,
  ): Promise<void> {
    const ref = this.ref(tenantId, id);
    await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpError(404, 'not_found', 'Cadastro não encontrado.');
      if (snap.data()?.status !== 'pending') {
        throw new HttpError(409, 'already_reviewed', 'Este cadastro já foi analisado.');
      }
      if (partner) {
        const doc: Record<string, unknown> = { ...partner };
        for (const f of SERVER_TIMESTAMP_FIELDS) doc[f] = FieldValue.serverTimestamp();
        tx.create(this.db.doc(`tenants/${tenantId}/foodPartners/${String(partner.partnerId)}`), doc);
      }
      tx.update(ref, { ...patch });
    });
  }
}
