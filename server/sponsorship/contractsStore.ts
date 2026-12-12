/**
 * CHÁCARA CONECTA — PATROCÍNIOS (FASE 2): PERSISTÊNCIA DE CONTRATOS E FINANCEIRO (Admin SDK)
 * Coleções fechadas ao app (`allow read, write: if false`): só este servidor lê e grava.
 *   sponsorshipSettings/contractor   dados privados do contratado (CPF, endereço…)
 *   sponsorshipSettings/counters     numeração dos contratos por ano
 *   sponsorContractTemplates/{id}    modelos contratuais
 *   sponsorContracts/{id}            contratos (texto congelado a partir de "aguardando assinatura")
 *   sponsorReceivables/{id}          parcelas e pagamentos
 */

import type { Firestore } from 'firebase-admin/firestore';
import {
  emptyContractorSettings,
  type ContractorSettings,
  type ContractStatus,
  type ContractTemplate,
  type SponsorContract,
  type SponsorReceivable,
} from '../../shared/sponsorshipContracts';
import { HttpError } from '../tenantAuth';

export interface ContractsStore {
  getContractor(tenantId: string): Promise<ContractorSettings>;
  saveContractor(tenantId: string, c: ContractorSettings): Promise<void>;
  /** Próximo número sequencial do ano (transacional). */
  nextContractSequence(tenantId: string, year: number): Promise<number>;

  listTemplates(tenantId: string): Promise<ContractTemplate[]>;
  getTemplate(tenantId: string, id: string): Promise<ContractTemplate | null>;
  saveTemplate(tenantId: string, t: ContractTemplate): Promise<void>;

  listContracts(tenantId: string): Promise<SponsorContract[]>;
  getContract(tenantId: string, id: string): Promise<SponsorContract | null>;
  createContract(tenantId: string, c: SponsorContract): Promise<void>;
  /** Aplica o patch só se o status atual estiver em `allowed` (senão HttpError 409). */
  updateContract(
    tenantId: string,
    id: string,
    patch: Partial<SponsorContract>,
    allowed: ContractStatus[],
  ): Promise<SponsorContract>;

  listReceivables(tenantId: string): Promise<SponsorReceivable[]>;
  getReceivable(tenantId: string, id: string): Promise<SponsorReceivable | null>;
  /** Cria o cronograma de um contrato; falha (409) se já houver parcelas ativas dele. */
  createSchedule(tenantId: string, contractId: string, items: SponsorReceivable[]): Promise<void>;
  saveReceivable(tenantId: string, r: SponsorReceivable): Promise<void>;
  /** Grava várias parcelas de uma vez (renegociação). */
  saveReceivables(tenantId: string, items: SponsorReceivable[]): Promise<void>;
}

export class FirestoreContractsStore implements ContractsStore {
  constructor(private readonly db: Firestore) {}

  private col(tenantId: string, name: string) {
    return this.db.collection(`tenants/${tenantId}/${name}`);
  }

  async getContractor(tenantId: string) {
    const snap = await this.col(tenantId, 'sponsorshipSettings').doc('contractor').get();
    return { ...emptyContractorSettings(), ...(snap.exists ? (snap.data() as Partial<ContractorSettings>) : {}) };
  }

  async saveContractor(tenantId: string, c: ContractorSettings) {
    await this.col(tenantId, 'sponsorshipSettings').doc('contractor').set({ ...c, updatedAt: new Date().toISOString() });
  }

  async nextContractSequence(tenantId: string, year: number) {
    const ref = this.col(tenantId, 'sponsorshipSettings').doc('counters');
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = (snap.exists ? snap.data() : {}) as Record<string, number>;
      const key = `contracts_${year}`;
      const next = (Number(data[key]) || 0) + 1;
      tx.set(ref, { [key]: next }, { merge: true });
      return next;
    });
  }

  async listTemplates(tenantId: string) {
    const snap = await this.col(tenantId, 'sponsorContractTemplates').limit(50).get();
    return snap.docs.map((d) => d.data() as ContractTemplate);
  }

  async getTemplate(tenantId: string, id: string) {
    const snap = await this.col(tenantId, 'sponsorContractTemplates').doc(id).get();
    return snap.exists ? (snap.data() as ContractTemplate) : null;
  }

  async saveTemplate(tenantId: string, t: ContractTemplate) {
    await this.col(tenantId, 'sponsorContractTemplates').doc(t.templateId).set(t);
  }

  async listContracts(tenantId: string) {
    const snap = await this.col(tenantId, 'sponsorContracts').limit(500).get();
    return snap.docs.map((d) => d.data() as SponsorContract);
  }

  async getContract(tenantId: string, id: string) {
    const snap = await this.col(tenantId, 'sponsorContracts').doc(id).get();
    return snap.exists ? (snap.data() as SponsorContract) : null;
  }

  async createContract(tenantId: string, c: SponsorContract) {
    await this.col(tenantId, 'sponsorContracts').doc(c.contractId).create(c);
  }

  async updateContract(tenantId: string, id: string, patch: Partial<SponsorContract>, allowed: ContractStatus[]) {
    const ref = this.col(tenantId, 'sponsorContracts').doc(id);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpError(404, 'not_found', 'Contrato não encontrado.');
      const cur = snap.data() as SponsorContract;
      if (!allowed.includes(cur.status)) {
        throw new HttpError(409, 'invalid_status', 'A situação do contrato mudou. Atualize a tela.');
      }
      const next = { ...cur, ...patch, updatedAt: new Date().toISOString() };
      tx.set(ref, next);
      return next;
    });
  }

  async listReceivables(tenantId: string) {
    const snap = await this.col(tenantId, 'sponsorReceivables').limit(3000).get();
    return snap.docs.map((d) => d.data() as SponsorReceivable);
  }

  async getReceivable(tenantId: string, id: string) {
    const snap = await this.col(tenantId, 'sponsorReceivables').doc(id).get();
    return snap.exists ? (snap.data() as SponsorReceivable) : null;
  }

  async createSchedule(tenantId: string, contractId: string, items: SponsorReceivable[]) {
    const col = this.col(tenantId, 'sponsorReceivables');
    const guard = this.col(tenantId, 'sponsorContracts').doc(contractId);
    await this.db.runTransaction(async (tx) => {
      const existing = await tx.get(col.where('contractId', '==', contractId).limit(200));
      if (existing.docs.some((d) => (d.data() as SponsorReceivable).status !== 'cancelled')) {
        throw new HttpError(409, 'schedule_exists', 'Este contrato já tem cronograma de recebimentos.');
      }
      // Lê o contrato na mesma transação: duas gerações simultâneas não passam juntas.
      await tx.get(guard);
      for (const r of items) tx.create(col.doc(r.receivableId), r);
      tx.update(guard, { scheduleGeneratedAt: new Date().toISOString() });
    });
  }

  async saveReceivable(tenantId: string, r: SponsorReceivable) {
    await this.col(tenantId, 'sponsorReceivables').doc(r.receivableId).set(r);
  }

  async saveReceivables(tenantId: string, items: SponsorReceivable[]) {
    const batch = this.db.batch();
    for (const r of items) batch.set(this.col(tenantId, 'sponsorReceivables').doc(r.receivableId), r);
    await batch.commit();
  }
}
