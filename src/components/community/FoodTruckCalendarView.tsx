/**
 * CHÁCARA CONECTA — CALENDÁRIO DE FOOD TRUCKS NO BAIRRO (CICLO C08)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Exibe o calendário mensal interativo e a agenda cronológica de Food Trucks
 * confirmados no bairro. Quando `editable` está ativo (Gestor geral ou Gestor agenda trucks),
 * permite agendar, editar, cancelar e remover datas diretamente.
 */

import { FoodTruckLogo } from '../ui/DesignSystem';
import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Instagram,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Truck,
  X,
  ClipboardPaste,
} from 'lucide-react';
import {
  FoodPartner,
  FoodTruckSchedule,
  ROLE_LABELS,
} from '../../domain/models';
import { useTenant } from '../../context/TenantContext';
import { FoodScheduleImportModal } from '../admin/FoodScheduleImportModal';

const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDatePtBr(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatWeekdayAndDatePt(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
  const wd = WEEKDAYS_PT[dateObj.getDay()] || '';
  return `${wd}, ${pad2(parts[2])}/${pad2(parts[1])}/${parts[0]}`;
}

function parseMonthStart(isoDate: string): { year: number; month: number } {
  const parts = isoDate.split('-').map(Number);
  if (parts.length === 3 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
    return { year: parts[0], month: parts[1] - 1 };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

interface ScheduleFormState {
  scheduleId: string;
  partnerId: string;
  partnerName: string;
  date: string;
  timeRange: string;
  location: string;
  highlightDish: string;
  notes: string;
  status: 'confirmed' | 'cancelled';
}

interface FoodTruckCalendarViewProps {
  editable?: boolean;
  onSelectPartner?: (partner: FoodPartner) => void;
}

export const FoodTruckCalendarView: React.FC<FoodTruckCalendarViewProps> = ({
  editable = false,
  onSelectPartner,
}) => {
  const {
    activeTenant,
    activeRole,
    foodPartners,
    adminFoodPartners,
    foodSchedules,
    refreshFoodSchedules,
    saveFoodTruckSchedule,
    removeFoodTruckSchedule,
  } = useTenant();

  const partnerPool = editable ? adminFoodPartners : foodPartners;

  const sortedSchedules = useMemo(() => {
    return [...foodSchedules].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.timeRange.localeCompare(b.timeRange);
    });
  }, [foodSchedules]);

  const initialAnchorDate = sortedSchedules[0]?.date || '2026-12-11';
  const initialMonth = parseMonthStart(initialAnchorDate);

  const [viewYear, setViewYear] = useState<number>(initialMonth.year);
  const [viewMonth, setViewMonth] = useState<number>(initialMonth.month);
  const [selectedDate, setSelectedDate] = useState<string>(initialAnchorDate);

  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ScheduleFormState>({
    scheduleId: '',
    partnerId: partnerPool[0]?.partnerId || '',
    partnerName: partnerPool[0]?.name || '',
    date: initialAnchorDate,
    timeRange: '18h00 às 22h30',
    location: 'Entrada do Chácara',
    highlightDish: '',
    notes: '',
    status: 'confirmed',
  });

  const schedulesByDate = useMemo(() => {
    const map: Record<string, FoodTruckSchedule[]> = {};
    for (const item of sortedSchedules) {
      if (!map[item.date]) map[item.date] = [];
      map[item.date].push(item);
    }
    return map;
  }, [sortedSchedules]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const startWeekday = firstDay.getDay();
    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < startWeekday; i += 1) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({
        iso: `${viewYear}-${pad2(viewMonth + 1)}-${pad2(d)}`,
        day: d,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const selectedDaySchedules = schedulesByDate[selectedDate] || [];
  const confirmedUpcoming = sortedSchedules.filter((s) => s.status === 'confirmed');
  const monthPrefix = `${viewYear}-${pad2(viewMonth + 1)}-`;
  const monthConfirmedCount = confirmedUpcoming.filter((s) => s.date.startsWith(monthPrefix)).length;

  const findPartner = (partnerId: string): FoodPartner | undefined =>
    partnerPool.find((p) => p.partnerId === partnerId) ||
    foodPartners.find((p) => p.partnerId === partnerId);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const openCreateModal = (presetDate?: string) => {
    const firstPartner = partnerPool[0];
    setEditingId(null);
    setForm({
      scheduleId: `fts-${Date.now()}`,
      partnerId: firstPartner?.partnerId || 'truck-avulso',
      partnerName: firstPartner?.name || '',
      date: presetDate || selectedDate || '2026-12-18',
      timeRange: firstPartner?.hours?.replace(/^Hoje\s*·\s*/i, '') || '18h00 às 22h30',
      location: 'Entrada do Chácara',
      highlightDish: '',
      notes: '',
      status: 'confirmed',
    });
    setModalOpen(true);
    setBanner(null);
  };

  const openEditModal = (item: FoodTruckSchedule) => {
    setEditingId(item.scheduleId);
    setForm({
      scheduleId: item.scheduleId,
      partnerId: item.partnerId,
      partnerName: item.partnerName,
      date: item.date,
      timeRange: item.timeRange,
      location: item.location,
      highlightDish: item.highlightDish || '',
      notes: item.notes || '',
      status: item.status,
    });
    setModalOpen(true);
    setBanner(null);
  };

  const handlePartnerSelect = (partnerId: string) => {
    const found = findPartner(partnerId);
    setForm((prev) => ({
      ...prev,
      partnerId,
      partnerName: found ? found.name : prev.partnerName,
      timeRange: found?.hours ? found.hours.replace(/^Hoje\s*·\s*/i, '') : prev.timeRange,
    }));
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const res = await saveFoodTruckSchedule({
        tenantId: activeTenant.tenantId,
        ...form,
      });
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setSelectedDate(form.date);
        const parsed = parseMonthStart(form.date);
        setViewYear(parsed.year);
        setViewMonth(parsed.month);
        setModalOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCancel = async (item: FoodTruckSchedule) => {
    setBanner(null);
    const nextStatus = item.status === 'confirmed' ? 'cancelled' : 'confirmed';
    const res = await saveFoodTruckSchedule({
      tenantId: activeTenant.tenantId,
      scheduleId: item.scheduleId,
      partnerId: item.partnerId,
      partnerName: item.partnerName,
      date: item.date,
      timeRange: item.timeRange,
      location: item.location,
      highlightDish: item.highlightDish,
      notes: item.notes,
      status: nextStatus,
    });
    setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const handleDelete = async (item: FoodTruckSchedule) => {
    setBanner(null);
    const res = await removeFoodTruckSchedule(item.scheduleId, item.isDemoData);
    setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
    setConfirmDeleteId(null);
  };

  const handleSync = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      await refreshFoodSchedules();
      setBanner({
        type: 'success',
        message: 'Calendário de Food Trucks atualizado.',
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Ações de Gestão */}
      <div className="rounded-3xl bg-[#0B3B5A] text-[#F1F6F6] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs text-[#8BC34A] font-semibold">
            <Truck className="w-4 h-4" />
            <span>Agenda Oficial de Food Trucks · {activeTenant.name}</span>
          </div>
          <h2 className="font-editorial text-xl sm:text-2xl font-semibold">
            Calendário de Food Trucks no Bairro
          </h2>
          <p className="text-xs text-[#F1F6F6]/80 max-w-xl">
            Confira em quais dias cada food truck estaciona na Praça do Coreto e nas áreas de convivência. Toque em uma data marcada no calendário para ver horário, local e especialidade do dia.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2 text-right">
            <div className="text-[10px] uppercase tracking-wider text-[#8BC34A]">
              Visitas no mês
            </div>
            <div className="font-mono text-lg font-semibold tabular-nums">
              {monthConfirmedCount} confirmada(s)
            </div>
          </div>

          {editable && (
            <>
              <button
                type="button"
                onClick={() => void handleSync()}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/10 border border-white/20 text-xs font-semibold text-[#F1F6F6] hover:bg-white/20 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>Sincronizar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBanner(null);
                  setImportOpen(true);
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/10 border border-white/20 text-xs font-semibold text-[#F1F6F6] hover:bg-white/20 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Colar agenda</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateModal(selectedDate)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-xs font-semibold hover:bg-[#9DD05E] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Agendar Food Truck</span>
              </button>
            </>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
            banner.type === 'success'
              ? 'bg-[#0B3B5A]/10 border-[#0B3B5A]/25 text-[#0B3B5A]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {/* Grid Principal: Calendário Mensal + Detalhe do Dia Selecionado */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Calendário Mensal */}
        <div className="lg:col-span-7 rounded-3xl bg-white border border-[#0B3B5A]/10 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
                {MONTHS_PT[viewMonth]} de {viewYear}
              </h3>
              <p className="text-[11px] text-[#16232D]/65">
                Dias destacados em verde possuem Food Truck confirmado
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Mês anterior"
                className="w-9 h-9 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] hover:bg-[#E1ECEC] flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Próximo mês"
                className="w-9 h-9 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] hover:bg-[#E1ECEC] flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center">
            {WEEKDAYS_PT.map((wd) => (
              <div
                key={wd}
                className="text-[11px] font-semibold text-[#16232D]/55 py-1.5 uppercase tracking-wide"
              >
                {wd}
              </div>
            ))}

            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="h-14 sm:h-16 rounded-xl" />;
              }

              const dayItems = schedulesByDate[cell.iso] || [];
              const confirmedCount = dayItems.filter((i) => i.status === 'confirmed').length;
              const isSelected = selectedDate === cell.iso;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDate(cell.iso)}
                  className={`h-14 sm:h-16 rounded-xl p-1.5 border flex flex-col items-center justify-between transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#0B3B5A] border-[#0B3B5A] text-[#F1F6F6] shadow-sm'
                      : confirmedCount > 0
                        ? 'bg-[#2F7D24]/12 border-[#2F7D24]/35 text-[#0B3B5A] hover:bg-[#2F7D24]/20'
                        : 'bg-[#F1F6F6]/60 border-transparent text-[#16232D]/75 hover:border-[#0B3B5A]/20'
                  }`}
                >
                  <span className="font-mono text-xs font-semibold tabular-nums">
                    {cell.day}
                  </span>
                  {confirmedCount > 0 ? (
                    <span
                      className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                        isSelected
                          ? 'bg-[#8BC34A] text-[#0B3B5A]'
                          : 'bg-[#0B3B5A] text-[#F1F6F6]'
                      }`}
                    >
                      <Truck className="w-2.5 h-2.5" />
                      <span>{confirmedCount}</span>
                    </span>
                  ) : dayItems.length > 0 ? (
                    <span className="text-[9px] font-medium text-red-700">Canc.</span>
                  ) : (
                    <span className="h-3" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Detalhe da Data Selecionada */}
        <div className="lg:col-span-5 rounded-3xl bg-white border border-[#0B3B5A]/10 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-[#0B3B5A]/10 pb-3">
            <div>
              <div className="text-[11px] font-semibold text-[#2F7D24] uppercase tracking-wider">
                Programação da Data
              </div>
              <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
                {formatWeekdayAndDatePt(selectedDate)}
              </h3>
            </div>
            {editable && (
              <button
                type="button"
                onClick={() => openCreateModal(selectedDate)}
                className="px-3 py-1.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold hover:bg-[#E1ECEC] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#2F7D24]" />
                <span>Agendar neste dia</span>
              </button>
            )}
          </div>

          {selectedDaySchedules.length === 0 ? (
            <div className="rounded-2xl bg-[#F1F6F6]/75 p-6 text-center space-y-2">
              <CalendarIcon className="w-7 h-7 text-[#2F7D24] mx-auto opacity-80" />
              <p className="text-sm font-semibold text-[#0B3B5A]">
                Nenhum Food Truck agendado para {formatDatePtBr(selectedDate)}
              </p>
              <p className="text-xs text-[#16232D]/70">
                Selecione uma data destacada em verde no calendário ou veja a lista de próximas visitas logo abaixo.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {selectedDaySchedules.map((item) => {
                const partner = findPartner(item.partnerId);
                return (
                  <div
                    key={item.scheduleId}
                    className={`rounded-2xl border overflow-hidden ${
                      item.status === 'cancelled'
                        ? 'bg-red-50/50 border-red-200'
                        : 'bg-[#F1F6F6]/60 border-[#0B3B5A]/12'
                    }`}
                  >
                    <div className="flex gap-3 p-3.5">
                      <FoodTruckLogo
                        src={partner?.coverImage}
                        name={item.partnerName}
                        className="w-20 h-20 rounded-xl ring-1 ring-[#0B3B5A]/10"
                        initialsClassName="text-xl"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-editorial text-base font-semibold text-[#0B3B5A] leading-snug">
                            {item.partnerName}
                          </h4>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                              item.status === 'confirmed'
                                ? 'bg-[#2F7D24] text-white'
                                : 'bg-red-700 text-white'
                            }`}
                          >
                            {item.status === 'confirmed' ? 'Confirmado' : 'Cancelado'}
                          </span>
                        </div>

                        <div className="text-xs text-[#16232D]/80 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-[#2F7D24]" />
                            {item.timeRange}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-[#2F7D24]" />
                            {item.location}
                          </span>
                        </div>

                        {item.highlightDish && (
                          <div className="text-xs text-[#0B3B5A] font-medium flex items-start gap-1 pt-0.5">
                            <Sparkles className="w-3.5 h-3.5 text-[#8BC34A] shrink-0 mt-0.5" />
                            <span>Destaque: {item.highlightDish}</span>
                          </div>
                        )}
                        {item.notes && (
                          <p className="text-[11px] text-[#16232D]/70">{item.notes}</p>
                        )}
                      </div>
                    </div>

                    <div className="px-3.5 py-2.5 bg-white/80 border-t border-[#0B3B5A]/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-2">
                        {partner && onSelectPartner && (
                          <button
                            type="button"
                            onClick={() => onSelectPartner(partner)}
                            className="px-2.5 py-1 rounded-lg bg-[#0B3B5A] text-[#F1F6F6] font-semibold inline-flex items-center gap-1 hover:bg-[#134E73] cursor-pointer"
                          >
                            <BookOpen className="w-3 h-3 text-[#8BC34A]" />
                            <span>Ver Cardápio</span>
                          </button>
                        )}
                        {partner?.whatsapp && (
                          <a
                            href={`https://wa.me/${partner.whatsapp.replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-[#F1F6F6] text-[#0B3B5A] font-semibold inline-flex items-center gap-1 hover:bg-[#E1ECEC]"
                          >
                            <Phone className="w-3 h-3 text-[#2F7D24]" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                        {partner?.instagram && (
                          <span className="inline-flex items-center gap-1 text-[#16232D]/70">
                            <Instagram className="w-3 h-3 text-[#2F7D24]" />
                            {partner.instagram}
                          </span>
                        )}
                      </div>

                      {editable && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="px-2 py-1 rounded-lg bg-white border border-[#0B3B5A]/15 text-[#0B3B5A] font-semibold inline-flex items-center gap-1 hover:bg-[#F1F6F6] cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleCancel(item)}
                            className="px-2 py-1 rounded-lg bg-white border border-[#0B3B5A]/15 text-[#16232D]/80 font-semibold hover:bg-[#F1F6F6] cursor-pointer"
                          >
                            {item.status === 'confirmed' ? 'Cancelar' : 'Reativar'}
                          </button>
                          {confirmDeleteId === item.scheduleId ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDelete(item)}
                                className="px-2 py-1 rounded-lg bg-red-700 text-white font-semibold cursor-pointer"
                              >
                                Excluir
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-lg bg-white border border-[#0B3B5A]/15 cursor-pointer"
                              >
                                Não
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.scheduleId)}
                              className="p-1 rounded-lg bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
                              title="Remover agendamento"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Lista Cronológica de Próximos Food Trucks */}
      <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
              Próximos Food Trucks Confirmados ({confirmedUpcoming.length})
            </h3>
            <p className="text-xs text-[#16232D]/65">
              Clique em qualquer visita abaixo para focalizar a data no calendário acima.
            </p>
          </div>
          {editable && (
            <span className="text-[11px] font-medium text-[#2F7D24]">
              Perfil ativo: {ROLE_LABELS[activeRole]}
            </span>
          )}
        </div>

        {confirmedUpcoming.length === 0 ? (
          <div className="rounded-2xl bg-[#F1F6F6] p-6 text-center text-xs text-[#16232D]/70">
            Nenhum Food Truck agendado no momento.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {confirmedUpcoming.map((item) => {
              const partner = findPartner(item.partnerId);
              const isSelected = selectedDate === item.date;
              return (
                <button
                  key={item.scheduleId}
                  type="button"
                  onClick={() => {
                    setSelectedDate(item.date);
                    const parsed = parseMonthStart(item.date);
                    setViewYear(parsed.year);
                    setViewMonth(parsed.month);
                  }}
                  className={`text-left rounded-2xl p-4 border transition-all cursor-pointer space-y-2 ${
                    isSelected
                      ? 'bg-[#0B3B5A] text-[#F1F6F6] border-[#0B3B5A]'
                      : 'bg-[#F1F6F6]/70 text-[#16232D] border-[#0B3B5A]/10 hover:border-[#2F7D24]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span
                      className={`font-semibold ${
                        isSelected ? 'text-[#8BC34A]' : 'text-[#2F7D24]'
                      }`}
                    >
                      {formatWeekdayAndDatePt(item.date)}
                    </span>
                    <span className="opacity-75">{item.timeRange}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <FoodTruckLogo
                      src={partner?.coverImage}
                      name={item.partnerName}
                      className="w-11 h-11 rounded-xl"
                      initialsClassName="text-sm"
                    />
                    <div className="min-w-0">
                      <div
                        className={`font-editorial font-semibold text-base truncate ${
                          isSelected ? 'text-white' : 'text-[#0B3B5A]'
                        }`}
                      >
                        {item.partnerName}
                      </div>
                      <div className="text-[11px] opacity-80 truncate">{item.location}</div>
                    </div>
                  </div>
                  {item.highlightDish && (
                    <div className="text-[11px] opacity-90 line-clamp-1">
                      Destaque: {item.highlightDish}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de Agendamento / Edição */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0B3B5A]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveSchedule}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-[#0B3B5A]/15 p-6 sm:p-7 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#0B3B5A]/10 pb-3">
              <div>
                <div className="text-xs font-semibold text-[#2F7D24]">
                  Calendário de Food Trucks · {activeTenant.name}
                </div>
                <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                  {editingId ? 'Editar Visita de Food Truck' : 'Agendar Food Truck no Bairro'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] hover:bg-[#E1ECEC] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#0B3B5A] mb-1">
                  Selecionar Food Truck Cadastrado *
                </label>
                <select
                  value={form.partnerId}
                  onChange={(e) => handlePartnerSelect(e.target.value)}
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/70 px-3.5 py-2.5 text-[#0B3B5A]"
                >
                  {partnerPool.map((p) => (
                    <option key={p.partnerId} value={p.partnerId}>
                      {p.name} ({p.categoryLabel})
                    </option>
                  ))}
                  <option value="truck-avulso">Outro Food Truck convidado</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#0B3B5A] mb-1">
                  Nome exibido no calendário *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={form.partnerName}
                  onChange={(e) => setForm({ ...form, partnerName: e.target.value })}
                  placeholder="Ex.: Brasa & Mata Parrilla Truck"
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/70 px-3.5 py-2.5 text-[#16232D]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0B3B5A] mb-1">
                    Data da visita *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/70 px-3.5 py-2.5 font-mono text-[#16232D]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0B3B5A] mb-1">
                    Horário de atendimento *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={80}
                    value={form.timeRange}
                    onChange={(e) => setForm({ ...form, timeRange: e.target.value })}
                    placeholder="18h00 às 22h30"
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/70 px-3.5 py-2.5 text-[#16232D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0B3B5A] mb-1">
                    Local no bairro *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={140}
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    placeholder="Praça do Coreto"
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/70 px-3.5 py-2.5 text-[#16232D]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0B3B5A] mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({ ...form, status: e.target.value as 'confirmed' | 'cancelled' })
                    }
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/70 px-3.5 py-2.5 text-[#0B3B5A]"
                  >
                    <option value="confirmed">Confirmado</option>
                    <option value="cancelled">Cancelado</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#0B3B5A] mb-1">
                  Destaque gastronômico do dia (opcional)
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={form.highlightDish}
                  onChange={(e) => setForm({ ...form, highlightDish: e.target.value })}
                  placeholder="Ex.: Choripán na Brasa & Pizza Margherita"
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/70 px-3.5 py-2.5 text-[#16232D]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#0B3B5A] mb-1">
                  Observações (opcional)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Ex.: Aceita pedidos antecipados pelo WhatsApp."
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/70 px-3.5 py-2.5 text-[#16232D]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#0B3B5A]/10">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-[#8BC34A]" />
                <span>{saving ? 'Salvando...' : 'Salvar no Calendário'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
      {importOpen && (
        <FoodScheduleImportModal
          onClose={() => setImportOpen(false)}
          onImported={(firstDate, message) => {
            setImportOpen(false);
            setBanner({ type: 'success', message });
            if (firstDate) {
              setSelectedDate(firstDate);
              const parsed = parseMonthStart(firstDate);
              setViewYear(parsed.year);
              setViewMonth(parsed.month);
            }
          }}
        />
      )}
    </div>
  );
};
