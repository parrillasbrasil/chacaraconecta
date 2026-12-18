/**
 * CHÁCARA CONECTA — AUDITORIA DOS VOTOS NO PAINEL ADMIN
 *
 * A gestão vê quem votou, quando e o que escolheu em cada enquete/concurso,
 * com alertas de padrão suspeito, conferência da contagem, planilha e uma
 * simulação do resultado sem os votos escolhidos (nada é apagado).
 * Para os moradores o voto continua secreto.
 */

import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Loader2, ShieldCheck, Star } from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { ApprovalStatus, type CommunityPoll } from '../../domain/models';
import { listPollVotesForAdmin } from '../../services/communityEngageService';
import { listTenantResidentsForAdmin } from '../../services/residentService';
import {
  AUDIT_FLAG_LABELS,
  asPicks,
  asRatings,
  auditPollVotes,
  auditToCsv,
  tallyFromVotes,
  type AuditFlag,
  type AuditVote,
  type AuditVoter,
} from '../../../shared/pollAudit';
import { PollContestResults } from '../polls/PollContestParts';

function toMs(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    const fn = (value as { toMillis?: () => number }).toMillis;
    if (typeof fn === 'function') return fn.call(value);
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

const fmt = (ms: number) =>
  new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

const FLAG_STYLE: Record<AuditFlag, string> = {
  not_member: 'bg-red-100 text-red-800 border-red-200',
  new_account: 'bg-amber-100 text-amber-900 border-amber-200',
  same_lot: 'bg-sky-100 text-sky-900 border-sky-200',
  only_one: 'bg-red-100 text-red-800 border-red-200',
  identical: 'bg-amber-100 text-amber-900 border-amber-200',
  burst: 'bg-amber-100 text-amber-900 border-amber-200',
};

export const AdminPollVoteAudit: React.FC<{ poll: CommunityPoll }> = ({ poll }) => {
  const { activeTenant } = useTenant();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [votes, setVotes] = useState<AuditVote[] | null>(null);
  const [voters, setVoters] = useState<AuditVoter[]>([]);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [flagFilter, setFlagFilter] = useState<AuditFlag | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());

  const load = async () => {
    if (!activeTenant) return;
    setLoading(true);
    setError(null);
    try {
      const [v, dir] = await Promise.all([
        listPollVotesForAdmin(activeTenant.tenantId, poll.pollId),
        listTenantResidentsForAdmin(activeTenant.tenantId),
      ]);
      setVotes(v);
      setVoters(
        dir.map((d) => ({
          userId: d.membership.userId,
          name: d.privateInfo?.fullName || d.membership.displayName || 'Morador',
          lot: d.privateInfo?.houseNumber || '',
          approved: d.membership.status === ApprovalStatus.APPROVED,
          joinedAtMs: toMs(d.membership.createdAt) ?? toMs(d.privateInfo?.createdAt),
        })),
      );
      setExcluded(new Set());
    } catch {
      setError('Não foi possível carregar os votos. Só o administrador da comunidade pode ver a auditoria.');
    } finally {
      setLoading(false);
    }
  };

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next && votes === null && !loading) void load();
  };

  const report = useMemo(
    () => (votes ? auditPollVotes(poll, votes, voters) : null),
    [poll, votes, voters],
  );

  const flagCounts = useMemo(() => {
    const c: Partial<Record<AuditFlag, number>> = {};
    for (const r of report?.rows || []) for (const f of r.flags) c[f] = (c[f] || 0) + 1;
    return c;
  }, [report]);

  const simulated = useMemo(() => {
    if (!report || !votes || excluded.size === 0) return null;
    return tallyFromVotes(poll, votes, report.mode, excluded);
  }, [poll, votes, report, excluded]);

  const labelOf = (id?: string | null) => poll.options.find((o) => o.optionId === id)?.label || '—';
  const criteria = poll.criteria || [];

  const downloadCsv = () => {
    if (!report) return;
    const blob = new Blob([auditToCsv(poll, report, fmt)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `votos-${poll.pollId}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const toggleExcluded = (uid: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });

  const visibleRows = (report?.rows || []).filter((r) => {
    if (flagFilter) return r.flags.includes(flagFilter);
    if (onlyFlagged) return r.flags.length > 0;
    return true;
  });

  return (
    <div className="rounded-2xl border border-[#0B3B5A]/15 bg-[#F8FBFB]">
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={open}
        className="w-full min-h-[44px] px-3 flex items-center justify-between gap-2 text-xs font-semibold text-[#0B3B5A] cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-[#2F7D24]" />
          Auditoria dos votos (quem votou e como)
        </span>
        <span className="text-[#16232D]/50">{open ? 'Fechar' : 'Abrir'}</span>
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-3 text-xs">
          {loading && (
            <div className="inline-flex items-center gap-2 text-[#16232D]/70">
              <Loader2 className="w-4 h-4 animate-spin" /> Carregando votos…
            </div>
          )}
          {error && <p className="text-red-700">{error}</p>}

          {report && !loading && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[#0B3B5A]">{report.rows.length} votos</span>
                <span className={report.flaggedCount > 0 ? 'text-amber-800 font-semibold' : 'text-[#2F7D24]'}>
                  · {report.flaggedCount} com alerta
                </span>
                <span
                  className={`inline-flex items-center gap-1 ${report.integrity.ok ? 'text-[#2F7D24]' : 'text-red-700 font-semibold'}`}
                >
                  {report.integrity.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                  {report.integrity.ok ? 'Contagem confere com as cédulas' : 'Contagem NÃO confere'}
                </span>
                <div className="ml-auto flex gap-2">
                  <button
                    type="button"
                    onClick={() => void load()}
                    className="min-h-[36px] px-3 rounded-lg border border-[#0B3B5A]/20 text-[#0B3B5A] font-semibold cursor-pointer"
                  >
                    Atualizar
                  </button>
                  <button
                    type="button"
                    onClick={downloadCsv}
                    disabled={report.rows.length === 0}
                    className="min-h-[36px] px-3 rounded-lg bg-[#0B3B5A] text-white font-semibold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Planilha
                  </button>
                </div>
              </div>

              {!report.integrity.ok && (
                <ul className="rounded-xl bg-red-50 border border-red-200 p-2 space-y-0.5 text-red-800">
                  {report.integrity.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}

              {report.flaggedCount > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#0B3B5A]">Alertas (toque para filtrar)</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(AUDIT_FLAG_LABELS) as AuditFlag[])
                      .filter((f) => flagCounts[f])
                      .map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFlagFilter(flagFilter === f ? null : f)}
                          aria-pressed={flagFilter === f}
                          className={`min-h-[32px] px-2.5 rounded-full border cursor-pointer ${FLAG_STYLE[f]} ${flagFilter === f ? 'ring-2 ring-[#0B3B5A]' : ''}`}
                        >
                          {AUDIT_FLAG_LABELS[f]} · {flagCounts[f]}
                        </button>
                      ))}
                  </div>
                  <p className="text-[11px] text-[#16232D]/55">
                    Alerta é só um sinal para conferir — por exemplo, família do mesmo lote pode votar normalmente.
                  </p>
                </div>
              )}

              {report.lotGroups.length > 0 && (
                <details>
                  <summary className="cursor-pointer font-semibold text-[#0B3B5A]">
                    Lotes com mais de um voto ({report.lotGroups.length})
                  </summary>
                  <ul className="mt-1.5 space-y-1">
                    {report.lotGroups.map((g) => (
                      <li key={g.lot} className="text-[#16232D]/80">
                        <strong>{g.lot}</strong>: {g.userIds.length} votos —{' '}
                        {g.userIds.map((u) => voters.find((v) => v.userId === u)?.name || 'conta não encontrada').join(', ')}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyFlagged}
                    onChange={(e) => {
                      setOnlyFlagged(e.target.checked);
                      setFlagFilter(null);
                    }}
                  />
                  Mostrar só votos com alerta
                </label>
                {report.flaggedCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setExcluded(new Set(report.rows.filter((r) => r.flags.length > 0).map((r) => r.vote.userId)))
                    }
                    className="min-h-[32px] px-2.5 rounded-lg border border-[#0B3B5A]/20 text-[#0B3B5A] font-semibold cursor-pointer"
                  >
                    Simular sem os votos com alerta
                  </button>
                )}
                {excluded.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setExcluded(new Set())}
                    className="min-h-[32px] px-2.5 rounded-lg text-[#0B3B5A] underline cursor-pointer"
                  >
                    Limpar simulação
                  </button>
                )}
              </div>

              {report.rows.length === 0 && <p className="text-[#16232D]/60">Ainda não há votos.</p>}

              <ul className="space-y-2">
                {visibleRows.map((row) => {
                  const uid = row.vote.userId;
                  return (
                    <li
                      key={uid}
                      className={`rounded-xl border p-2.5 bg-white space-y-1.5 ${row.flags.length > 0 ? 'border-amber-300' : 'border-[#0B3B5A]/10'} ${excluded.has(uid) ? 'opacity-50' : ''}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-[#0B3B5A]">
                            {row.voter?.name || 'Conta não encontrada na comunidade'}
                          </div>
                          <div className="text-[#16232D]/60">
                            {row.voter?.lot || 'Sem lote'}
                            {row.vote.createdAtMs != null && <> · votou em {fmt(row.vote.createdAtMs)}</>}
                            {row.voter?.joinedAtMs != null && <> · conta desde {fmt(row.voter.joinedAtMs)}</>}
                          </div>
                        </div>
                        <label className="inline-flex items-center gap-1 text-[#16232D]/70 cursor-pointer">
                          <input type="checkbox" checked={excluded.has(uid)} onChange={() => toggleExcluded(uid)} />
                          Desconsiderar na simulação
                        </label>
                      </div>

                      {row.flags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {row.flags.map((f) => (
                            <span key={f} className={`px-2 py-0.5 rounded-full border text-[11px] ${FLAG_STYLE[f]}`}>
                              {AUDIT_FLAG_LABELS[f]}
                              {f === 'identical' && row.identicalGroup ? ` (grupo ${row.identicalGroup})` : ''}
                            </span>
                          ))}
                        </div>
                      )}

                      {report.mode === 'contest_stars' ? (
                        <details>
                          <summary className="cursor-pointer text-[#0B3B5A]">
                            Preferido: <strong>{row.topOptionId ? labelOf(row.topOptionId) : 'empate'}</strong> · ver notas
                          </summary>
                          <div className="mt-1.5 overflow-x-auto">
                            <table className="text-[11px] min-w-full">
                              <thead>
                                <tr className="text-left text-[#16232D]/60">
                                  <th className="pr-3 font-medium">Participante</th>
                                  {criteria.map((c) => (
                                    <th key={c.criterionId} className="pr-3 font-medium">{c.label}</th>
                                  ))}
                                  <th className="font-medium">Média</th>
                                </tr>
                              </thead>
                              <tbody>
                                {poll.options.map((o) => {
                                  const r = asRatings(row.vote);
                                  return (
                                    <tr key={o.optionId} className={o.optionId === row.topOptionId ? 'font-semibold text-[#0B3B5A]' : ''}>
                                      <td className="pr-3 py-0.5">{o.label}</td>
                                      {criteria.map((c) => (
                                        <td key={c.criterionId} className="pr-3 font-mono">
                                          {r[c.criterionId]?.[o.optionId] ?? '—'}
                                        </td>
                                      ))}
                                      <td className="font-mono inline-flex items-center gap-0.5">
                                        {(row.averages?.[o.optionId] ?? 0).toLocaleString('pt-BR')}
                                        <Star className="w-3 h-3 text-[#C99A2E]" />
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </details>
                      ) : report.mode === 'contest_pick' ? (
                        <ul className="text-[#16232D]/80">
                          {criteria.map((c) => (
                            <li key={c.criterionId}>
                              {c.label}: <strong>{labelOf(asPicks(row.vote)[c.criterionId])}</strong>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="text-[#16232D]/80">
                          Votou em: <strong>{labelOf(row.vote.optionId)}</strong>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              {simulated && (
                <div className="rounded-xl border-2 border-dashed border-[#0B3B5A]/30 p-3 space-y-2 bg-white">
                  <div className="font-semibold text-[#0B3B5A]">
                    Simulação: resultado sem {excluded.size} {excluded.size === 1 ? 'voto' : 'votos'}
                  </div>
                  {poll.kind === 'contest' ? (
                    <PollContestResults
                      options={simulated}
                      criteria={criteria}
                      totalVoters={report.rows.length - excluded.size}
                      stars={report.mode === 'contest_stars'}
                    />
                  ) : (
                    <ul className="space-y-0.5">
                      {[...simulated]
                        .sort((a, b) => b.votes - a.votes)
                        .map((o) => (
                          <li key={o.optionId} className="flex justify-between">
                            <span>{o.label}</span>
                            <span className="font-mono">{o.votes}</span>
                          </li>
                        ))}
                    </ul>
                  )}
                  <p className="text-[11px] text-[#16232D]/55">
                    É só uma simulação: nenhum voto foi apagado e o resultado oficial não mudou.
                  </p>
                </div>
              )}

              <p className="text-[11px] text-[#16232D]/50">
                Só a gestão vê esta auditoria. Para os moradores o voto continua secreto.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
};
