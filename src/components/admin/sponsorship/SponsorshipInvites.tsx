/**
 * CHÁCARA CONECTA — CONVITES DE CADASTRO DE PATROCINADORES (super admin)
 * Gera link individual, compartilha pelo WhatsApp, acompanha e analisa os cadastros recebidos.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Copy, FileText, Link2, MessageCircle, Plus, RefreshCw, XCircle } from 'lucide-react';
import {
  buildSponsorInviteWhatsappText,
  SPONSOR_INVITE_STATUS_LABELS,
  type SponsorCategoryWithUsage,
  type SponsorInviteSummary,
  type SponsorSignupData,
} from '../../../../shared/sponsorship';
import { sponsorshipApi } from '../../../services/sponsorshipService';
import { Field, inputClass } from '../../sponsorship/SponsorProfileForms';
import { Badge, btnDanger, btnPrimary, btnSecondary, cardClass, ErrorBox, Spinner } from './ui';

function statusTone(i: SponsorInviteSummary): 'green' | 'amber' | 'red' | 'gray' | 'blue' {
  if (i.expired) return 'gray';
  return ({ active: 'blue', submitted: 'amber', correction_requested: 'amber', approved: 'green', rejected: 'red', revoked: 'gray' } as const)[i.status];
}

const fmtDate = (iso: string) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '—');

const LinkBox: React.FC<{ link: string; companyName: string; onClose: () => void }> = ({ link, companyName, onClose }) => {
  const [copied, setCopied] = useState(false);
  const wa = `https://wa.me/?text=${encodeURIComponent(buildSponsorInviteWhatsappText(companyName, link))}`;
  return (
    <div className={`${cardClass} border-[#2F7D24]/40 bg-[#F4FAF2] space-y-3`}>
      <p className="text-sm font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5">
        <Link2 className="w-4 h-4 text-[#2F7D24]" /> Link de convite para {companyName}
      </p>
      <p className="text-xs text-[#16232D]/70">
        Copie ou envie agora. Por segurança o link não fica guardado; se perder, use "Gerar novo link" (o anterior deixa de funcionar).
      </p>
      <input readOnly className={`${inputClass} font-mono text-xs`} value={link} onFocus={(e) => e.target.select()} />
      <div className="flex flex-wrap gap-2">
        <a href={wa} target="_blank" rel="noopener noreferrer" className={btnPrimary}>
          <MessageCircle className="w-4 h-4" /> Enviar pelo WhatsApp
        </a>
        <button
          type="button"
          className={btnSecondary}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          <Copy className="w-4 h-4" /> {copied ? 'Copiado!' : 'Copiar link'}
        </button>
        <button type="button" className={btnSecondary} onClick={onClose}>Fechar</button>
      </div>
    </div>
  );
};

const Row: React.FC<{ k: string; v?: string | number | boolean }> = ({ k, v }) => (
  <div className="py-1.5 border-b border-[#0B3B5A]/8 grid grid-cols-[140px_1fr] gap-2 text-sm">
    <span className="text-[#16232D]/60 text-xs pt-0.5">{k}</span>
    <span className="text-[#0B3B5A] break-words whitespace-pre-line">{v === true ? 'Sim' : v === false ? 'Não' : v || '—'}</span>
  </div>
);

const PrivateImage: React.FC<{ tenantId: string; inviteId: string; name: string; className: string }> = ({ tenantId, inviteId, name, className }) => {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let url = '';
    let alive = true;
    if (name.endsWith('.pdf')) return;
    sponsorshipApi.inviteFileUrl(tenantId, inviteId, name).then((u) => {
      url = u;
      if (alive) setSrc(u);
    }).catch(() => undefined);
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [tenantId, inviteId, name]);
  if (name.endsWith('.pdf')) {
    return (
      <button
        type="button"
        className={`${className} flex flex-col items-center justify-center gap-1 bg-[#F1F6F6] text-xs text-[#0B3B5A] cursor-pointer`}
        onClick={async () => window.open(await sponsorshipApi.inviteFileUrl(tenantId, inviteId, name), '_blank', 'noopener')}
      >
        <FileText className="w-6 h-6 text-[#2F7D24]" /> Abrir PDF
      </button>
    );
  }
  return src ? <img src={src} alt="" className={`${className} object-contain bg-[#F8FBFB]`} /> : <div className={`${className} bg-[#F1F6F6] animate-pulse`} />;
};

const Review: React.FC<{
  tenantId: string;
  invite: SponsorInviteSummary;
  categories: SponsorCategoryWithUsage[];
  onBack: () => void;
  onChanged: (approvedSponsorId?: string) => void;
}> = ({ tenantId, invite, categories, onBack, onChanged }) => {
  const [data, setData] = useState<SponsorSignupData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'' | 'correction' | 'reject'>('');
  const [note, setNote] = useState('');
  const [categoryId, setCategoryId] = useState(invite.categoryId);

  useEffect(() => {
    sponsorshipApi.inviteDetail(tenantId, invite.inviteId).then((r) => setData(r.draft)).catch((e: Error) => setError(e.message));
  }, [tenantId, invite.inviteId]);

  const act = async (action: 'approve' | 'reject' | 'request-correction', body: unknown) => {
    setBusy(true);
    setError('');
    try {
      const r = await sponsorshipApi.inviteAction(tenantId, invite.inviteId, action, body);
      onChanged(r.sponsorId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha.');
    } finally {
      setBusy(false);
    }
  };

  const img = (name: string, cls = 'w-full h-28 rounded-xl border border-[#0B3B5A]/10') =>
    name ? <PrivateImage key={name} tenantId={tenantId} inviteId={invite.inviteId} name={name} className={cls} /> : null;

  return (
    <div className="space-y-4">
      <button type="button" className={btnSecondary} onClick={onBack}>
        <ArrowLeft className="w-4 h-4" /> Voltar aos convites
      </button>
      <div className={cardClass}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-editorial text-xl font-semibold text-[#0B3B5A]">{data?.company.tradeName || invite.companyName}</h3>
          <Badge tone={statusTone(invite)}>{invite.expired ? 'Expirado' : SPONSOR_INVITE_STATUS_LABELS[invite.status]}</Badge>
        </div>
        <p className="text-xs text-[#16232D]/60 mt-1">
          Categoria pretendida: {invite.categoryName} · enviado em {fmtDate(invite.submittedAt)}
        </p>
      </div>
      {error && <ErrorBox text={error} />}
      {!data ? (
        error ? null : <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className={cardClass}>
              <h4 className="text-sm font-semibold text-[#0B3B5A] mb-2">Dados empresariais</h4>
              <Row k="Razão social" v={data.company.legalName} />
              <Row k={data.company.documentType === 'cpf' ? 'CPF' : 'CNPJ'} v={data.company.document} />
              <Row k="Segmento" v={data.company.segment} />
              <Row k="Inscrição estadual" v={data.company.stateRegistration} />
              <Row k="Endereço" v={[data.company.street, data.company.number, data.company.complement, data.company.district, `${data.company.city}/${data.company.state}`, data.company.zip].filter(Boolean).join(', ')} />
              <Row k="Descrição" v={data.company.description} />
              <Row k="Produtos e serviços" v={data.company.productsServices} />
            </div>
            <div className="space-y-3">
              <div className={cardClass}>
                <h4 className="text-sm font-semibold text-[#0B3B5A] mb-2">Contatos</h4>
                <Row k="Telefone" v={data.contacts.phone} />
                <Row k="WhatsApp" v={data.contacts.whatsapp} />
                <Row k="E-mail" v={data.contacts.email} />
                <Row k="Instagram" v={data.contacts.instagram} />
                <Row k="Facebook" v={data.contacts.facebook} />
                <Row k="Website" v={data.contacts.website} />
                <Row k="Horário" v={data.contacts.businessHours} />
              </div>
              <div className={cardClass}>
                <h4 className="text-sm font-semibold text-[#0B3B5A] mb-2">Representante legal (privado)</h4>
                <Row k="Nome" v={data.representative.fullName} />
                <Row k="CPF" v={data.representative.cpf} />
                <Row k="Cargo" v={data.representative.role} />
                <Row k="Telefone" v={data.representative.phone} />
                <Row k="E-mail" v={data.representative.email} />
              </div>
            </div>
          </div>
          <div className={`${cardClass} space-y-3`}>
            <h4 className="text-sm font-semibold text-[#0B3B5A]">Identidade visual (pré-visualização)</h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {data.visual.logo && <div><p className="text-[11px] mb-1">Logotipo</p>{img(data.visual.logo)}</div>}
              {data.visual.logoTransparent && <div><p className="text-[11px] mb-1">Logo transparente</p>{img(data.visual.logoTransparent)}</div>}
              {data.visual.banner && <div className="col-span-2"><p className="text-[11px] mb-1">Banner 16:9</p>{img(data.visual.banner, 'w-full aspect-video rounded-xl border border-[#0B3B5A]/10')}</div>}
            </div>
            {[...data.visual.promoImages, ...data.visual.photos, ...data.visual.otherFiles].length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {[...data.visual.promoImages, ...data.visual.photos, ...data.visual.otherFiles].map((f) => img(f, 'w-full aspect-square rounded-xl border border-[#0B3B5A]/10'))}
              </div>
            )}
            {data.visual.videoUrls.map((u) => (
              <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="block text-xs text-[#2F7D24] underline break-all">{u}</a>
            ))}
          </div>
          <div className={cardClass}>
            <h4 className="text-sm font-semibold text-[#0B3B5A] mb-2">Clube de Benefícios</h4>
            {data.benefit.participates ? (
              <>
                <Row k="Título" v={data.benefit.title} />
                <Row k="Descrição" v={data.benefit.description} />
                <Row k="Desconto" v={`${data.benefit.discountValue} (${data.benefit.discountType === 'percent' ? '%' : data.benefit.discountType === 'amount' ? 'R$' : 'outro'})`} />
                <Row k="Código" v={data.benefit.promoCode} />
                <Row k="Regras" v={data.benefit.rules} />
                <Row k="Período" v={`${data.benefit.startDate || '—'} a ${data.benefit.endDate || '—'}`} />
                <Row k="Limite" v={data.benefit.usageLimit} />
                {data.benefit.image && <div className="mt-2 max-w-xs">{img(data.benefit.image, 'w-full aspect-video rounded-xl border border-[#0B3B5A]/10')}</div>}
              </>
            ) : (
              <p className="text-sm text-[#16232D]/70">Não participa.</p>
            )}
          </div>

          {invite.status === 'submitted' && (
            <div className={`${cardClass} space-y-3`}>
              <h4 className="text-sm font-semibold text-[#0B3B5A]">Análise</h4>
              <p className="text-xs text-[#16232D]/70">
                Aprovar cria o patrocinador <strong>sem publicar</strong>. Você confere e publica depois, em Patrocinadores.
              </p>
              <Field label="Categoria da cota">
                <select className={inputClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  {categories.map((c) => (
                    <option key={c.categoryId} value={c.categoryId} disabled={c.availableSlots <= 0}>
                      {c.name} · {c.referenceYear} ({c.availableSlots} livres)
                    </option>
                  ))}
                </select>
              </Field>
              {mode ? (
                <div className="space-y-2">
                  <Field label={mode === 'correction' ? 'O que precisa ser corrigido?' : 'Motivo da recusa (interno)'}>
                    <textarea className={`${inputClass} py-2 min-h-[80px]`} value={note} onChange={(e) => setNote(e.target.value)} />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      className={mode === 'reject' ? btnDanger : btnPrimary}
                      onClick={() => act(mode === 'reject' ? 'reject' : 'request-correction', mode === 'reject' ? { reason: note } : { message: note })}
                    >
                      {mode === 'reject' ? 'Confirmar recusa' : 'Enviar pedido de correção'}
                    </button>
                    <button type="button" className={btnSecondary} onClick={() => setMode('')}>Cancelar</button>
                  </div>
                  {mode === 'correction' && (
                    <p className="text-[11px] text-[#16232D]/60">O patrocinador verá a mensagem ao abrir o mesmo link. Avise-o pelo WhatsApp.</p>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} className={btnPrimary} onClick={() => act('approve', { categoryId })}>
                    <CheckCircle2 className="w-4 h-4" /> Aprovar cadastro
                  </button>
                  <button type="button" className={btnSecondary} onClick={() => setMode('correction')}>Pedir correção</button>
                  <button type="button" className={btnDanger} onClick={() => setMode('reject')}>
                    <XCircle className="w-4 h-4" /> Recusar
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const SponsorshipInvites: React.FC<{ tenantId: string; onApproved: () => void }> = ({ tenantId, onApproved }) => {
  const [invites, setInvites] = useState<SponsorInviteSummary[] | null>(null);
  const [categories, setCategories] = useState<SponsorCategoryWithUsage[]>([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ companyName: '', categoryId: '', validityDays: 30 });
  const [creating, setCreating] = useState(false);
  const [newLink, setNewLink] = useState<{ link: string; companyName: string } | null>(null);
  const [reviewing, setReviewing] = useState<SponsorInviteSummary | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState('');
  const [filter, setFilter] = useState<'open' | 'all'>('open');

  const load = useCallback(() => {
    setError('');
    Promise.all([sponsorshipApi.listInvites(tenantId), sponsorshipApi.listCategories(tenantId), sponsorshipApi.getSettings(tenantId)])
      .then(([inv, cats, settings]) => {
        setInvites(inv);
        const active = cats.filter((c) => c.status === 'active');
        setCategories(active);
        setForm((f) => ({ ...f, categoryId: f.categoryId || active[0]?.categoryId || '', validityDays: f.companyName ? f.validityDays : settings.inviteValidityDays }));
      })
      .catch((e: Error) => setError(e.message));
  }, [tenantId]);
  useEffect(load, [load]);

  const visible = useMemo(() => {
    const list = [...(invites || [])].sort((a, b) => (b.submittedAt || b.createdAt).localeCompare(a.submittedAt || a.createdAt));
    return filter === 'all' ? list : list.filter((i) => !i.expired && ['active', 'submitted', 'correction_requested'].includes(i.status));
  }, [invites, filter]);

  if (reviewing) {
    return (
      <Review
        tenantId={tenantId}
        invite={reviewing}
        categories={categories}
        onBack={() => setReviewing(null)}
        onChanged={(sponsorId) => {
          setReviewing(null);
          load();
          if (sponsorId) onApproved();
        }}
      />
    );
  }

  const create = async () => {
    setCreating(true);
    setError('');
    try {
      const r = await sponsorshipApi.createInvite(tenantId, form);
      setNewLink({ link: r.link, companyName: r.invite.companyName });
      setForm((f) => ({ ...f, companyName: '' }));
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao criar convite.');
    } finally {
      setCreating(false);
    }
  };

  const action = async (id: string, act: 'revoke' | 'rotate', companyName: string) => {
    setError('');
    try {
      const r = await sponsorshipApi.inviteAction(tenantId, id, act);
      if (r.link) setNewLink({ link: r.link, companyName });
      setConfirmRevoke('');
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha.');
    }
  };

  return (
    <div className="space-y-4">
      {error && <ErrorBox text={error} />}
      {newLink && <LinkBox {...newLink} onClose={() => setNewLink(null)} />}

      <div className={`${cardClass} space-y-3`}>
        <h3 className="text-sm font-semibold text-[#0B3B5A]">Novo convite de cadastro</h3>
        {categories.length === 0 ? (
          <p className="text-sm text-[#16232D]/70">Cadastre as categorias e cotas antes de convidar.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_220px_120px_auto] gap-3 items-end">
            <Field label="Nome da empresa convidada">
              <input className={inputClass} value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
            </Field>
            <Field label="Categoria pretendida">
              <select className={inputClass} value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                {categories.map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>{c.name} · {c.referenceYear}</option>
                ))}
              </select>
            </Field>
            <Field label="Validade (dias)">
              <input type="number" min={1} max={180} className={inputClass} value={form.validityDays} onChange={(e) => setForm({ ...form, validityDays: Number(e.target.value) })} />
            </Field>
            <button type="button" className={btnPrimary} disabled={creating || form.companyName.trim().length < 2} onClick={create}>
              <Plus className="w-4 h-4" /> Gerar link
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <select className={`${inputClass} w-auto`} value={filter} onChange={(e) => setFilter(e.target.value as 'open' | 'all')} aria-label="Filtrar convites">
          <option value="open">Em andamento</option>
          <option value="all">Todos</option>
        </select>
        <button type="button" className={btnSecondary} onClick={load}><RefreshCw className="w-4 h-4" /> Atualizar</button>
      </div>

      {!invites ? (
        <Spinner />
      ) : visible.length === 0 ? (
        <div className={`${cardClass} text-sm text-[#16232D]/70`}>Nenhum convite {filter === 'open' ? 'em andamento' : 'ainda'}.</div>
      ) : (
        <ul className="space-y-2">
          {visible.map((i) => (
            <li key={i.inviteId} className={`${cardClass} flex flex-col sm:flex-row sm:items-center gap-3`}>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-[#0B3B5A] truncate">{i.companyName}</p>
                  <Badge tone={statusTone(i)}>{i.expired ? 'Expirado' : SPONSOR_INVITE_STATUS_LABELS[i.status]}</Badge>
                </div>
                <p className="text-xs text-[#16232D]/60">
                  {i.categoryName} · criado em {fmtDate(i.createdAt)} · válido até {fmtDate(i.expiresAt)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {i.status === 'submitted' && (
                  <button type="button" className={btnPrimary} onClick={() => setReviewing(i)}>Analisar</button>
                )}
                {['active', 'correction_requested', 'submitted'].includes(i.status) && (
                  <>
                    <button type="button" className={btnSecondary} onClick={() => action(i.inviteId, 'rotate', i.companyName)}>Gerar novo link</button>
                    {confirmRevoke === i.inviteId ? (
                      <>
                        <button type="button" className={btnDanger} onClick={() => action(i.inviteId, 'revoke', i.companyName)}>Confirmar revogação</button>
                        <button type="button" className={btnSecondary} onClick={() => setConfirmRevoke('')}>Cancelar</button>
                      </>
                    ) : (
                      <button type="button" className={btnDanger} onClick={() => setConfirmRevoke(i.inviteId)}>Revogar</button>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
