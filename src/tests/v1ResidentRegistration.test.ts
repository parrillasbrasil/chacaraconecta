/**
 * CHÁCARA CONECTA — v1.4.1 — CADASTRO DE MORADORES (HOMOLOGAÇÃO EM PRODUÇÃO)
 *
 * BUG-001: lote G7 exibido como G& (estado do formulário herdado de outra conta)
 * BUG-002: "Missing or insufficient permissions" após confirmar o e-mail (ID Token desatualizado)
 * BUG-003: mensagens técnicas em inglês exibidas ao morador
 * + Regras de negócio: vários moradores por lote, nomes/telefones repetidos, UID como chave.
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { ensureVerifiedIdToken } from '../services/authSession';
import {
  extractErrorCode,
  FriendlyError,
  GENERIC_FRIENDLY_MESSAGE,
  logTechnicalError,
  redactSensitive,
  toFriendlyErrorMessage,
} from '../services/errorMessages';
import {
  LOT_LOCKED_MESSAGE,
  stripLotPrefix,
  validateLotIdentifier,
  validateResidentRegistrationInput,
} from '../domain/models';

const root = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

const baseInput = {
  tenantId: 'chacara-das-nascentes',
  userId: 'uidMorador01',
  fullName: 'Maria da Silva',
  email: 'maria@example.com',
  phone: '(51) 99999-0000',
  street: 'Chácara das Nascentes',
  houseNumber: 'Lote G7',
  photoUrl: '',
  commPush: true,
  commEmail: true,
  commWhatsapp: true,
  lgpdConsent: true,
};

function fakeUser(opts: { emailVerified: boolean; claimVerified: boolean; fail?: boolean }) {
  return {
    emailVerified: opts.emailVerified,
    getIdTokenResult: vi.fn(async () => {
      if (opts.fail) throw new Error('network');
      return { claims: { email_verified: opts.claimVerified } };
    }),
    getIdToken: vi.fn(async () => 'novo-token'),
  };
}

describe('BUG-002 — ID Token sincronizado após confirmação do e-mail', () => {
  it('força a renovação quando o e-mail está verificado mas o token ainda diz email_verified=false', async () => {
    const user = fakeUser({ emailVerified: true, claimVerified: false });
    await expect(ensureVerifiedIdToken(user)).resolves.toBe('refreshed');
    expect(user.getIdToken).toHaveBeenCalledWith(true);
  });

  it('não renova sem necessidade quando o token já está atualizado (regressão Master/Google)', async () => {
    const user = fakeUser({ emailVerified: true, claimVerified: true });
    await expect(ensureVerifiedIdToken(user)).resolves.toBe('already-fresh');
    expect(user.getIdToken).not.toHaveBeenCalled();
  });

  it('não faz nada para contas com e-mail ainda não confirmado', async () => {
    const user = fakeUser({ emailVerified: false, claimVerified: false });
    await expect(ensureVerifiedIdToken(user)).resolves.toBe('not-verified');
    expect(user.getIdTokenResult).not.toHaveBeenCalled();
    await expect(ensureVerifiedIdToken(null)).resolves.toBe('not-verified');
  });

  it('nunca lança exceção (falha de rede é registrada e o fluxo segue)', async () => {
    const onError = vi.fn();
    const user = fakeUser({ emailVerified: true, claimVerified: false, fail: true });
    await expect(ensureVerifiedIdToken(user, onError)).resolves.toBe('failed');
    expect(onError).toHaveBeenCalledOnce();
  });

  it('é aplicado no carregamento do perfil (abertura do app / "Já confirmei") e antes de gravar o cadastro', () => {
    const ctx = read('src/context/TenantContext.tsx');
    const svc = read('src/services/residentService.ts');
    expect(ctx).toContain('await ensureVerifiedIdToken(user');
    expect(svc).toContain('await ensureVerifiedIdToken(currentUser');
    // Ordem: renovação acontece antes da primeira leitura do tenant
    expect(svc.indexOf('await ensureVerifiedIdToken(currentUser')).toBeLessThan(
      svc.indexOf('tenantSnap = await getDoc(tenantRef)'),
    );
  });

  it('cadastro retomável: morador comum é sempre criado como resident + pending_approval', () => {
    const svc = read('src/services/residentService.ts');
    expect(svc).toContain(
      'const initialRole = isSuper ? UserRole.SUPER_ADMIN_MODTRAX : UserRole.RESIDENT;',
    );
    expect(svc).toContain(
      'const initialStatus = isSuper ? ApprovalStatus.APPROVED : ApprovalStatus.PENDING_APPROVAL;',
    );
    // Reenvio após interrupção atualiza apenas dados cadastrais, nunca role/status
    const updateBlock = svc.slice(svc.indexOf('batch.update(membershipRef'), svc.indexOf('// 3. Documento privado'));
    expect(updateBlock).not.toMatch(/role:|status:/);
  });
});

describe('BUG-001 — Lote preservado (G7 nunca vira G&)', () => {
  it('preserva letras e números sem qualquer substituição', () => {
    for (const lot of ['G7', 'g7', '12', 'Q3-L15', 'A 10', 'B12/3', 'Ç1']) {
      expect(validateLotIdentifier(lot)).toBeNull();
      const stored = `Lote ${stripLotPrefix(lot)}`;
      expect(stripLotPrefix(stored)).toBe(lot);
    }
    expect(stripLotPrefix('  Lote G7  ')).toBe('G7');
    expect(stripLotPrefix('lote   G7')).toBe('G7');
  });

  it('rejeita símbolos digitados por engano (ex.: Shift+7 = "&") com mensagem clara, sem trocar o caractere', () => {
    const msg = validateLotIdentifier('G&');
    expect(msg).toContain('"G&"');
    expect(msg).toContain('letras e números');
    expect(validateLotIdentifier('')).toBe('Informe o lote da residência.');
    expect(validateLotIdentifier('X'.repeat(19))).toContain('no máximo 18');
  });

  it('validação de cadastro aceita "Lote G7" e recusa "Lote G&"', () => {
    expect(validateResidentRegistrationInput(baseInput).valid).toBe(true);
    const bad = validateResidentRegistrationInput({ ...baseInput, houseNumber: 'Lote G&' });
    expect(bad.valid).toBe(false);
    expect(bad.errors.join(' ')).toContain('símbolo não permitido');
  });

  it('formulários zeram os campos ao trocar de conta e só usam o perfil do próprio UID', () => {
    for (const file of [
      'src/components/auth/AccessGate.tsx',
      'src/components/auth/ResidentAuthAndProfile.tsx',
    ]) {
      const src = read(file);
      expect(src).toContain('formOwnerUid.current !== uid');
      expect(src).toContain('residentPrivateProfile.userId === uid');
      expect(src).toContain("setLote('')");
      expect(src).toContain('autoComplete="off"');
    }
    const ctx = read('src/context/TenantContext.tsx');
    expect(ctx).toContain('prev && prev.userId !== user.uid ? null : prev');
  });

  it('não existe máscara nem tratamento de teclado que altere o lote', () => {
    for (const file of [
      'src/components/auth/AccessGate.tsx',
      'src/components/auth/ResidentAuthAndProfile.tsx',
    ]) {
      const src = read(file);
      expect(src).not.toMatch(/onKeyDown|onKeyPress|onKeyUp/);
      expect(src).toContain('if (!lotLocked) setLote(e.target.value);');
    }
  });
});

describe('Regras de negócio — lote, nome e telefone NÃO são únicos', () => {
  it('cinco moradores no mesmo lote, com nomes e telefones iguais, são todos válidos', () => {
    for (let i = 1; i <= 5; i++) {
      const r = validateResidentRegistrationInput({ ...baseInput, userId: `uidMorador0${i}` });
      expect(r.valid).toBe(true);
    }
  });

  it('nenhuma consulta de duplicidade por lote, nome ou telefone no frontend/backend', () => {
    const dirs = ['src', 'server', 'shared'];
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const rel = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(rel);
        else if (/\.(ts|tsx)$/.test(entry.name) && !rel.includes('tests')) {
          const src = fs.readFileSync(path.join(root, rel), 'utf8');
          if (/where\(\s*['"](houseNumber|phone|fullName|displayName)['"]/.test(src)) {
            offenders.push(rel);
          }
        }
      }
    };
    dirs.forEach(walk);
    expect(offenders).toEqual([]);
  });

  it('documentos de moradores usam o UID como identificador (nunca lote, nome ou telefone)', () => {
    const rules = read('firestore.rules');
    expect(rules).toContain('match /memberships/{userId}');
    expect(rules).toContain('match /residentsPrivate/{userId}');
    expect(rules).toContain('match /users/{userId}');
    expect(rules).not.toMatch(/match \/(lots|lotes|lotIndex|phoneIndex|uniqueLots)\//);
    const svc = read('src/services/residentService.ts');
    expect(svc).toContain("doc(db, 'tenants', input.tenantId, 'residentsPrivate', input.userId)");
    expect(svc).toContain("doc(db, 'tenants', input.tenantId, 'memberships', input.userId)");
  });

  it('TRAVA: morador não altera o lote após o cadastro; só a administração corrige (regras)', () => {
    const rules = read('firestore.rules');
    const start = rules.indexOf('match /residentsPrivate/{userId}');
    const priv = rules.slice(start, rules.indexOf('allow delete', start));
    // Administração: somente lote + updatedAt
    expect(priv).toContain("isTenantAdmin(tenantId) &&");
    expect(priv).toContain("affectedKeys().hasOnly(['houseNumber', 'updatedAt'])");
    // Ramo do próprio morador NÃO inclui houseNumber
    const ownerBranch = priv.slice(priv.indexOf('isOwner(userId) &&', priv.indexOf('allow update')));
    expect(ownerBranch).not.toContain("'houseNumber'");
    const mem = rules.slice(rules.indexOf('match /memberships/{userId}'));
    expect(mem.slice(0, 2500)).toContain("unchanged(['role', 'status'])");
  });

  it('TRAVA: serviço recusa troca de lote pelo morador e a tela deixa o campo somente leitura', () => {
    const svc = read('src/services/residentService.ts');
    expect(svc).toContain('if (privSnap.exists() && !isSuper)');
    expect(svc).toContain('throw new Error(LOT_LOCKED_MESSAGE)');
    expect(svc).toContain('export async function updateResidentLotByAdmin');
    for (const file of [
      'src/components/auth/AccessGate.tsx',
      'src/components/auth/ResidentAuthAndProfile.tsx',
    ]) {
      const src = read(file);
      expect(src).toContain('readOnly={lotLocked}');
      expect(src).toContain('O lote não pode ser alterado após o cadastro.');
    }
    expect(read('src/environments/AdminDashboard.tsx')).toContain('Corrigir lote');
  });

  it('TRAVA: mensagem em português chega intacta ao morador', () => {
    expect(toFriendlyErrorMessage(new Error(LOT_LOCKED_MESSAGE))).toBe(LOT_LOCKED_MESSAGE);
  });
});

describe('BUG-003 — Mensagens em português e logs sem dados pessoais', () => {
  it('traduz o erro de permissão do Firestore (código e mensagem crua)', () => {
    const coded = Object.assign(new Error('Missing or insufficient permissions.'), {
      code: 'permission-denied',
    });
    expect(toFriendlyErrorMessage(coded)).toMatch(/^Não foi possível concluir esta ação/);
    expect(toFriendlyErrorMessage(new Error('Missing or insufficient permissions.'))).not.toMatch(
      /Missing|insufficient/,
    );
    expect(extractErrorCode(new Error('Missing or insufficient permissions.'))).toBe(
      'permission-denied',
    );
  });

  it('traduz erros de autenticação e de rede', () => {
    expect(toFriendlyErrorMessage({ code: 'auth/email-already-in-use' })).toContain(
      'já possui uma conta',
    );
    expect(toFriendlyErrorMessage({ code: 'auth/network-request-failed' })).toContain('internet');
    expect(toFriendlyErrorMessage({ code: 'unavailable' })).toContain('internet');
  });

  it('nunca exibe JSON técnico nem inglês; mantém mensagens de validação em português', () => {
    expect(toFriendlyErrorMessage(new Error('{"error":"x","path":"tenants/a"}'))).toBe(
      GENERIC_FRIENDLY_MESSAGE,
    );
    expect(toFriendlyErrorMessage(new Error('Something exploded'))).toBe(GENERIC_FRIENDLY_MESSAGE);
    expect(toFriendlyErrorMessage(new Error('Informe o lote da residência.'))).toBe(
      'Informe o lote da residência.',
    );
    expect(toFriendlyErrorMessage(new FriendlyError('Mensagem pronta.', 'x', 'y'))).toBe(
      'Mensagem pronta.',
    );
  });

  it('log técnico remove e-mail, telefone e tokens', () => {
    expect(redactSensitive('falha para maria@example.com tel (51) 99999-0000')).toBe(
      'falha para [email] tel [telefone]',
    );
    expect(redactSensitive('Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.abc_DEF-123')).toBe(
      'Bearer [token]',
    );
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    logTechnicalError('teste', { code: 'permission-denied', message: 'x maria@example.com' });
    const logged = spy.mock.calls.map((c) => c.join(' ')).join(' ');
    expect(logged).toContain('permission-denied');
    expect(logged).not.toContain('maria@example.com');
    spy.mockRestore();
  });

  it('handleFirestoreError não registra e-mail e lança mensagem amigável', () => {
    const src = read('src/services/firebase.ts');
    const start = src.indexOf('export function handleFirestoreError');
    const fn = src.slice(start, src.indexOf('\n}', start));
    expect(fn).not.toMatch(/currentUser\?\.email(?!Verified)/);
    expect(fn).not.toContain('provider.email');
    expect(fn).toContain('throw new FriendlyError(');
  });
});
