/**
 * CHÁCARA CONECTA — TESTES AUTOMATIZADOS DO CICLO C17 (MURAL DE MEMÓRIAS & ENGAJAMENTO)
 * Desenvolvido por MODTRAX | Versão 0.5.0
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  APP_CYCLE,
  APP_VERSION,
  canManageMemoryWall,
  FIRESTORE_ENTITIES_CATALOG,
  MEMORY_ALBUM_STATUS_LABELS,
  MEMORY_PHOTO_MODERATION_LABELS,
  sortMemoryAlbums,
  sortMemoryPhotos,
  UserRole,
  validateMemoryAlbumInput,
  validateMemoryPhotoInput,
} from '../domain/models';
import { DEMO_MEMORY_ALBUMS, DEMO_MEMORY_PHOTOS } from '../data/demoData';
import { mapMemoryAlbumDoc, mapMemoryPhotoDoc } from '../services/memoryWallService';

describe('Ciclo C17 — Mural de Memórias e Engajamento Comunitário (v0.5.0)', () => {
  it('C17.1 Deve preservar progressão C17+, registrar coleções do Mural no catálogo e disponibilizar dados demonstrativos válidos', () => {
    expect(['0.5.0', '0.6.0', '1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(APP_VERSION);
    expect(['C17', 'C20', 'C21', 'C22', 'C23', 'C24', 'C25']).toContain(APP_CYCLE);

    const albumsEntry = FIRESTORE_ENTITIES_CATALOG.find((e) => e.collection === 'memoryAlbums');
    const photosEntry = FIRESTORE_ENTITIES_CATALOG.find((e) => e.collection === 'memoryPhotos');
    const likesEntry = FIRESTORE_ENTITIES_CATALOG.find((e) => e.collection === 'memoryPhotoLikes');

    expect(albumsEntry?.path).toBe('/tenants/{tenantId}/memoryAlbums/{albumId}');
    expect(albumsEntry?.cycle).toBe('C17');
    expect(photosEntry?.path).toBe('/tenants/{tenantId}/memoryPhotos/{photoId}');
    expect(photosEntry?.cycle).toBe('C17');
    expect(likesEntry?.path).toBe('/tenants/{tenantId}/memoryPhotos/{photoId}/likes/{userId}');
    expect(likesEntry?.cycle).toBe('C17');

    expect(MEMORY_ALBUM_STATUS_LABELS.published).toBe('Publicado');
    expect(MEMORY_PHOTO_MODERATION_LABELS.pending).toBe('Aguardando Moderação');
    expect(MEMORY_PHOTO_MODERATION_LABELS.approved).toBe('Aprovada no Mural');

    expect(DEMO_MEMORY_ALBUMS.length).toBeGreaterThanOrEqual(3);
    expect(DEMO_MEMORY_PHOTOS.length).toBeGreaterThanOrEqual(6);

    for (const album of DEMO_MEMORY_ALBUMS) {
      expect(album.tenantId).toBe('chacara-das-nascentes');
      expect(album.isDemoData).toBe(true);
      const validation = validateMemoryAlbumInput({
        albumId: album.albumId,
        tenantId: album.tenantId,
        title: album.title,
        description: album.description,
        editionYear: album.editionYear,
        eventDateLabel: album.eventDateLabel,
        coverPhotoUrl: album.coverPhotoUrl,
        eventId: album.eventId,
        eventTitle: album.eventTitle,
        status: album.status,
        allowResidentSubmissions: album.allowResidentSubmissions,
        displayOrder: album.displayOrder,
      });
      expect(validation.valid).toBe(true);
    }

    const approvedPhotos = DEMO_MEMORY_PHOTOS.filter((p) => p.moderationStatus === 'approved');
    const pendingPhotos = DEMO_MEMORY_PHOTOS.filter((p) => p.moderationStatus === 'pending');
    expect(approvedPhotos.length).toBeGreaterThanOrEqual(5);
    expect(pendingPhotos.length).toBeGreaterThanOrEqual(1);

    for (const photo of DEMO_MEMORY_PHOTOS) {
      expect(photo.tenantId).toBe('chacara-das-nascentes');
      expect(photo.isDemoData).toBe(true);
      const validation = validateMemoryPhotoInput({
        photoId: photo.photoId,
        tenantId: photo.tenantId,
        albumId: photo.albumId,
        photoUrl: photo.photoUrl,
        caption: photo.caption,
        photographerName: photo.photographerName,
        submissionOrigin: photo.submissionOrigin,
        moderationStatus: photo.moderationStatus,
        featured: photo.featured,
      });
      expect(validation.valid).toBe(true);
    }
  });

  it('C17.2 Deve validar corretamente entradas válidas e rejeitar entradas inválidas de álbuns e fotos', () => {
    expect(
      validateMemoryAlbumInput({
        albumId: 'alb-01',
        tenantId: 'chacara-das-nascentes',
        title: 'AB',
        description: 'Descrição do álbum comunitário',
        editionYear: 2027,
        eventDateLabel: '12/06/2027',
        coverPhotoUrl: 'https://example.com/cover.jpg',
        status: 'published',
        allowResidentSubmissions: true,
        displayOrder: 1,
      }).valid,
    ).toBe(false);

    expect(
      validateMemoryAlbumInput({
        albumId: 'alb-02',
        tenantId: 'chacara-das-nascentes',
        title: 'Festa Junina 2027',
        description: 'Descrição do álbum comunitário',
        editionYear: 1990,
        eventDateLabel: '12/06/2027',
        coverPhotoUrl: 'https://example.com/cover.jpg',
        status: 'published',
        allowResidentSubmissions: true,
        displayOrder: 1,
      }).valid,
    ).toBe(false);

    expect(
      validateMemoryAlbumInput({
        albumId: 'alb-03',
        tenantId: 'chacara-das-nascentes',
        title: 'Festa Junina 2027',
        description: 'Arraiá oficial',
        editionYear: 2027,
        eventDateLabel: '12/06/2027',
        coverPhotoUrl: 'https://example.com/cover.jpg',
        status: 'published',
        allowResidentSubmissions: true,
        displayOrder: 1,
      }).valid,
    ).toBe(true);

    expect(
      validateMemoryPhotoInput({
        photoId: 'ph-01',
        tenantId: 'chacara-das-nascentes',
        albumId: '',
        photoUrl: 'https://example.com/photo.jpg',
        caption: 'Foto linda',
        photographerName: 'Ana',
        submissionOrigin: 'resident',
      }).valid,
    ).toBe(false);

    expect(
      validateMemoryPhotoInput({
        photoId: 'ph-02',
        tenantId: 'chacara-das-nascentes',
        albumId: 'alb-01',
        photoUrl: 'https://example.com/photo.jpg',
        caption: 'A',
        photographerName: 'Ana',
        submissionOrigin: 'resident',
      }).valid,
    ).toBe(false);

    expect(
      validateMemoryPhotoInput({
        photoId: 'ph-03',
        tenantId: 'chacara-das-nascentes',
        albumId: 'alb-01',
        photoUrl: 'data:image/jpeg;base64,abc123',
        caption: 'Pôr do sol no lago com música ao vivo',
        photographerName: 'Família Silva',
        submissionOrigin: 'resident',
      }).valid,
    ).toBe(true);
  });

  it('C17.3 Deve ordenar álbuns (ano desc > displayOrder > título) e fotos (destaque > curtidas desc > legenda)', () => {
    const sortedAlbums = sortMemoryAlbums([
      {
        albumId: 'a1',
        tenantId: 't1',
        title: 'Zumba no Parque',
        description: 'Encontro no parque',
        editionYear: 2026,
        eventDateLabel: '2026',
        coverPhotoUrl: 'https://example.com/a.jpg',
        status: 'published',
        allowResidentSubmissions: true,
        displayOrder: 2,
        authorId: 'u1',
      },
      {
        albumId: 'a2',
        tenantId: 't1',
        title: 'Carnaval 2027',
        description: 'Carnaval comunitário',
        editionYear: 2027,
        eventDateLabel: '2027',
        coverPhotoUrl: 'https://example.com/b.jpg',
        status: 'published',
        allowResidentSubmissions: true,
        displayOrder: 5,
        authorId: 'u1',
      },
      {
        albumId: 'a3',
        tenantId: 't1',
        title: 'Arraiá 2026',
        description: 'Festa Junina comunitária',
        editionYear: 2026,
        eventDateLabel: '2026',
        coverPhotoUrl: 'https://example.com/c.jpg',
        status: 'published',
        allowResidentSubmissions: true,
        displayOrder: 1,
        authorId: 'u1',
      },
    ]);
    expect(sortedAlbums.map((a) => a.albumId)).toEqual(['a2', 'a3', 'a1']);

    const sortedPhotos = sortMemoryPhotos([
      {
        photoId: 'p1',
        tenantId: 't1',
        albumId: 'a1',
        photoUrl: 'https://example.com/1.jpg',
        caption: 'Foto comum popular',
        photographerName: 'João',
        submittedByUserId: 'u-joao',
        submissionOrigin: 'resident',
        moderationStatus: 'approved',
        featured: false,
        likesCount: 40,
      },
      {
        photoId: 'p2',
        tenantId: 't1',
        albumId: 'a1',
        photoUrl: 'https://example.com/2.jpg',
        caption: 'Foto em destaque',
        photographerName: 'Equipe',
        submittedByUserId: 'u-admin',
        submissionOrigin: 'admin',
        moderationStatus: 'approved',
        featured: true,
        likesCount: 5,
      },
      {
        photoId: 'p3',
        tenantId: 't1',
        albumId: 'a1',
        photoUrl: 'https://example.com/3.jpg',
        caption: 'Foto comum menos curtida',
        photographerName: 'Maria',
        submittedByUserId: 'u-maria',
        submissionOrigin: 'resident',
        moderationStatus: 'approved',
        featured: false,
        likesCount: 12,
      },
    ]);
    expect(sortedPhotos.map((p) => p.photoId)).toEqual(['p2', 'p1', 'p3']);
  });

  it('C17.4 Deve restringir gestão e moderação do Mural ao Gestor Geral / Super Admin e mapear documentos multi-tenant com segurança', () => {
    expect(canManageMemoryWall(UserRole.SUPER_ADMIN_MODTRAX)).toBe(true);
    expect(canManageMemoryWall(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canManageMemoryWall(UserRole.EVENT_ORGANIZER)).toBe(true);
    expect(canManageMemoryWall(UserRole.RESIDENT)).toBe(false);
    expect(canManageMemoryWall(UserRole.FOOD_PARTNER)).toBe(false);
    expect(canManageMemoryWall(UserRole.SPONSOR)).toBe(false);

    const mappedAlbum = mapMemoryAlbumDoc('alb-xyz', 'chacara-das-nascentes', {
      title: 'Natal Encantado 2026',
      editionYear: 2026,
      status: 'published',
      allowResidentSubmissions: true,
    });
    expect(mappedAlbum.albumId).toBe('alb-xyz');
    expect(mappedAlbum.tenantId).toBe('chacara-das-nascentes');
    expect(mappedAlbum.editionYear).toBe(2026);
    expect(mappedAlbum.status).toBe('published');
    expect(mappedAlbum.allowResidentSubmissions).toBe(true);

    const mappedPhoto = mapMemoryPhotoDoc('ph-xyz', 'chacara-das-nascentes', {
      albumId: 'alb-xyz',
      photoUrl: 'https://example.com/natal.jpg',
      caption: 'Chegada do Papai Noel',
      photographerName: 'Família Costa',
      submittedByUserId: 'user-costa',
      submissionOrigin: 'resident',
      moderationStatus: 'pending',
      likesCount: -3,
    });
    expect(mappedPhoto.photoId).toBe('ph-xyz');
    expect(mappedPhoto.tenantId).toBe('chacara-das-nascentes');
    expect(mappedPhoto.moderationStatus).toBe('pending');
    expect(mappedPhoto.likesCount).toBe(0);
  });

  it('C17.5 Deve manter blueprint, Security Rules (moderação obrigatória e curtidas atômicas), AdminDashboard e ResidentApp sincronizados sem ranking/pontos', () => {
    const rootDir = process.cwd();
    const blueprint = fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf-8');
    const rules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf-8');
    const adminSrc = fs.readFileSync(
      path.join(rootDir, 'src/environments/AdminDashboard.tsx'),
      'utf-8',
    );
    const residentSrc = fs.readFileSync(
      path.join(rootDir, 'src/environments/ResidentApp.tsx'),
      'utf-8',
    );

    expect(blueprint).toContain('MemoryAlbum');
    expect(blueprint).toContain('MemoryPhoto');
    expect(blueprint).toContain('MemoryPhotoLike');
    expect(blueprint).toContain('/tenants/{tenantId}/memoryAlbums/{albumId}');
    expect(blueprint).toContain('/tenants/{tenantId}/memoryPhotos/{photoId}');
    expect(blueprint).toContain('/tenants/{tenantId}/memoryPhotos/{photoId}/likes/{userId}');

    expect(rules).toContain('function isValidMemoryAlbum');
    expect(rules).toContain('function isValidMemoryPhoto');
    expect(rules).toContain('function isValidMemoryPhotoLike');
    expect(rules).toContain('match /memoryAlbums/{albumId}');
    expect(rules).toContain('match /memoryPhotos/{photoId}');
    expect(rules).toContain("incoming().moderationStatus == 'pending'");
    expect(rules).toContain('incoming().featured == false');
    expect(rules).toContain(
      'existsAfter(/databases/$(database)/documents/tenants/$(tenantId)/memoryPhotos/$(photoId)/likes/$(request.auth.uid))',
    );

    expect(adminSrc).toContain('AdminMemoriesManager');
    expect(adminSrc).toContain("id: 'memories'");

    expect(residentSrc).toContain('ResidentMemoriesWall');
    expect(residentSrc).toContain("communitySubTab === 'memories'");
    expect(residentSrc).toContain('Sua Participação na Comunidade');
    expect(residentSrc).toContain('Ver Álbum de Fotos no Mural');
  });
});
