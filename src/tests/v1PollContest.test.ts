/**
 * v1.19.0 — Enquete em formato de concurso: fotos, vídeos e votação por quesitos.
 */
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  applyContestVote,
  detectVideoType,
  isValidPollMediaItem,
  pollVideoEmbedUrl,
  POLL_VIDEO_CHUNK_BYTES,
  rankContest,
  validateContestChoices,
  validateContestFields,
  type PollContestOption,
} from '../../shared/pollContest';
import { validatePollInput } from '../domain/models';
import { registerPollMediaRoutes } from '../../server/pollMedia';

const root = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

const criteria = [
  { criterionId: 'q-cria', label: 'Criatividade' },
  { criterionId: 'q-luz', label: 'Iluminação' },
];
const options: PollContestOption[] = [
  {
    optionId: 'casa-a',
    label: 'Casa A',
    votes: 0,
    media: [
      { type: 'image', url: '/uploads/polls/chacara-das-nascentes/pollimg-0123456789abcdef0123.jpg' },
      { type: 'video', url: '/uploads/poll-videos/chacara-das-nascentes/pollvid-0123456789abcdef0123.mp4' },
      { type: 'video_link', url: 'https://youtu.be/dQw4w9WgXcQ' },
    ],
  },
  { optionId: 'casa-b', label: 'Casa B', votes: 0 },
  { optionId: 'casa-c', label: 'Casa C', votes: 0 },
];

describe('Regras do concurso', () => {
  it('aceita mídia só dos endereços do sistema ou YouTube/Vimeo', () => {
    expect(isValidPollMediaItem({ type: 'image', url: 'https://evil.com/a.jpg' })).toBe(false);
    expect(isValidPollMediaItem({ type: 'video', url: '/uploads/poll-videos/x/../../etc' })).toBe(false);
    expect(isValidPollMediaItem({ type: 'video_link', url: 'http://youtu.be/dQw4w9WgXcQ' })).toBe(false);
    expect(pollVideoEmbedUrl('https://vimeo.com/123456789')).toContain('player.vimeo.com/video/123456789');
    expect(validateContestFields(options, criteria)).toBeNull();
  });

  it('limita participantes, quesitos e fotos', () => {
    expect(validateContestFields(options.slice(0, 1), criteria)).toMatch(/entre 2 e 30/);
    expect(validateContestFields(options, [])).toMatch(/quesitos/);
    const manyPhotos = Array.from({ length: 11 }, (_, i) => ({
      type: 'image' as const,
      url: `/uploads/polls/t-1/pollimg-${String(i).padStart(20, 'a')}.jpg`,
    }));
    expect(validateContestFields([{ ...options[1], media: manyPhotos }, options[2]], criteria)).toMatch(/10 fotos/);
  });

  it('exige um participante por quesito e soma corretamente', () => {
    expect(validateContestChoices({ 'q-cria': 'casa-a' }, options, criteria)).toMatch(/cada quesito/);
    expect(validateContestChoices({ 'q-cria': 'casa-a', 'q-luz': 'casa-x' }, options, criteria)).toMatch(/inválido/);
    const choices = { 'q-cria': 'casa-a', 'q-luz': 'casa-a' };
    expect(validateContestChoices(choices, options, criteria)).toBeNull();
    let tally = applyContestVote(options, choices);
    tally = applyContestVote(tally, { 'q-cria': 'casa-b', 'q-luz': 'casa-a' });
    expect(tally[0].votes).toBe(3);
    expect(tally[0].criteriaVotes).toEqual({ 'q-cria': 1, 'q-luz': 2 });
    expect(tally[0].media).toHaveLength(3); // mídia preservada
    expect(options[0].votes).toBe(0); // não altera a original
    const overall = rankContest(tally);
    expect(overall[0]).toMatchObject({ optionId: 'casa-a', position: 1 });
    const cria = rankContest(tally, 'q-cria');
    expect(cria[0].position).toBe(1);
    expect(cria[1].position).toBe(1); // empate divide a posição
  });

  it('validatePollInput: concurso aceita até 30 participantes; simples continua até 8', () => {
    const base = {
      pollId: 'poll-natal-2026',
      tenantId: 'chacara-das-nascentes',
      question: 'Casa mais decorada de Natal',
      category: 'Concurso',
      closesAt: '2026-12-24',
      status: 'open' as const,
    };
    const many = Array.from({ length: 12 }, (_, i) => ({ optionId: `casa-${i}`, label: `Casa ${i}`, votes: 0 }));
    expect(validatePollInput({ ...base, kind: 'contest', criteria, options: many }).valid).toBe(true);
    expect(validatePollInput({ ...base, options: many }).valid).toBe(false);
  });

  it('reconhece a assinatura real de MP4, MOV e WebM', () => {
    const ftyp = (brand: string) =>
      new Uint8Array([0, 0, 0, 0x20, ...Buffer.from('ftyp'), ...Buffer.from(brand), 0, 0, 0, 0]);
    expect(detectVideoType(ftyp('isom'))).toBe('mp4');
    expect(detectVideoType(ftyp('qt  '))).toBe('mov');
    expect(detectVideoType(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('webm');
    expect(detectVideoType(new Uint8Array(Buffer.from('<html>not a video')))).toBeNull();
  });
});

describe('Servidor — fotos e vídeos do concurso', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chacara-poll-media-'));
  let baseUrl = '';
  let server: ReturnType<express.Express['listen']>;
  const fakeVerify = async (token: string) => {
    if (token === 'master') return { uid: 'masterUid', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
    if (token === 'other') return { uid: 'otherUid', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
    throw new Error('Token inválido');
  };
  const tenant = 'chacara-das-nascentes';

  beforeAll(async () => {
    process.env.UPLOADS_DIR = tmpDir;
    const app = express();
    registerPollMediaRoutes(app, { projectId: 'test-project', databaseId: '(default)', verifyIdToken: fakeVerify });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => {
    server?.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const chunk = (body: Uint8Array<ArrayBuffer>, q: Record<string, string>, token = 'master') =>
    fetch(`${baseUrl}/api/v1/uploads/poll-video/chunk?${new URLSearchParams({ tenantId: tenant, ...q })}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body,
    });

  it('foto: salva em /uploads/polls com nome por hash', async () => {
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 3)]);
    const resp = await fetch(`${baseUrl}/api/v1/uploads/poll-media?tenantId=${tenant}`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg', Authorization: 'Bearer master' },
      body: new Uint8Array(jpg),
    });
    expect(resp.status).toBe(201);
    const { url } = (await resp.json()) as { url: string };
    expect(url).toMatch(/^\/uploads\/polls\/chacara-das-nascentes\/pollimg-[a-f0-9]{20}\.jpg$/);
    expect(isValidPollMediaItem({ type: 'image', url })).toBe(true);
    expect((await fetch(`${baseUrl}${url}`)).status).toBe(200);
  });

  it('vídeo: recusa sem login, arquivo falso e parte fora de ordem', async () => {
    const fake = new Uint8Array(Buffer.from('isto nao e um video de verdade'));
    expect((await chunk(fake, { uploadId: 'abcdefghijklmnop1234', index: '0', total: '1' }, '')).status).toBe(401);
    expect((await chunk(fake, { uploadId: 'abcdefghijklmnop1234', index: '0', total: '1' })).status).toBe(415);
    expect((await chunk(fake, { uploadId: 'bad id!', index: '0', total: '1' })).status).toBe(400);
    expect((await chunk(fake, { uploadId: 'zzzzzzzzzzzzzzzz9999', index: '1', total: '3' })).status).toBe(400);
    expect((await chunk(fake, { uploadId: 'abcdefghijklmnop1234', index: '0', total: '999' })).status).toBe(413);
  });

  it('vídeo em 2 partes: junta, confere assinatura e serve com Range', async () => {
    const head = Buffer.from([0, 0, 0, 0x20, ...Buffer.from('ftypisom'), 0, 0, 0, 0]);
    const part1 = Buffer.concat([head, Buffer.alloc(POLL_VIDEO_CHUNK_BYTES - head.length, 1)]);
    const part2 = Buffer.alloc(1000, 2);
    const uploadId = 'video1video1video1video1';
    const r1 = await chunk(new Uint8Array(part1), { uploadId, index: '0', total: '2' });
    expect(r1.status).toBe(202);
    // Outro usuário não consegue continuar o envio alheio
    const intruder = await chunk(new Uint8Array(part2), { uploadId, index: '1', total: '2' }, 'other');
    expect(intruder.status).toBe(409);
    // Parte repetida (nova tentativa) é aceita sem duplicar
    expect((await chunk(new Uint8Array(part1), { uploadId, index: '0', total: '2' })).status).toBe(202);
    const r2 = await chunk(new Uint8Array(part2), { uploadId, index: '1', total: '2' });
    expect(r2.status).toBe(201);
    const { url } = (await r2.json()) as { url: string };
    expect(url).toMatch(/^\/uploads\/poll-videos\/chacara-das-nascentes\/pollvid-[a-f0-9]{20}\.mp4$/);
    expect(isValidPollMediaItem({ type: 'video', url })).toBe(true);

    const full = await fetch(`${baseUrl}${url}`);
    expect(full.status).toBe(200);
    expect(full.headers.get('content-type')).toContain('video/mp4');
    expect(Number(full.headers.get('content-length'))).toBe(part1.length + part2.length);
    const ranged = await fetch(`${baseUrl}${url}`, { headers: { Range: 'bytes=0-15' } });
    expect(ranged.status).toBe(206);
    expect(Buffer.from(await ranged.arrayBuffer()).subarray(4, 8).toString()).toBe('ftyp');
    expect((await fetch(`${baseUrl}/uploads/poll-videos/${tenant}/..%2F..%2Fsecret.mp4`)).status).toBe(404);
  });
});

describe('Regras do Firestore e integração', () => {
  const rules = read('firestore.rules');
  it('enquete aceita kind/criteria e voto aceita choices', () => {
    expect(rules).toContain("data.kind in ['simple', 'contest']");
    expect(rules).toContain("data.kind == 'contest') ? 30 : 8)");
    expect(rules).toMatch(/'optionId',\s*'choices',\s*'createdAt'/);
  });
  it('servidor registra as rotas de mídia das enquetes', () => {
    expect(read('server.ts')).toContain('registerPollMediaRoutes(app');
  });
});
