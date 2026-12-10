import React, { useState, useCallback, useMemo } from 'react';
import { todayISO, toISODate, formatPekanBulan, NAMA_BULAN } from '../lib/dates';
import { getStatusTampil, LABEL_STATUS_TAMPIL } from '../lib/piket';
import {
  CalendarDays,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Moon,
  Sun,
  FileSpreadsheet,
  Printer,
  Trash2,
  Edit2,
  Clock,
  Filter,
  Repeat,
  Zap,
  Calendar,
  X,
  Check,
  Loader2,
  XCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Ustadz, PiketSchedule, AppSettings, RecurringScheduleItem } from '../types';
import {
  addPiketSchedule,
  updatePiketSchedule,
  deletePiketSchedule,
  checkWeeklyDutyConflict,
  getStartOfWeek,
  getDayIndoName,
  generateRecurringPiketSchedules,
  updateAppSettings,
} from '../lib/db';
import { DEFAULT_RECURRING_TEMPLATE } from '../lib/constants';
import { exportDataToExcel } from '../lib/excel';

interface JadwalPiketViewProps {
  schedules: PiketSchedule[];
  ustadzList: Ustadz[];
  settings: AppSettings;
  onRefresh: () => void;
  onOpenReportModal: (type: 'jadwal_mingguan' | 'jadwal_bulanan', ctx?: { date?: string; month?: string }) => void;
}

export const JadwalPiketView: React.FC<JadwalPiketViewProps> = ({
  schedules,
  ustadzList,
  settings,
  onRefresh,
  onOpenReportModal,
}) => {
  const [sessionFilter, setSessionFilter] = useState<'all' | 'night' | 'morning' | 'both'>('all');
  // Filter bulan: null = belum dipilih (otomatis bulan berjalan jika ada jadwal), 'all' = semua bulan, 'YYYY-MM' = bulan tertentu.
  const [monthFilterChoice, setMonthFilterChoice] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedSchedule, setSelectedSchedule] = useState<PiketSchedule | null>(null);

  // Status optimistis: UI langsung berubah saat diklik, lalu disinkronkan ke database.
  const [optimisticStatus, setOptimisticStatus] = useState<Record<string, PiketSchedule['status']>>({});
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const showToast = useCallback((type: 'error' | 'success', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  // Form State
  const [formUstadzId, setFormUstadzId] = useState(ustadzList[0]?.id || '');
  const [formDate, setFormDate] = useState(todayISO());
  const [formSessionType, setFormSessionType] = useState<'night' | 'morning' | 'both'>('both');
  const [formNotes, setFormNotes] = useState('');
  const [formStatus, setFormStatus] = useState<PiketSchedule['status']>('terjadwal');
  const [allowOverride, setAllowOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Recurring Schedule Management State
  const [isRecurringModalOpen, setIsRecurringModalOpen] = useState(false);
  const [recurringActiveTab, setRecurringActiveTab] = useState<'generate' | 'pola'>('generate');
  const [recurringTemplate, setRecurringTemplate] = useState<RecurringScheduleItem[]>(() => {
    return settings.recurringTemplate && settings.recurringTemplate.length > 0
      ? settings.recurringTemplate
      : DEFAULT_RECURRING_TEMPLATE;
  });
  const [periodType, setPeriodType] = useState<'this_month' | 'next_month' | 'custom_month' | 'custom_range'>('this_month');
  const [customMonth, setCustomMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [customStartDate, setCustomStartDate] = useState(() => todayISO());
  const [customEndDate, setCustomEndDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return toISODate(d);
  });
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateFeedback, setGenerateFeedback] = useState<string | null>(null);

  const todayStr = todayISO();

  const handleDayPatternChange = (dayIndex: number, field: keyof RecurringScheduleItem, val: unknown) => {
    setRecurringTemplate((prev) => {
      const updated = [...prev];
      const item = { ...updated[dayIndex], [field]: val };
      if (field === 'ustadzId') {
        const found = ustadzList.find((u) => u.id === val);
        item.ustadzName = found?.fullName || '';
      }
      updated[dayIndex] = item;
      return updated;
    });
  };

  const handleSavePatternFromModal = async () => {
    try {
      await updateAppSettings({
        ...settings,
        recurringTemplate,
      });
      alert('Pola jadwal piket berulang mingguan berhasil disimpan!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Gagal menyimpan pola: ${msg}`);
    }
  };

  const handleExecuteGenerate = async () => {
    try {
      setIsGenerating(true);
      setGenerateFeedback(null);

      let startDate = '';
      let endDate = '';

      if (periodType === 'this_month') {
        const now = new Date();
        const first = new Date(now.getFullYear(), now.getMonth(), 1);
        const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        startDate = toISODate(first);
        endDate = toISODate(last);
      } else if (periodType === 'next_month') {
        const now = new Date();
        const first = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        const last = new Date(now.getFullYear(), now.getMonth() + 2, 0);
        startDate = toISODate(first);
        endDate = toISODate(last);
      } else if (periodType === 'custom_month') {
        const [y, m] = customMonth.split('-').map(Number);
        const first = new Date(y, m - 1, 1);
        const last = new Date(y, m, 0);
        startDate = toISODate(first);
        endDate = toISODate(last);
      } else {
        startDate = customStartDate;
        endDate = customEndDate;
      }

      // Ensure template is saved to settings
      await updateAppSettings({
        ...settings,
        recurringTemplate,
      });

      const res = await generateRecurringPiketSchedules({
        startDate,
        endDate,
        template: recurringTemplate,
        overwriteExisting,
      });

      setGenerateFeedback(
        `Alhamdulillah! Berhasil men-generate jadwal: ${res.totalCreated} jadwal baru dibuat, ${res.totalUpdated} diperbarui, ${res.totalSkipped} jadwal lama dipertahankan.`
      );
      onRefresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Gagal generate jadwal: ${msg}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDateOrUstadzChange = async (uId: string, dStr: string, excludeId?: string) => {
    setFormUstadzId(uId);
    setFormDate(dStr);
    const result = await checkWeeklyDutyConflict(uId, dStr, excludeId);
    if (result.hasConflict) {
      setConflictWarning(
        `Perhatian: Ustadz/Ustadzah ini sudah memiliki jadwal piket pada tanggal ${result.existingDate} di minggu yang sama! Aturan baku Ponpes: 1 Ustadz/ah piket 1 kali per minggu.`
      );
    } else {
      setConflictWarning(null);
    }
  };

  const handleOpenAdd = () => {
    const defaultU = ustadzList[0]?.id || '';
    const defaultD = todayISO();
    setFormUstadzId(defaultU);
    setFormDate(defaultD);
    setFormSessionType('both');
    setFormNotes('');
    setFormStatus('terjadwal');
    setAllowOverride(false);
    setOverrideReason('');
    setConflictWarning(null);
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (sch: PiketSchedule) => {
    setSelectedSchedule(sch);
    setFormUstadzId(sch.ustadzId);
    setFormDate(sch.scheduleDate);
    setFormSessionType(sch.sessionType || 'both');
    setFormNotes(sch.notes || '');
    setFormStatus(sch.status);
    setAllowOverride(Boolean(sch.overrideReason));
    setOverrideReason(sch.overrideReason || '');
    setConflictWarning(null);
    setIsEditModalOpen(true);
  };

  const handleSaveAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (conflictWarning && !allowOverride) {
      alert('Terdapat konflik jadwal ustadz pada pekan yang sama. Centang izin pengecualian jika ada izin pimpinan.');
      return;
    }

    try {
      setIsSubmitting(true);
      const u = ustadzList.find((item) => item.id === formUstadzId);
      const ustadzName = u?.fullName || 'Ustadz Piket';

      await addPiketSchedule({
        scheduleDate: formDate,
        ustadzId: formUstadzId,
        ustadzName,
        sessionType: formSessionType,
        status: formStatus,
        notes: formNotes,
        overrideReason: allowOverride ? overrideReason : undefined,
        createdBy: 'admin',
      });

      setIsAddModalOpen(false);
      onRefresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Gagal menambah jadwal: ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchedule) return;

    try {
      setIsSubmitting(true);
      const u = ustadzList.find((item) => item.id === formUstadzId);
      const ustadzName = u?.fullName || selectedSchedule.ustadzName;
      const dayName = getDayIndoName(formDate);
      const weekStart = getStartOfWeek(formDate);

      await updatePiketSchedule(selectedSchedule.id, {
        scheduleDate: formDate,
        dayName,
        weekStart,
        ustadzId: formUstadzId,
        ustadzName,
        sessionType: formSessionType,
        status: formStatus,
        notes: formNotes,
        overrideReason: allowOverride ? overrideReason : undefined,
      });

      setIsEditModalOpen(false);
      setSelectedSchedule(null);
      onRefresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Gagal memperbarui jadwal: ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Apakah Anda yakin ingin menghapus jadwal piket untuk ${name}?`)) {
      try {
        await deletePiketSchedule(id);
        onRefresh();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        alert(`Gagal menghapus: ${msg}`);
      }
    }
  };

  const handleToggleStatus = async (sch: PiketSchedule) => {
    if (pendingIds.has(sch.id)) return; // cegah klik ganda saat proses berjalan
    const current = optimisticStatus[sch.id] ?? sch.status;
    const newStatus: PiketSchedule['status'] = current === 'sudah_bertugas' ? 'terjadwal' : 'sudah_bertugas';

    setOptimisticStatus((m) => ({ ...m, [sch.id]: newStatus }));
    setPendingIds((p) => new Set(p).add(sch.id));

    const clear = () => {
      setOptimisticStatus((m) => {
        const { [sch.id]: _omit, ...rest } = m;
        return rest;
      });
      setPendingIds((p) => {
        const n = new Set(p);
        n.delete(sch.id);
        return n;
      });
    };

    try {
      await updatePiketSchedule(sch.id, { status: newStatus });
      await Promise.resolve(onRefresh()); // sinkron di latar belakang, tanpa spinner layar penuh
      clear();
      showToast(
        'success',
        `${sch.ustadzName || 'Ustadz'}: ${LABEL_STATUS_TAMPIL[getStatusTampil({ status: newStatus, scheduleDate: sch.scheduleDate })]}`
      );
    } catch (err) {
      clear(); // kembalikan tampilan ke status semula
      const msg = err instanceof Error ? err.message : String(err);
      showToast('error', `Gagal mengubah status: ${msg}`);
    }
  };

  const handleExportExcel = () => {
    const data = filteredSchedules.map((s, idx) => ({
      No: idx + 1,
      Pekan: formatPekanBulan(s.scheduleDate),
      Hari: s.dayName,
      Tanggal: s.scheduleDate,
      Nama_Ustadz: s.ustadzName,
      Sesi:
        s.sessionType === 'morning'
          ? 'Kegiatan Pagi (Subuh)'
          : s.sessionType === 'night'
          ? 'Kegiatan Malam (Maghrib)'
          : 'Malam & Pagi',
      Status: LABEL_STATUS_TAMPIL[getStatusTampil(s, todayStr)],
      Catatan: s.notes || '-',
    }));
    exportDataToExcel(
      data,
      `Jadwal_Piket_Ponpes_Baitul_Arqom_${monthFilter === 'all' ? todayStr : monthFilter}`
    );
  };

  // Daftar bulan yang punya jadwal (urut naik) beserta jumlah jadwalnya.
  const monthOptions = useMemo(() => {
    const counts = new Map<string, number>();
    schedules.forEach((s) => {
      const key = (s.scheduleDate || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(key)) counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([value, count]) => {
        const [y, m] = value.split('-').map(Number);
        return { value, count, label: `${NAMA_BULAN[m - 1]} ${y}` };
      });
  }, [schedules]);

  const currentMonthKey = todayStr.slice(0, 7);
  const monthFilter =
    monthFilterChoice ?? (monthOptions.some((o) => o.value === currentMonthKey) ? currentMonthKey : 'all');
  const monthIndex = monthOptions.findIndex((o) => o.value === monthFilter);
  const monthLabel = monthIndex >= 0 ? monthOptions[monthIndex].label : 'Semua Bulan';

  const goPrevMonth = () => {
    if (monthOptions.length === 0) return;
    if (monthFilter === 'all') setMonthFilterChoice(monthOptions[monthOptions.length - 1].value);
    else if (monthIndex > 0) setMonthFilterChoice(monthOptions[monthIndex - 1].value);
  };
  const goNextMonth = () => {
    if (monthOptions.length === 0) return;
    if (monthFilter === 'all') setMonthFilterChoice(monthOptions[0].value);
    else if (monthIndex < monthOptions.length - 1) setMonthFilterChoice(monthOptions[monthIndex + 1].value);
  };

  const filteredSchedules = schedules.filter((s) => {
    if (monthFilter !== 'all' && !(s.scheduleDate || '').startsWith(monthFilter)) return false;
    if (sessionFilter === 'all') return true;
    if (sessionFilter === 'both') return s.sessionType === 'both';
    return s.sessionType === sessionFilter || s.sessionType === 'both';
  });

  // --- Potongan tampilan yang dipakai bersama oleh tabel (layar lebar) dan kartu (HP/tablet) ---
  const renderSesiBadge = (sch: PiketSchedule) => {
    const isNight = sch.sessionType === 'night';
    const isMorning = sch.sessionType === 'morning';
    const isBoth = sch.sessionType === 'both' || !sch.sessionType;
    return (
      <>
        {isNight && (
          <span className="neo-badge inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-black bg-[#EDE9FE] text-purple-950 whitespace-nowrap">
            <Moon className="w-3 h-3 text-purple-700" />
            <span>Malam (Maghrib)</span>
          </span>
        )}
        {isMorning && (
          <span className="neo-badge inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-black bg-[#FEF08A] text-amber-950 whitespace-nowrap">
            <Sun className="w-3 h-3 text-amber-700" />
            <span>Pagi (Subuh)</span>
          </span>
        )}
        {isBoth && (
          <span className="neo-badge inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-black bg-[#DCFCE7] text-emerald-950 whitespace-nowrap">
            <Clock className="w-3 h-3 text-emerald-700" />
            <span>Malam &amp; Pagi</span>
          </span>
        )}
      </>
    );
  };

  const renderStatusButton = (sch: PiketSchedule, fullWidth = false) => {
    const shownStatus = optimisticStatus[sch.id] ?? sch.status;
    const tampil = getStatusTampil({ status: shownStatus, scheduleDate: sch.scheduleDate }, todayStr);
    const done = tampil === 'sudah_bertugas';
    const pending = pendingIds.has(sch.id);
    const warna =
      tampil === 'sudah_bertugas'
        ? 'bg-[#BBF7D0] text-emerald-950'
        : tampil === 'absen'
        ? 'bg-[#FFE4E6] text-rose-950'
        : tampil === 'izin_diganti'
        ? 'bg-slate-100 text-slate-800'
        : 'bg-[#BAE6FD] text-sky-950';
    return (
      <button
        onClick={() => handleToggleStatus(sch)}
        disabled={pending}
        aria-busy={pending}
        aria-pressed={done}
        className={`neo-badge inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-black select-none transition-all duration-200 ease-out cursor-pointer active:scale-95 active:shadow-none disabled:cursor-wait disabled:opacity-80 ${
          fullWidth ? 'w-full min-h-[44px] rounded-xl' : 'min-w-[112px] min-h-[32px] whitespace-nowrap'
        } ${warna}`}
        title={done ? 'Klik untuk batalkan status Sudah Bertugas' : 'Klik untuk tandai Sudah Bertugas'}
      >
        {pending ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : tampil === 'absen' ? (
          <XCircle className="w-3.5 h-3.5" />
        ) : tampil === 'terjadwal' ? (
          <Clock className="w-3.5 h-3.5" />
        ) : (
          <CheckCircle2 className="w-3.5 h-3.5" />
        )}
        <span>{LABEL_STATUS_TAMPIL[tampil]}</span>
      </button>
    );
  };

  const renderAksi = (sch: PiketSchedule, large = false) => (
    <>
      <button
        onClick={() => handleOpenEdit(sch)}
        title="Edit Jadwal"
        aria-label={`Edit jadwal ${sch.ustadzName || ''}`}
        className={`${large ? 'w-11 h-11' : 'p-1.5'} inline-flex items-center justify-center text-slate-800 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors cursor-pointer`}
      >
        <Edit2 className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={() => handleDelete(sch.id, sch.ustadzName || 'Ustadz')}
        title="Hapus Jadwal"
        aria-label={`Hapus jadwal ${sch.ustadzName || ''}`}
        className={`${large ? 'w-11 h-11' : 'p-1.5'} inline-flex items-center justify-center text-rose-700 hover:bg-rose-100 border border-rose-300 rounded-lg transition-colors cursor-pointer`}
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </>
  );

  return (
    <div className="space-y-6">
      {/* View Header: Postmodern Neobrutalist Rounded Canvas */}
      <div className="bg-white border-2 border-slate-900 rounded-[1.75rem] p-4 sm:p-6 shadow-[4.5px_4.5px_0px_#1e293b] flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-1">
            <span className="neo-badge px-3 py-0.5 text-[10px] font-black bg-[#E0F2FE] text-sky-950 uppercase tracking-wider inline-flex items-center gap-1">
              <CalendarDays className="w-3.5 h-3.5 text-sky-700" />
              Manajemen Piket
            </span>
          </div>
          <h2 className="font-display text-lg sm:text-2xl font-black text-slate-950 tracking-tight text-balance">
            Jadwal Piket Ustadz & Ustadzah
          </h2>
          <p className="text-xs text-slate-600 mt-0.5 font-medium">
            Penugasan piket untuk Kegiatan Malam (Maghrib - Isya) &amp; Kegiatan Pagi (Subuh - 06:00 WIB)
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2 xl:justify-end xl:shrink-0 [&>button]:justify-center [&>button:last-child:nth-child(odd)]:col-span-2 sm:[&>button:last-child:nth-child(odd)]:col-span-1">
          <button
            onClick={() =>
              monthFilter === 'all'
                ? onOpenReportModal('jadwal_mingguan', { date: todayISO() })
                : onOpenReportModal('jadwal_bulanan', { month: monthFilter })
            }
            className="neo-btn px-3.5 py-2 text-xs font-bold text-slate-900 bg-white hover:bg-slate-50 rounded-xl flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5 text-slate-700" />
            <span>Cetak PDF</span>
          </button>

          <button
            onClick={handleExportExcel}
            className="neo-btn px-3.5 py-2 text-xs font-bold text-emerald-950 bg-[#DCFCE7] hover:bg-[#BBF7D0] rounded-xl flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-800" />
            <span>Ekspor Excel</span>
          </button>

          <button
            onClick={() => setIsRecurringModalOpen(true)}
            className="neo-btn px-3.5 py-2 text-xs font-black text-purple-950 bg-[#EDE9FE] hover:bg-[#DDD6FE] rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Repeat className="w-3.5 h-3.5 text-purple-700" />
            <span>Jadwal Berulang Otomatis</span>
          </button>

          <button
            onClick={handleOpenAdd}
            className="neo-btn px-4 py-2 text-xs font-black text-emerald-950 bg-[#BBF7D0] hover:bg-[#86EFAC] rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-emerald-900" />
            <span>Tambah Jadwal</span>
          </button>
        </div>
      </div>

      {/* Quick Recurring Alert / Generator Banner */}
      <div className="bg-white border-2 border-slate-900 rounded-2xl p-4 shadow-[3.5px_3.5px_0px_#1e293b] flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#EDE9FE] border border-slate-900 flex items-center justify-center shrink-0 text-purple-800 shadow-[1.5px_1.5px_0px_#1e293b]">
            <Repeat className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="font-display font-black text-slate-950 text-xs flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>Pola Jadwal Berulang Otomatis (Senin s/d Ahad)</span>
              <span className="neo-badge px-2 py-0.2 text-[9px] font-black bg-[#BBF7D0] text-emerald-950">
                Solusi Cepat
              </span>
            </p>
            <p className="text-[11px] text-slate-600 font-medium mt-0.5">
              Tidak perlu menginput manual setiap hari. Tetapkan pola jadwal mingguan dan terapkan ke seluruh bulan dalam 1 klik!
            </p>
          </div>
        </div>
        <button
          onClick={() => setIsRecurringModalOpen(true)}
          className="neo-btn px-3.5 py-2 font-black text-xs text-amber-950 bg-[#FEF08A] hover:bg-[#FDE047] rounded-xl flex items-center justify-center gap-1.5 w-full md:w-auto shrink-0 cursor-pointer border-1.5 border-slate-900 shadow-[2px_2px_0px_#1e293b]"
        >
          <Zap className="w-3.5 h-3.5 text-amber-600 fill-amber-400" />
          <span>Buka Pengaturan Berulang</span>
        </button>
      </div>

      {/* Session Filter Tabs */}
      <div className="bg-white p-3 border-2 border-slate-900 rounded-2xl shadow-[3.5px_3.5px_0px_#1e293b] flex flex-col gap-3 text-xs">
        {/* Filter Bulan */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={goPrevMonth}
              disabled={monthOptions.length === 0 || (monthFilter !== 'all' && monthIndex <= 0)}
              aria-label="Bulan sebelumnya"
              className="neo-btn w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-xl bg-white text-slate-900 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <label className="relative flex-1 sm:flex-none sm:w-60 min-w-0">
              <span className="sr-only">Filter bulan</span>
              <CalendarDays className="w-4 h-4 text-sky-700 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={monthFilter}
                onChange={(e) => setMonthFilterChoice(e.target.value)}
                className="w-full h-10 border-2 border-slate-900 rounded-xl pl-9 pr-3 bg-[#E0F2FE] text-sky-950 font-black outline-none cursor-pointer"
              >
                <option value="all">Semua Bulan ({schedules.length})</option>
                {monthOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label} ({o.count})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={goNextMonth}
              disabled={monthOptions.length === 0 || (monthFilter !== 'all' && monthIndex >= monthOptions.length - 1)}
              aria-label="Bulan berikutnya"
              className="neo-btn w-10 h-10 shrink-0 inline-flex items-center justify-center rounded-xl bg-white text-slate-900 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {monthFilter !== currentMonthKey && monthOptions.some((o) => o.value === currentMonthKey) && (
            <button
              type="button"
              onClick={() => setMonthFilterChoice(currentMonthKey)}
              className="px-3 h-10 rounded-xl border-2 border-slate-900 bg-[#BBF7D0] text-emerald-950 font-black cursor-pointer"
            >
              Bulan Ini
            </button>
          )}
          {monthFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setMonthFilterChoice('all')}
              className="px-3 h-10 rounded-xl border-2 border-slate-900/30 text-slate-700 font-bold hover:bg-slate-100 cursor-pointer"
            >
              Semua Bulan
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-3 sm:flex items-center gap-1.5 bg-[#FAF7F2] p-1.5 rounded-xl border border-slate-900/20">
          <button
            onClick={() => setSessionFilter('all')}
            className={`px-3 py-2 sm:py-1.5 text-center font-bold rounded-lg transition-all cursor-pointer ${
              sessionFilter === 'all'
                ? 'bg-white text-slate-950 border border-slate-900 shadow-[1.5px_1.5px_0px_#1e293b]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Semua<span className="hidden sm:inline"> Sesi</span>
          </button>
          <button
            onClick={() => setSessionFilter('night')}
            className={`px-2 sm:px-3 py-2 sm:py-1.5 font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              sessionFilter === 'night'
                ? 'bg-[#EDE9FE] text-purple-950 border border-slate-900 shadow-[1.5px_1.5px_0px_#1e293b]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Moon className="w-3 h-3 text-purple-700" />
            <span><span className="hidden sm:inline">Kegiatan </span>Malam</span>
          </button>
          <button
            onClick={() => setSessionFilter('morning')}
            className={`px-2 sm:px-3 py-2 sm:py-1.5 font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              sessionFilter === 'morning'
                ? 'bg-[#FEF08A] text-amber-950 border border-slate-900 shadow-[1.5px_1.5px_0px_#1e293b]'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sun className="w-3 h-3 text-amber-700" />
            <span><span className="hidden sm:inline">Kegiatan </span>Pagi</span>
          </button>
        </div>

        <span className="text-slate-600 font-bold font-mono text-[11px] px-2 text-center sm:text-right">
          {monthLabel} &middot; Total {filteredSchedules.length} Jadwal
        </span>
        </div>
      </div>

      {/* Daftar jadwal: KARTU di HP & tablet, TABEL di layar lebar (xl ke atas) */}
      {filteredSchedules.length === 0 && (
        <div className="bg-white border-2 border-slate-900 rounded-2xl shadow-[4px_4px_0px_#1e293b] p-8 text-center text-xs font-bold text-slate-600">
          Belum ada jadwal piket untuk bulan/sesi ini.
        </div>
      )}

      {filteredSchedules.length > 0 && (
        <>
          <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredSchedules.map((sch) => {
              const isToday = sch.scheduleDate === todayStr;
              return (
                <article
                  key={sch.id}
                  className={`min-w-0 border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#1e293b] p-3.5 flex flex-col gap-3 ${
                    isToday ? 'bg-[#F0FDF4]' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-display font-black text-slate-950 text-sm">{sch.dayName}</span>
                        <span className="text-slate-500 font-mono text-[11px] font-medium">{sch.scheduleDate}</span>
                        {isToday && (
                          <span className="neo-badge px-2 py-0.5 text-[10px] font-black bg-[#BBF7D0] text-emerald-950">
                            Hari Ini
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 font-bold text-slate-950 text-sm break-words">{sch.ustadzName}</div>
                      <div className="text-[11px] text-slate-500 font-medium">{formatPekanBulan(sch.scheduleDate)}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">{renderAksi(sch, true)}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">{renderSesiBadge(sch)}</div>

                  {(sch.notes || sch.overrideReason) && (
                    <div className="text-[11px] text-slate-700 font-medium bg-[#FAF7F2] border border-slate-900/15 rounded-lg px-2.5 py-1.5 break-words">
                      {sch.notes && <div>{sch.notes}</div>}
                      {sch.overrideReason && (
                        <div className="text-amber-900 font-bold">Alasan: {sch.overrideReason}</div>
                      )}
                    </div>
                  )}

                  {renderStatusButton(sch, true)}
                </article>
              );
            })}
          </div>

          <div className="hidden xl:block bg-white border-2 border-slate-900 rounded-2xl shadow-[4px_4px_0px_#1e293b] overflow-hidden">
            <div className="overflow-x-auto w-full">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FEF9C3] text-slate-900 border-b-2 border-slate-900 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Hari &amp; Tanggal</th>
                    <th className="py-3 px-4">Petugas Piket (Ustadz / Ustadzah)</th>
                    <th className="py-3 px-4 text-center">Sesi Piket</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4">Keterangan</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-slate-900/10">
                  {filteredSchedules.map((sch) => {
                    const isToday = sch.scheduleDate === todayStr;
                    return (
                      <tr
                        key={sch.id}
                        className={`hover:bg-[#FAF7F2] transition-colors ${
                          isToday ? 'bg-[#DCFCE7]/40 font-semibold' : ''
                        }`}
                      >
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-display font-black text-slate-950">{sch.dayName}</span>
                            <span className="text-slate-500 font-mono text-[11px] font-medium">{sch.scheduleDate}</span>
                            {isToday && (
                              <span className="neo-badge px-2 py-0.5 text-[10px] font-black bg-[#BBF7D0] text-emerald-950">
                                Hari Ini
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 min-w-[180px]">
                          <div className="font-bold text-slate-950 break-words">{sch.ustadzName}</div>
                          <div className="text-[11px] text-slate-500 font-medium">{formatPekanBulan(sch.scheduleDate)}</div>
                        </td>

                        <td className="py-3.5 px-4 text-center whitespace-nowrap">{renderSesiBadge(sch)}</td>

                        <td className="py-3.5 px-4 text-center">{renderStatusButton(sch)}</td>

                        <td className="py-3.5 px-4 text-slate-700 max-w-xs font-medium">
                          <div className="truncate" title={sch.notes || ''}>{sch.notes || '-'}</div>
                          {sch.overrideReason && (
                            <span className="block text-[10px] text-amber-900 font-bold truncate" title={sch.overrideReason}>
                              Alasan: {sch.overrideReason}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">{renderAksi(sch)}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-24 inset-x-3 sm:inset-x-auto sm:right-5 lg:bottom-5 z-[60] text-center sm:text-left px-4 py-2.5 rounded-xl border-2 border-slate-900 shadow-[3px_3px_0px_#1e293b] text-xs font-bold animate-in fade-in slide-in-from-bottom-2 ${
            toast.type === 'error' ? 'bg-rose-100 text-rose-950' : 'bg-[#DCFCE7] text-emerald-950'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Modal Add / Edit Jadwal Piket with Neobrutalist Rounded Styling */}
      {(isAddModalOpen || isEditModalOpen) && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-center p-3 sm:p-4 overflow-y-auto overscroll-contain">
          <div className="my-auto bg-white rounded-[2rem] shadow-[8px_8px_0px_#1e293b] w-full max-w-lg p-4 sm:p-7 border-2 border-slate-900">
            <h3 className="font-display text-lg font-black text-slate-950 mb-1">
              {isEditModalOpen ? 'Edit Jadwal Piket' : 'Tetapkan Jadwal Piket Baru'}
            </h3>
            <p className="text-xs text-slate-600 mb-4 font-medium">
              Pilih petugas Ustadz/Ustadzah dan sesi penugasan (Malam / Pagi)
            </p>

            <form
              onSubmit={isEditModalOpen ? handleSaveEdit : handleSaveAdd}
              className="space-y-4 text-xs"
            >
              <div>
                <label className="block font-bold text-slate-800 mb-1.5 uppercase text-[10px] tracking-wider">
                  Pilih Ustadz / Ustadzah
                </label>
                <select
                  value={formUstadzId}
                  onChange={(e) => handleDateOrUstadzChange(e.target.value, formDate)}
                  className="w-full border-2 border-slate-900 rounded-xl px-3 py-2 bg-white text-slate-900 font-bold shadow-[1.5px_1.5px_0px_rgba(30,41,59,0.1)] outline-none"
                  required
                >
                  {ustadzList.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.employeeNumber})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1.5 uppercase text-[10px] tracking-wider">
                  Tanggal Piket
                </label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => handleDateOrUstadzChange(formUstadzId, e.target.value)}
                  className="w-full border-2 border-slate-900 rounded-xl px-3 py-2 bg-white text-slate-900 font-mono font-bold shadow-[1.5px_1.5px_0px_rgba(30,41,59,0.1)] outline-none"
                  required
                />
                <span className="text-[11px] text-slate-500 mt-1 block font-medium">
                  Hari: {getDayIndoName(formDate)} &middot; {formatPekanBulan(formDate)} (mulai {getStartOfWeek(formDate)})
                </span>
              </div>

              {/* Sesi Penugasan */}
              <div>
                <label className="block font-bold text-slate-800 mb-1.5 uppercase text-[10px] tracking-wider">
                  Sesi Kegiatan Piket
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormSessionType('both')}
                    className={`p-2.5 rounded-xl border-2 text-center transition-all cursor-pointer ${
                      formSessionType === 'both'
                        ? 'border-slate-900 bg-[#DCFCE7] text-emerald-950 font-black shadow-[2px_2px_0px_#1e293b]'
                        : 'border-slate-300 text-slate-700 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span className="block font-bold">Malam &amp; Pagi</span>
                    <span className="text-[10px] text-emerald-800 font-semibold">Piket Penuh</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormSessionType('night')}
                    className={`p-2.5 rounded-xl border-2 text-center transition-all cursor-pointer ${
                      formSessionType === 'night'
                        ? 'border-slate-900 bg-[#EDE9FE] text-purple-950 font-black shadow-[2px_2px_0px_#1e293b]'
                        : 'border-slate-300 text-slate-700 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span className="block font-bold">Kegiatan Malam</span>
                    <span className="text-[10px] text-purple-800 font-semibold">Maghrib - Isya</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormSessionType('morning')}
                    className={`p-2.5 rounded-xl border-2 text-center transition-all cursor-pointer ${
                      formSessionType === 'morning'
                        ? 'border-slate-900 bg-[#FEF08A] text-amber-950 font-black shadow-[2px_2px_0px_#1e293b]'
                        : 'border-slate-300 text-slate-700 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span className="block font-bold">Kegiatan Pagi</span>
                    <span className="text-[10px] text-amber-800 font-semibold">Subuh - 06:00</span>
                  </button>
                </div>
              </div>

              {conflictWarning && (
                <div className="p-3 bg-[#FEF3C7] border-2 border-slate-900 rounded-xl text-amber-950 shadow-[2px_2px_0px_#1e293b]">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-[11px]">{conflictWarning}</p>
                      <label className="flex items-center gap-2 mt-2 font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowOverride}
                          onChange={(e) => setAllowOverride(e.target.checked)}
                          className="rounded text-amber-800"
                        />
                        <span>Izinkan Jadwal Ganda (Pengecualian / Pergantian Petugas)</span>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {allowOverride && (
                <div>
                  <label className="block font-bold text-slate-800 mb-1 uppercase text-[10px] tracking-wider">
                    Alasan Pengecualian / Pergantian Petugas
                  </label>
                  <input
                    type="text"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Contoh: Menggantikan Ustadzah Aisyah izin dinas"
                    className="w-full border-2 border-slate-900 rounded-xl px-3 py-2 bg-white text-slate-900 font-medium shadow-[1.5px_1.5px_0px_rgba(30,41,59,0.1)] outline-none"
                    required={allowOverride}
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-800 mb-1 uppercase text-[10px] tracking-wider">
                  Catatan / Tugas Khusus
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Contoh: Piket malam kajian & memimpin doa santri"
                  className="w-full border-2 border-slate-900 rounded-xl px-3 py-2 bg-white text-slate-900 font-medium shadow-[1.5px_1.5px_0px_rgba(30,41,59,0.1)] outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t-2 border-slate-900/10">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setIsEditModalOpen(false);
                  }}
                  className="px-4 py-2 text-slate-700 hover:bg-slate-100 rounded-xl font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || (Boolean(conflictWarning) && !allowOverride)}
                  className="neo-btn px-4 py-2 text-emerald-950 bg-[#BBF7D0] hover:bg-[#86EFAC] disabled:opacity-50 rounded-xl font-black cursor-pointer"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Jadwal Piket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Recurring Schedule Modal */}
      {isRecurringModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-center p-3 sm:p-4 overflow-y-auto overscroll-contain">
          <div className="my-auto bg-white rounded-[2rem] border-2 border-slate-900 shadow-[8px_8px_0px_#1e293b] w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="bg-[#EDE9FE] border-b-2 border-slate-900 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white text-purple-900 rounded-xl border border-slate-900 shadow-[2px_2px_0px_#1e293b]">
                  <Repeat className="w-5 h-5 text-purple-800" />
                </div>
                <div>
                  <h3 className="font-display font-black text-slate-950 text-base">
                    Jadwal Piket Berulang Otomatis
                  </h3>
                  <p className="text-xs text-purple-900/80 font-medium">
                    Terapkan pola mingguan ke kalender satu bulan penuh tanpa input manual berulang
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsRecurringModalOpen(false);
                  setGenerateFeedback(null);
                }}
                className="p-1.5 text-slate-700 hover:text-slate-950 hover:bg-white rounded-lg transition-colors cursor-pointer border border-slate-900/30"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Tab Switcher */}
            <div className="bg-[#FAF7F2] border-b-2 border-slate-900/10 px-6 py-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRecurringActiveTab('generate')}
                className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  recurringActiveTab === 'generate'
                    ? 'bg-white text-purple-950 border-2 border-slate-900 shadow-[2px_2px_0px_#1e293b]'
                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                }`}
              >
                ⚡ 1. Generate Jadwal Otomatis
              </button>
              <button
                type="button"
                onClick={() => setRecurringActiveTab('pola')}
                className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  recurringActiveTab === 'pola'
                    ? 'bg-white text-purple-950 border-2 border-slate-900 shadow-[2px_2px_0px_#1e293b]'
                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                }`}
              >
                ⚙️ 2. Atur Pola Mingguan (Senin - Ahad)
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {generateFeedback && (
                <div className="p-4 bg-[#DCFCE7] border-2 border-slate-900 rounded-xl flex items-center gap-2 text-emerald-950 text-xs font-bold shadow-[2px_2px_0px_#1e293b]">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{generateFeedback}</span>
                </div>
              )}

              {recurringActiveTab === 'generate' ? (
                <div className="space-y-5">
                  {/* Period Selection */}
                  <div className="space-y-3">
                    <label className="block font-bold text-slate-900 uppercase text-[10px] tracking-wider">
                      Pilih Periode Target Pembuatan Jadwal:
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setPeriodType('this_month')}
                        className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                          periodType === 'this_month'
                            ? 'border-slate-900 bg-[#BBF7D0] text-emerald-950 shadow-[2px_2px_0px_#1e293b] font-black'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 font-bold'
                        }`}
                      >
                        <span className="block text-xs">Bulan Berjalan</span>
                        <span className="block text-[10px] opacity-80 mt-0.5 font-normal">
                          {new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPeriodType('next_month')}
                        className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                          periodType === 'next_month'
                            ? 'border-slate-900 bg-[#BBF7D0] text-emerald-950 shadow-[2px_2px_0px_#1e293b] font-black'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 font-bold'
                        }`}
                      >
                        <span className="block text-xs">Bulan Depan</span>
                        <span className="block text-[10px] opacity-80 mt-0.5 font-normal">
                          {(() => {
                            const d = new Date();
                            d.setMonth(d.getMonth() + 1);
                            return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
                          })()}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPeriodType('custom_month')}
                        className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                          periodType === 'custom_month'
                            ? 'border-slate-900 bg-[#FEF08A] text-amber-950 shadow-[2px_2px_0px_#1e293b] font-black'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 font-bold'
                        }`}
                      >
                        <span className="block text-xs">Pilih Bulan</span>
                        <span className="block text-[10px] opacity-80 mt-0.5 font-normal">Bulan Kalender</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPeriodType('custom_range')}
                        className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                          periodType === 'custom_range'
                            ? 'border-slate-900 bg-[#E0F2FE] text-sky-950 shadow-[2px_2px_0px_#1e293b] font-black'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 font-bold'
                        }`}
                      >
                        <span className="block text-xs">Rentang Tanggal</span>
                        <span className="block text-[10px] opacity-80 mt-0.5 font-normal">Custom Dari - Sampai</span>
                      </button>
                    </div>
                  </div>

                  {/* Input for custom month */}
                  {periodType === 'custom_month' && (
                    <div className="p-3.5 bg-white border-2 border-slate-900 rounded-xl shadow-[2px_2px_0px_#1e293b]">
                      <label className="block font-bold text-slate-800 mb-1.5 uppercase text-[10px]">
                        Tentukan Bulan &amp; Tahun:
                      </label>
                      <input
                        type="month"
                        value={customMonth}
                        onChange={(e) => setCustomMonth(e.target.value)}
                        className="border-2 border-slate-900 rounded-xl px-3 py-1.5 font-mono font-bold bg-white text-slate-900 outline-none"
                      />
                    </div>
                  )}

                  {/* Input for custom range */}
                  {periodType === 'custom_range' && (
                    <div className="p-3.5 bg-white border-2 border-slate-900 rounded-xl shadow-[2px_2px_0px_#1e293b] grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-800 mb-1.5 uppercase text-[10px]">
                          Dari Tanggal:
                        </label>
                        <input
                          type="date"
                          value={customStartDate}
                          onChange={(e) => setCustomStartDate(e.target.value)}
                          className="w-full border-2 border-slate-900 rounded-xl px-3 py-1.5 font-mono font-bold bg-white text-slate-900 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-800 mb-1.5 uppercase text-[10px]">
                          Sampai Tanggal:
                        </label>
                        <input
                          type="date"
                          value={customEndDate}
                          onChange={(e) => setCustomEndDate(e.target.value)}
                          className="w-full border-2 border-slate-900 rounded-xl px-3 py-1.5 font-mono font-bold bg-white text-slate-900 outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* Active Pattern Summary Card */}
                  <div className="p-4 bg-[#FAF7F2] border-2 border-slate-900 rounded-xl shadow-[2.5px_2.5px_0px_#1e293b] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-display font-black text-slate-900 text-xs">
                        Pola Petugas yang Akan Diterapkan:
                      </span>
                      <button
                        type="button"
                        onClick={() => setRecurringActiveTab('pola')}
                        className="text-purple-700 hover:text-purple-900 font-bold text-[11px] underline cursor-pointer"
                      >
                        Ubah Pola
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {recurringTemplate.map((item) => (
                        <div
                          key={item.dayOfWeek}
                          className={`p-2 rounded-xl border ${
                            item.isEnabled
                              ? 'bg-white border-slate-900/60 shadow-2xs'
                              : 'bg-slate-100 border-slate-300 opacity-50'
                          }`}
                        >
                          <span className="block font-black text-slate-900 text-[11px]">
                            {item.dayName}
                          </span>
                          <span className="block font-bold text-emerald-800 text-[10px] truncate">
                            {item.ustadzName || 'Belum diatur'}
                          </span>
                          <span className="block text-[9px] text-slate-500">
                            {item.sessionType === 'both' ? 'Malam & Pagi' : item.sessionType === 'night' ? 'Malam' : 'Pagi'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Overwrite option */}
                  <div className="p-3 bg-white border border-slate-900/30 rounded-xl flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      id="chk-overwrite"
                      checked={overwriteExisting}
                      onChange={(e) => setOverwriteExisting(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                    />
                    <label htmlFor="chk-overwrite" className="cursor-pointer text-slate-800">
                      <span className="block font-bold">Timpa / Perbarui jadwal yang sudah ada pada periode tersebut</span>
                      <span className="block text-[11px] text-slate-500">
                        Jika tidak dicentang (default), tanggal yang sudah memiliki jadwal piket khusus akan tetap dipertahankan dan dilewati.
                      </span>
                    </label>
                  </div>
                </div>
              ) : (
                /* Tab 2: Edit Weekly Pattern */
                <div className="space-y-4">
                  <p className="text-slate-600 font-medium">
                    Tentukan pembagian tugas ustadz/ustadzah untuk masing-masing hari. Pola ini akan menjadi acuan saat jadwal di-generate.
                  </p>

                  <div className="border-2 border-slate-900 rounded-xl overflow-hidden bg-white shadow-[2px_2px_0px_#1e293b]">
                    <div className="overflow-x-auto w-full">
                      <table className="w-full text-left border-collapse text-xs min-w-[550px]">
                        <thead>
                          <tr className="bg-[#FAF7F2] border-b-2 border-slate-900/20 text-slate-900 font-black">
                            <th className="p-2.5 w-24">Hari</th>
                            <th className="p-2.5 w-16 text-center">Aktif</th>
                            <th className="p-2.5">Petugas Piket</th>
                            <th className="p-2.5 w-40">Sesi</th>
                            <th className="p-2.5">Catatan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {recurringTemplate.map((item, idx) => (
                            <tr key={item.dayOfWeek} className="hover:bg-slate-50">
                              <td className="p-2.5 font-display font-black text-slate-950">
                                {item.dayName}
                              </td>
                              <td className="p-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={item.isEnabled}
                                  onChange={(e) =>
                                    handleDayPatternChange(idx, 'isEnabled', e.target.checked)
                                  }
                                  className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                                />
                              </td>
                              <td className="p-2.5">
                                <select
                                  value={item.ustadzId}
                                  onChange={(e) =>
                                    handleDayPatternChange(idx, 'ustadzId', e.target.value)
                                  }
                                  disabled={!item.isEnabled}
                                  className="w-full border border-slate-900 rounded-lg px-2 py-1 bg-white font-bold text-xs disabled:opacity-40"
                                >
                                  <option value="">-- Pilih Ustadz/ah --</option>
                                  {ustadzList.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.fullName} {u.gender === 'P' ? '(Ustadzah)' : '(Ustadz)'}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-2.5">
                                <select
                                  value={item.sessionType}
                                  onChange={(e) =>
                                    handleDayPatternChange(idx, 'sessionType', e.target.value)
                                  }
                                  disabled={!item.isEnabled}
                                  className="w-full border border-slate-900 rounded-lg px-2 py-1 bg-white font-bold text-xs disabled:opacity-40"
                                >
                                  <option value="both">Malam &amp; Pagi</option>
                                  <option value="night">Malam Saja</option>
                                  <option value="morning">Pagi Saja</option>
                                </select>
                              </td>
                              <td className="p-2.5">
                                <input
                                  type="text"
                                  value={item.notes || ''}
                                  onChange={(e) =>
                                    handleDayPatternChange(idx, 'notes', e.target.value)
                                  }
                                  disabled={!item.isEnabled}
                                  placeholder="Catatan rutin..."
                                  className="w-full border border-slate-300 rounded-lg px-2 py-1 bg-white text-xs disabled:opacity-40"
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSavePatternFromModal}
                      className="neo-btn px-4 py-2 bg-[#BBF7D0] hover:bg-[#86EFAC] text-emerald-950 font-black rounded-xl cursor-pointer"
                    >
                      Simpan Perubahan Pola
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="bg-[#FAF7F2] border-t-2 border-slate-900/10 px-6 py-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setIsRecurringModalOpen(false);
                  setGenerateFeedback(null);
                }}
                className="px-4 py-2 text-slate-700 hover:bg-slate-200 rounded-xl font-bold cursor-pointer"
              >
                Tutup
              </button>

              {recurringActiveTab === 'generate' && (
                <button
                  type="button"
                  onClick={handleExecuteGenerate}
                  disabled={isGenerating}
                  className="neo-btn px-5 py-2.5 text-xs font-black text-amber-950 bg-[#FEF08A] hover:bg-[#FDE047] disabled:opacity-50 rounded-xl flex items-center gap-2 cursor-pointer shadow-[2.5px_2.5px_0px_#1e293b]"
                >
                  <Zap className="w-4 h-4 text-amber-600 fill-amber-400" />
                  <span>{isGenerating ? 'Sedang Memproses...' : '⚡ Generate Jadwal Otomatis Sekarang'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
