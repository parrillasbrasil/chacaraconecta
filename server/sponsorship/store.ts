/**
 * CHÁCARA CONECTA — GESTÃO DE PATROCÍNIOS: PERSISTÊNCIA (Admin SDK)
 * Todas as coleções novas são fechadas ao app (regras `allow read, write: if false`);
 * só este servidor lê e grava. `sponsors` continua sendo a vitrine pública.
 */

import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type {
  SponsorCategory,
  SponsorHistoryEntry,
  SponsorInviteStatus,
  SponsorPrivateRecord,
  SponsorSignupData,
} from '../../shared/sponsorship';
import { HttpError } from '../tenantAuth';

export interface SponsorshipSettings {
  inviteValidityDays: number;
  notifyEmail: string;
}

export const DEFAULT_SETTINGS: SponsorshipSettings = { inviteValidityDays: 30, notifyEmail: '' };

export interface SponsorInviteRecord {
  inviteId: string;
  tenantId: string;
  tokenHash: string;
  companyName: string;
  categoryId: string;
  categoryName: string;
  status: SponsorInviteStatus;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  expiresAt: string;
  draft: SponsorSignupData | null;
  /** Arquivos privados enviados por este convite (nomes `sps-…`). */
  files: string[];
  submittedAt: string;
  privacyAcceptedAt: string;
  correctionMessage: string;
  rejectionReason: string;
  reviewedAt: string;
  reviewedBy: string;
  sponsorId: string;
}

/** Documento público (vitrine). Campos de data ficam a cargo do store. */
export type SponsorPublicDoc = Record<string, unknown> & { sponsorId: string };

export interface SponsorshipStore {
  getSettings(tenantId: string): Promise<SponsorshipSettings>;
  saveSettings(tenantId: string, s: SponsorshipSettings): Promise<void>;

  listCategories(tenantId: string): Promise<SponsorCategory[]>;
  getCategory(tenantId: string, id: string): Promise<SponsorCategory | null>;
  saveCategory(tenantId: string, c: SponsorCategory): Promise<void>;

  listInvites(tenantId: string): Promise<SponsorInviteRecord[]>;
  getInvite(tenantId: string, id: string): Promise<SponsorInviteRecord | null>;
  findInviteByTokenHash(tenantId: string, hash: string): Promise<SponsorInviteRecord | null>;
  createInvite(tenantId: string, rec: SponsorInviteRecord): Promise<void>;
  /** Aplica o patch só se o status atual estiver em `allowed` (senão HttpError 409). */
  updateInvite(
    tenantId: string,
    id: string,
    patch: Partial<SponsorInviteRecord>,
    allowed: SponsorInviteStatus[],
  ): Promise<SponsorInviteRecord>;

  listSponsors(tenantId: string): Promise<{ publicDocs: SponsorPublicDoc[]; privateDocs: SponsorPrivateRecord[] }>;
  getSponsor(tenantId: string, id: string): Promise<{ publicDoc: SponsorPublicDoc | null; privateDoc: SponsorPrivateRecord | null }>;
  /** Cria vitrine + registro privado + histórico de uma vez (falha se o ID já existir). */
  createSponsor(
    tenantId: string,
    publicDoc: SponsorPublicDoc,
    privateDoc: SponsorPrivateRecord,
    history: SponsorHistoryEntry,
    invite?: { id: string; patch: Partial<SponsorInviteRecord>; allowed: SponsorInviteStatus[] },
  ): Promise<void>;
  updateSponsor(
    tenantId: string,
    id: string,
    publicPatch: Record<string, unknown> | null,
    privateDoc: SponsorPrivateRecord | null,
    history: SponsorHistoryEntry[],
  ): Promise<void>;
  addHistory(tenantId: string, entry: SponsorHistoryEntry): Promise<void>;
  listHistory(tenantId: string, sponsorId: string): Promise<SponsorHistoryEntry[]>;
}

export class FirestoreSponsorshipStore implements SponsorshipStore {
  constructor(private readonly db: Firestore) {}

  private col(tenantId: string, name: string) {
    return this.db.collection(`tenants/${tenantId}/${name}`);
  }

  async getSettings(tenantId: string) {
    const snap = await this.col(tenantId, 'sponsorshipSettings').doc('main').get();
    return { ...DEFAULT_SETTINGS, ...(snap.exists ? (snap.data() as Partial<SponsorshipSettings>) : {}) };
  }

  async saveSettings(tenantId: string, s: SponsorshipSettings) {
    await this.col(tenantId, 'sponsorshipSettings').doc('main').set({ ...s, updatedAt: new Date().toISOString() });
  }

  async listCategories(tenantId: string) {
    const snap = await this.col(tenantId, 'sponsorCategories').limit(100).get();
    return snap.docs.map((d) => d.data() as SponsorCategory);
  }

  async getCategory(tenantId: string, id: string) {
    const snap = await this.col(tenantId, 'sponsorCategories').doc(id).get();
    return snap.exists ? (snap.data() as SponsorCategory) : null;
  }

  async saveCategory(tenantId: string, c: SponsorCategory) {
    await this.col(tenantId, 'sponsorCategories').doc(c.categoryId).set(c);
  }

  async listInvites(tenantId: string) {
    const snap = await this.col(tenantId, 'sponsorInvites').orderBy('createdAt', 'desc').limit(200).get();
    return snap.docs.map((d) => d.data() as SponsorInviteRecord);
  }

  async getInvite(tenantId: string, id: string) {
    const snap = await this.col(tenantId, 'sponsorInvites').doc(id).get();
    return snap.exists ? (snap.data() as SponsorInviteRecord) : null;
  }

  async findInviteByTokenHash(tenantId: string, hash: string) {
    const snap = await this.col(tenantId, 'sponsorInvites').where('tokenHash', '==', hash).limit(1).get();
    return snap.empty ? null : (snap.docs[0].data() as SponsorInviteRecord);
  }

  async createInvite(tenantId: string, rec: SponsorInviteRecord) {
    await this.col(tenantId, 'sponsorInvites').doc(rec.inviteId).create(rec);
  }

  async updateInvite(tenantId: string, id: string, patch: Partial<SponsorInviteRecord>, allowed: SponsorInviteStatus[]) {
    const ref = this.col(tenantId, 'sponsorInvites').doc(id);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new HttpError(404, 'not_found', 'Convite não encontrado.');
      const cur = snap.data() as SponsorInviteRecord;
      if (!allowed.includes(cur.status)) {
        throw new HttpError(409, 'invalid_status', 'O convite mudou de situação. Atualize a página.');
      }
      const next = { ...cur, ...patch, updatedAt: new Date().toISOString() };
      tx.set(ref, next);
      return next;
    });
  }

  async listSponsors(tenantId: string) {
    const [pub, priv] = await Promise.all([
      this.col(tenantId, 'sponsors').limit(200).get(),
      this.col(tenantId, 'sponsorsPrivate').limit(200).get(),
    ]);
    return {
      publicDocs: pub.docs.map((d) => ({ ...serializeDates(d.data()), sponsorId: d.id }) as SponsorPublicDoc),
      privateDocs: priv.docs.map((d) => d.data() as SponsorPrivateRecord),
    };
  }

  async getSponsor(tenantId: string, id: string) {
    const [pub, priv] = await Promise.all([
      this.col(tenantId, 'sponsors').doc(id).get(),
      this.col(tenantId, 'sponsorsPrivate').doc(id).get(),
    ]);
    return {
      publicDoc: pub.exists ? ({ ...serializeDates(pub.data() || {}), sponsorId: id } as SponsorPublicDoc) : null,
      privateDoc: priv.exists ? (priv.data() as SponsorPrivateRecord) : null,
    };
  }

  async createSponsor(
    tenantId: string,
    publicDoc: SponsorPublicDoc,
    privateDoc: SponsorPrivateRecord,
    history: SponsorHistoryEntry,
    invite?: { id: string; patch: Partial<SponsorInviteRecord>; allowed: SponsorInviteStatus[] },
  ) {
    await this.db.runTransaction(async (tx) => {
      const inviteRef = invite ? this.col(tenantId, 'sponsorInvites').doc(invite.id) : null;
      if (inviteRef && invite) {
        const snap = await tx.get(inviteRef);
        if (!snap.exists) throw new HttpError(404, 'not_found', 'Convite não encontrado.');
        if (!invite.allowed.includes((snap.data() as SponsorInviteRecord).status)) {
          throw new HttpError(409, 'invalid_status', 'Este cadastro já foi analisado.');
        }
      }
      tx.create(this.col(tenantId, 'sponsors').doc(publicDoc.sponsorId), {
        ...publicDoc,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(this.col(tenantId, 'sponsorsPrivate').doc(publicDoc.sponsorId), privateDoc);
      tx.create(this.col(tenantId, 'sponsorHistory').doc(history.entryId), history);
      if (inviteRef && invite) tx.update(inviteRef, { ...invite.patch, updatedAt: new Date().toISOString() });
    });
  }

  async updateSponsor(
    tenantId: string,
    id: string,
    publicPatch: Record<string, unknown> | null,
    privateDoc: SponsorPrivateRecord | null,
    history: SponsorHistoryEntry[],
  ) {
    const batch = this.db.batch();
    if (publicPatch) {
      batch.update(this.col(tenantId, 'sponsors').doc(id), { ...publicPatch, updatedAt: FieldValue.serverTimestamp() });
    }
    if (privateDoc) batch.set(this.col(tenantId, 'sponsorsPrivate').doc(id), privateDoc);
    for (const h of history) batch.create(this.col(tenantId, 'sponsorHistory').doc(h.entryId), h);
    await batch.commit();
  }

  async addHistory(tenantId: string, entry: SponsorHistoryEntry) {
    await this.col(tenantId, 'sponsorHistory').doc(entry.entryId).create(entry);
  }

  async listHistory(tenantId: string, sponsorId: string) {
    const snap = await this.col(tenantId, 'sponsorHistory').where('sponsorId', '==', sponsorId).limit(300).get();
    return snap.docs
      .map((d) => d.data() as SponsorHistoryEntry)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

/** Timestamps do Firestore → ISO (para responder em JSON). */
function serializeDates(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    const maybe = v as { toDate?: () => Date } | null;
    out[k] = maybe && typeof maybe.toDate === 'function' ? maybe.toDate().toISOString() : v;
  }
  return out;
}
