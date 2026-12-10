import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock, Loader2, Moon, Sun, UserCheck, UserX, X, XCircle } from 'lucide-react';
import { PiketSchedule } from '../types';
import { updatePiketSchedule } from '../lib/db';
import { addDays, formatTanggal, todayISO } from '../lib/dates';
import { getStatusTampil } from '../lib/piket';

interface PiketQuickSheetProps {
  isOpen: boolean;
  onClose: () => void;
  schedules: PiketSchedule[];
  onRefresh: () => void | Promise<void>;
  onOpenJadwal: () => void;
}

type StatusPilihan = 'sudah_bertugas' | 'izin_diganti' | 'terjadwal';

const SESI_LABEL: Record<string, { text: string; icon: React.ReactNode; cls: string }> = {
  night: { text: 'Malam', icon: <Moon className="w-3 h-3 text-purple-700" />, cls: 'bg-[#EDE9FE] text-purple-950' },
  morning: { text: 'Pagi', icon: <Sun className="w-3 h-3 text-amber-700" />, cls: 'bg-[#FEF08A] text-amber-950' },
  both: { text: 'Malam & Pagi', icon: <Clock className="w-3 h-3 text-emerald-700" />, cls: 'bg-[#DCFCE7] text-emerald-950' },
};

// Lembar bawah: ubah kehadiran (status piket) Ustadz/Ustadzah dengan sekali ketuk
export const PiketQuickSheet: React.FC<PiketQuickSheetProps> = ({ isOpen, onClose, schedules, onRefresh, onOpenJadwal }) => {
  const hariIni = todayISO();
  const [date, setDate] = useState(hariIni);
  const [optimistic, setOptimistic] = useState<Record<string, StatusPilihan>>({});
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Setiap dibuka mulai dari hari ini
  useEffect(() => {
    if (isOpen) setDate(todayISO());
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [isOpen, onClose]);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  const showToast = useCallback((type: 'error' | 'success', text: string) => {
    setToast({ type, text });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const daftar = useMemo(
    () => schedules.filter((s) => s.scheduleDate === date).sort((a, b) => (a.ustadzName || '').localeCompare(b.ustadzName || '', 'id')),
    [schedules, date]
  );

  const tampilStatus = (s: PiketSchedule): 'sudah_bertugas' | 'izin_diganti' | 'terjadwal' | 'absen' =>
    getStatusTampil({ status: optimistic[s.id] ?? s.status, scheduleDate: s.scheduleDate }, hariIni);

  const jumlahHadir = daftar.filter((s) => tampilStatus(s) === 'sudah_bertugas').length;

  const setStatus = async (sch: PiketSchedule, status: StatusPilihan) => {
    if (pending.has(sch.id)) return;
    const sekarang = optimistic[sch.id] ?? sch.status;
    if (sekarang === status) return;

    setOptimistic((m) => ({ ...m, [sch.id]: status }));
    setPending((p) => new Set(p).add(sch.id));
    const bersihkan = () => {
      setOptimistic((m) => {
        const { [sch.id]: _omit, ...rest } = m;
        return rest;
      });
      setPending((p) => {
        const n = new Set(p);
        n.delete(sch.id);
        return n;
      });
    };
    try {
      await updatePiketSchedule(sch.id, { status });
      await Promise.resolve(onRefresh());
      bersihkan();
      showToast('success', `${sch.ustadzName || 'Ustadz'} tersimpan`);
    } catch (err) {
      bersihkan();
      showToast('error', `Gagal menyimpan: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  if (!isOpen) return null;

  const lewat = date < hariIni;

  const pilihan: { id: StatusPilihan; label: string; icon: React.ReactNode; aktif: string }[] = [
    { id: 'sudah_bertugas', label: 'Bertugas', icon: <UserCheck className="w-4 h-4" />, aktif: 'bg-[#BBF7D0] text-emerald-950' },
    { id: 'izin_diganti', label: 'Izin', icon: <UserX className="w-4 h-4" />, aktif: 'bg-[#BAE6FD] text-sky-950' },
    { id: 'terjadwal', label: lewat ? 'Absen' : 'Belum', icon: lewat ? <XCircle className="w-4 h-4" /> : <Clock className="w-4 h-4" />, aktif: lewat ? 'bg-[#FECDD3] text-rose-950' : 'bg-[#FEF9C3] text-amber-950' },
  ];

  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center lg:items-center" role="dialog" aria-modal="true" aria-label="Kehadiran Ustadz dan Ustadzah">
      <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={onClose} />

      <div className="relative w-full max-w-lg max-h-[88dvh] flex flex-col bg-[#FAF7F2] border-2 border-b-0 lg:border-b-2 border-slate-900 rounded-t-[1.75rem] lg:rounded-[1.75rem] shadow-[0_-4px_0px_#1e293b] lg:shadow-[6px_6px_0px_#1e293b]">
        {/* Pegangan + judul */}
        <div className="px-4 pt-2.5 pb-3 border-b-2 border-slate-900 bg-[#A7F3D0] rounded-t-[1.6rem]">
          <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-900/40 lg:hidden" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-display font-black text-slate-950 text-base leading-tight">Kehadiran Ustadz &amp; Ustadzah</h3>
              <p className="text-[11px] font-bold text-emerald-900">
                {daftar.length > 0 ? `${jumlahHadir} dari ${daftar.length} sudah bertugas` : 'Tidak ada jadwal piket'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="neo-btn shrink-0 w-11 h-11 flex items-center justify-center bg-white rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Pilih tanggal */}
          <div className="mt-2.5 flex items-center gap-1.5">
            <button type="button" onClick={() => setDate((d) => addDays(d, -1))} aria-label="Hari sebelumnya" className="neo-btn w-11 h-11 flex items-center justify-center bg-white rounded-xl shrink-0">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setDate(hariIni)}
              className="flex-1 min-w-0 h-11 px-2 flex items-center justify-center gap-1.5 bg-white border-1.5 border-slate-900 rounded-xl text-xs font-black text-slate-950"
              title="Kembali ke hari ini"
            >
              <CalendarDays className="w-4 h-4 text-sky-700 shrink-0" />
              <span className="truncate">{formatTanggal(date, 'hari')}</span>
              {date === hariIni && <span className="neo-badge px-1.5 py-0.5 text-[9px] bg-[#BBF7D0] text-emerald-950 shrink-0">Hari ini</span>}
            </button>
            <button type="button" onClick={() => setDate((d) => addDays(d, 1))} aria-label="Hari berikutnya" className="neo-btn w-11 h-11 flex items-center justify-center bg-white rounded-xl shrink-0">
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Daftar petugas */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-3">
          {daftar.length === 0 ? (
            <div className="bg-white border-2 border-slate-900 rounded-2xl p-6 text-center text-xs font-bold text-slate-600 shadow-[3px_3px_0px_#1e293b]">
              Belum ada Ustadz/Ustadzah yang dijadwalkan piket pada tanggal ini.
            </div>
          ) : (
            daftar.map((s) => {
              const sesi = SESI_LABEL[s.sessionType] || SESI_LABEL.both;
              const aktifId: StatusPilihan = optimistic[s.id] ?? (s.status === 'sudah_bertugas' || s.status === 'izin_diganti' ? s.status : 'terjadwal');
              const sibuk = pending.has(s.id);
              return (
                <div key={s.id} className="bg-white border-2 border-slate-900 rounded-2xl p-3 shadow-[3px_3px_0px_#1e293b]">
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="min-w-0">
                      <div className="font-display font-black text-slate-950 text-sm break-words">{s.ustadzName || 'Ustadz'}</div>
                      {s.notes && <div className="text-[11px] text-slate-600 font-medium break-words">{s.notes}</div>}
                    </div>
                    <span className={`neo-badge shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-black whitespace-nowrap ${sesi.cls}`}>
                      {sesi.icon}
                      {sesi.text}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={`Status ${s.ustadzName || 'Ustadz'}`}>
                    {pilihan.map((p) => {
                      const on = aktifId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setStatus(s, p.id)}
                          disabled={sibuk}
                          aria-pressed={on}
                          className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-black transition-all cursor-pointer disabled:opacity-70 ${
                            on ? `${p.aktif} border-2 border-slate-900 shadow-[2px_2px_0px_#1e293b]` : 'bg-white text-slate-600 border border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {sibuk && on ? <Loader2 className="w-4 h-4 animate-spin" /> : on ? <CheckCircle2 className="w-4 h-4" /> : p.icon}
                          <span>{p.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t-2 border-slate-900 bg-white lg:rounded-b-[1.6rem]">
          {toast && (
            <div
              role="status"
              aria-live="polite"
              className={`mb-2 px-3 py-2 rounded-xl border-2 border-slate-900 text-xs font-bold text-center ${toast.type === 'error' ? 'bg-rose-100 text-rose-950' : 'bg-[#DCFCE7] text-emerald-950'}`}
            >
              {toast.text}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenJadwal();
            }}
            className="neo-btn w-full min-h-[44px] bg-white text-xs font-black text-slate-900 rounded-xl flex items-center justify-center gap-1.5"
          >
            <CalendarDays className="w-4 h-4 text-sky-700" />
            Kelola semua jadwal piket
          </button>
        </div>
      </div>
    </div>
  );
};
