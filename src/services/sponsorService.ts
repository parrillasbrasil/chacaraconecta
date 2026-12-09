/**
 * CHÁCARA CONECTA — SERVIÇO DE PATROCINADORES E CAMPANHAS (CICLO C07)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Gerencia patrocinadores oficiais (`/tenants/{tenantId}/sponsors/{sponsorId}`),
 * subcoleção de campanhas (`/tenants/{tenantId}/sponsors/{sponsorId}/campaigns/{campaignId}`)
 * e incremento transparente de visualizações no aplicativo (`appViewsCount`) com
 * preservação da identidade visual oficial (Seção 14) e `handleFirestoreError`.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  SPONSOR_TIER_LABELS,
  Sponsor,
  SponsorCampaign,
  SponsorCampaignInput,
  SponsorCampaignPlacement,
  SponsorCampaignStatus,
  SponsorStatus,
  SponsorTier,
  SponsorUpsertInput,
  validateSponsorCampaignInput,
  validateSponsorInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export function mapSponsorDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): Sponsor {
  const rawTier = String(data.tier || 'official') as SponsorTier;
  const tier: SponsorTier = rawTier in SPONSOR_TIER_LABELS ? rawTier : 'official';
  const rawStatus = String(data.status || 'active') as SponsorStatus;
  const status: SponsorStatus =
    rawStatus === 'inactive' || rawStatus === 'expired' || rawStatus === 'paused'
      ? rawStatus
      : 'active';

  const displayOrder = Number.isFinite(Number(data.displayOrder))
    ? Math.max(0, Math.min(999, Math.trunc(Number(data.displayOrder))))
    : tier === 'master'
      ? 0
      : 10;

  return {
    sponsorId: String(data.sponsorId || docId),
    tenantId: String(data.tenantId || tenantId),
    companyName: String(data.companyName || ''),
    tier,
    tierLabel: SPONSOR_TIER_LABELS[tier],
    category: String(data.category || 'Parceiro Oficial'),
    description: String(data.description || ''),
    residentBenefit: String(data.residentBenefit || '').trim(),
    contactPhone: String(data.contactPhone || ''),
    whatsapp: String(data.whatsapp || ''),
    instagram: String(data.instagram || ''),
    websiteUrl: String(data.websiteUrl || ''),
    logoUrl: String(data.logoUrl || ''),
    promotionalImageUrl: String(data.promotionalImageUrl || ''),
    validFrom: String(data.validFrom || ''),
    validUntil: String(data.validUntil || ''),
    displayOrder,
    eventIds: Array.isArray(data.eventIds) ? data.eventIds.map(String).slice(0, 20) : [],
    tvImpressionsCount: Number.isFinite(Number(data.tvImpressionsCount))
      ? Math.max(0, Math.trunc(Number(data.tvImpressionsCount)))
      : 0,
    appViewsCount: Number.isFinite(Number(data.appViewsCount))
      ? Math.max(0, Math.trunc(Number(data.appViewsCount)))
      : 0,
    status,
    authorId: String(data.authorId || ''),
    isDemoData: false,
  };
}

/**
 * Comprime logotipo ou imagem promocional no navegador (Data URL) preservando transparência
 * em PNG para logotipos ou gerando JPEG otimizado para banners promocionais (< 250 KB).
 */
export async function compressSponsorImageFile(
  file: File,
  mode: 'logo' | 'banner',
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem selecionado.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
      img.onload = () => {
        const maxWidth = mode === 'logo' ? 420 : 960;
        const maxHeight = mode === 'logo' ? 240 : 540;
        let width = img.width;
        let height = img.height;
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const mimeType = mode === 'logo' && file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, mode === 'logo' ? 0.88 : 0.82);
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Lista todos os patrocinadores do tenant (ativos e inativos) com limite de cota.
 */
export async function listAllTenantSponsorsFromFirestore(
  tenantId: string,
): Promise<Sponsor[]> {
  const path = `tenants/${tenantId}/sponsors`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapSponsorDoc(d.id, tenantId, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Cria ou atualiza um patrocinador oficial no Cloud Firestore (Ciclo C15).
 */
export async function saveSponsorInFirestore(
  input: SponsorUpsertInput,
  isExistingFirestoreDoc: boolean,
): Promise<Sponsor> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error(
      'É necessário estar autenticado com e-mail verificado para gerenciar patrocinadores no Cloud Firestore.',
    );
  }

  const validation = validateSponsorInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/sponsors/${input.sponsorId}`;
  const ref = doc(db, 'tenants', input.tenantId, 'sponsors', input.sponsorId);
  const sanitizedEventIds = Array.from(
    new Set(input.eventIds.map((e) => e.trim()).filter(Boolean)),
  ).slice(0, 20);
  const category = (input.category || '').trim() || 'Parceiro Oficial';
  const displayOrder = Math.max(
    0,
    Math.min(999, Math.trunc(input.displayOrder ?? (input.tier === 'master' ? 0 : 1))),
  );
  const tvImpressionsCount = Math.max(0, Math.trunc(input.tvImpressionsCount ?? 0));
  const appViewsCount = Math.max(0, Math.trunc(input.appViewsCount ?? 0));

  try {
    if (isExistingFirestoreDoc) {
      await updateDoc(ref, {
        companyName: input.companyName.trim(),
        tier: input.tier,
        category,
        description: input.description.trim(),
        residentBenefit: (input.residentBenefit || '').trim(),
        contactPhone: (input.contactPhone || '').trim(),
        whatsapp: (input.whatsapp || '').trim(),
        instagram: (input.instagram || '').trim(),
        websiteUrl: (input.websiteUrl || '').trim(),
        logoUrl: (input.logoUrl || '').trim(),
        promotionalImageUrl: (input.promotionalImageUrl || '').trim(),
        validFrom: (input.validFrom || '').trim(),
        validUntil: (input.validUntil || '').trim(),
        displayOrder,
        eventIds: sanitizedEventIds,
        tvImpressionsCount,
        appViewsCount,
        status: input.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        sponsorId: input.sponsorId,
        tenantId: input.tenantId,
        companyName: input.companyName.trim(),
        tier: input.tier,
        category,
        description: input.description.trim(),
        residentBenefit: (input.residentBenefit || '').trim(),
        contactPhone: (input.contactPhone || '').trim(),
        whatsapp: (input.whatsapp || '').trim(),
        instagram: (input.instagram || '').trim(),
        websiteUrl: (input.websiteUrl || '').trim(),
        logoUrl: (input.logoUrl || '').trim(),
        promotionalImageUrl: (input.promotionalImageUrl || '').trim(),
        validFrom: (input.validFrom || '').trim(),
        validUntil: (input.validUntil || '').trim(),
        displayOrder,
        eventIds: sanitizedEventIds,
        tvImpressionsCount,
        appViewsCount,
        status: input.status,
        authorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isExistingFirestoreDoc ? OperationType.UPDATE : OperationType.CREATE,
      docPath,
    );
  }

  return mapSponsorDoc(input.sponsorId, input.tenantId, {
    ...input,
    companyName: input.companyName.trim(),
    category,
    description: input.description.trim(),
    residentBenefit: (input.residentBenefit || '').trim(),
    contactPhone: (input.contactPhone || '').trim(),
    whatsapp: (input.whatsapp || '').trim(),
    instagram: (input.instagram || '').trim(),
    websiteUrl: (input.websiteUrl || '').trim(),
    logoUrl: (input.logoUrl || '').trim(),
    promotionalImageUrl: (input.promotionalImageUrl || '').trim(),
    validFrom: (input.validFrom || '').trim(),
    validUntil: (input.validUntil || '').trim(),
    displayOrder,
    eventIds: sanitizedEventIds,
    tvImpressionsCount,
    appViewsCount,
    authorId: user.uid,
  });
}

/**
 * Incrementa em +1 a contagem transparente de visualizações no App dos Moradores (`appViewsCount`).
 * Regra Firestore garante que o morador só pode alterar `appViewsCount` (+1) e `updatedAt`.
 */
export async function incrementSponsorAppViewInFirestore(
  tenantId: string,
  sponsorId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/sponsors/${sponsorId}`;
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'sponsors', sponsorId), {
      appViewsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

/**
 * Exclui definitivamente um patrocinador no Cloud Firestore (Administração Oficial).
 */
export async function deleteSponsorFromFirestore(
  tenantId: string,
  sponsorId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/sponsors/${sponsorId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'sponsors', sponsorId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

/**
 * Lista as campanhas e benefícios exclusivos de um patrocinador (`/campaigns`).
 */
export async function listSponsorCampaignsFromFirestore(
  tenantId: string,
  sponsorId: string,
): Promise<SponsorCampaign[]> {
  const path = `tenants/${tenantId}/sponsors/${sponsorId}/campaigns`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('sponsorId', '==', sponsorId),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const rawPlacement = String(data.placement || 'benefits_club') as SponsorCampaignPlacement;
      const placement: SponsorCampaignPlacement =
        rawPlacement === 'resident_home' || rawPlacement === 'event_highlight'
          ? rawPlacement
          : 'benefits_club';
      const rawStatus = String(data.status || 'active') as SponsorCampaignStatus;
      const status: SponsorCampaignStatus =
        rawStatus === 'paused' || rawStatus === 'ended' ? rawStatus : 'active';

      return {
        campaignId: String(data.campaignId || d.id),
        tenantId: String(data.tenantId || tenantId),
        sponsorId: String(data.sponsorId || sponsorId),
        title: String(data.title || ''),
        benefitHeadline: String(data.benefitHeadline || ''),
        benefitDetails: String(data.benefitDetails || ''),
        validFrom: String(data.validFrom || ''),
        validUntil: String(data.validUntil || ''),
        placement,
        impressionsCount: Math.max(0, Math.trunc(Number(data.impressionsCount) || 0)),
        appClicksCount: Math.max(0, Math.trunc(Number(data.appClicksCount) || 0)),
        status,
        authorId: String(data.authorId || ''),
        isDemoData: false,
      } satisfies SponsorCampaign;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Cria ou atualiza uma campanha de patrocinador na subcoleção `/campaigns`.
 */
export async function saveSponsorCampaignInFirestore(
  input: SponsorCampaignInput,
  isExistingFirestoreDoc: boolean,
): Promise<SponsorCampaign> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para salvar campanhas.');
  }

  const validation = validateSponsorCampaignInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/sponsors/${input.sponsorId}/campaigns/${input.campaignId}`;
  const ref = doc(
    db,
    'tenants',
    input.tenantId,
    'sponsors',
    input.sponsorId,
    'campaigns',
    input.campaignId,
  );
  const impressionsCount = Math.max(0, Math.trunc(input.impressionsCount));
  const appClicksCount = Math.max(0, Math.trunc(input.appClicksCount));

  try {
    if (isExistingFirestoreDoc) {
      await updateDoc(ref, {
        title: input.title.trim(),
        benefitHeadline: input.benefitHeadline.trim(),
        benefitDetails: (input.benefitDetails || '').trim(),
        validFrom: (input.validFrom || '').trim(),
        validUntil: (input.validUntil || '').trim(),
        placement: input.placement,
        impressionsCount,
        appClicksCount,
        status: input.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        campaignId: input.campaignId,
        tenantId: input.tenantId,
        sponsorId: input.sponsorId,
        title: input.title.trim(),
        benefitHeadline: input.benefitHeadline.trim(),
        benefitDetails: (input.benefitDetails || '').trim(),
        validFrom: (input.validFrom || '').trim(),
        validUntil: (input.validUntil || '').trim(),
        placement: input.placement,
        impressionsCount,
        appClicksCount,
        status: input.status,
        authorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isExistingFirestoreDoc ? OperationType.UPDATE : OperationType.CREATE,
      docPath,
    );
  }

  return {
    campaignId: input.campaignId,
    tenantId: input.tenantId,
    sponsorId: input.sponsorId,
    title: input.title.trim(),
    benefitHeadline: input.benefitHeadline.trim(),
    benefitDetails: (input.benefitDetails || '').trim(),
    validFrom: (input.validFrom || '').trim(),
    validUntil: (input.validUntil || '').trim(),
    placement: input.placement,
    impressionsCount,
    appClicksCount,
    status: input.status,
    authorId: user.uid,
    isDemoData: false,
  };
}

/**
 * Remove uma campanha da subcoleção `/campaigns`.
 */
export async function deleteSponsorCampaignFromFirestore(
  tenantId: string,
  sponsorId: string,
  campaignId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/sponsors/${sponsorId}/campaigns/${campaignId}`;
  try {
    await deleteDoc(
      doc(db, 'tenants', tenantId, 'sponsors', sponsorId, 'campaigns', campaignId),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
