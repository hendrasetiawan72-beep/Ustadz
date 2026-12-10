import React, { useMemo, useState } from 'react';
import { Printer, Eye, MapPin, CalendarDays } from 'lucide-react';
import { AppSettings, ReportType } from '../types';
import { formatDocumentDate } from '../lib/pdf';
import { currentMonthISO, formatBulan, formatTanggal, todayISO } from '../lib/dates';
import { REPORT_CATALOG, ReportFilter, getPeriodText } from '../lib/report';

interface CetakEksporViewProps {
  settings: AppSettings;
  onOpenPreview: (type: ReportType, filter: ReportFilter) => void;
}

type Kategori = 'all' | 'piket' | 'absensi' | 'rekap' | 'khusus';

const KATEGORI: { id: Kategori; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'piket', label: 'Jadwal & Realisasi' },
  { id: 'absensi', label: 'Absensi Sesi' },
  { id: 'rekap', label: 'Rekap Bulanan' },
  { id: 'khusus', label: 'Laporan Khusus' },
];

export const CetakEksporView: React.FC<CetakEksporViewProps> = ({ settings, onOpenPreview }) => {
  const [date, setDate] = useState(todayISO());
  const [month, setMonth] = useState(currentMonthISO());
  const [kategori, setKategori] = useState<Kategori>('all');

  const filter: ReportFilter = useMemo(() => ({ date, month }), [date, month]);
  const weekStart = settings.weekStartsOn ?? 1;
  const items = REPORT_CATALOG.filter((r) => kategori === 'all' || r.category === kategori);
  const titimangsa = formatDocumentDate(settings);

  return (
    <div className="space-y-4">
      <div className="bg-white border-2 border-slate-900 rounded-[1.5rem] p-4 sm:p-5 shadow-[4px_4px_0px_#1e293b]">
        <div className="flex items-center gap-2 mb-1">
          <span className="neo-badge px-3 py-0.5 text-[10px] font-black bg-[#BBF7D0] text-emerald-950 uppercase tracking-wider inline-flex items-center gap-1">
            <Printer className="w-3.5 h-3.5 text-emerald-800" />
            Pusat Dokumen Resmi
          </span>
        </div>
        <h2 className="font-display text-lg sm:text-2xl font-black text-slate-950 tracking-tight">
          Cetak &amp; Ekspor Dokumen
        </h2>
        <p className="text-xs text-slate-600 mt-0.5 font-medium">
          Pilih periode, lalu buka dokumen. Cetak, PDF, dan Excel tersedia di halaman pratinjau.
        </p>
        <p className="mt-2 text-[11px] text-slate-700 font-semibold inline-flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-rose-600 shrink-0" />
          <span>Titimangsa dokumen: {titimangsa.fullTitimangsa}</span>
          <span className="text-slate-500 font-normal">
            ({settings.documentDateMode === 'manual' ? 'manual' : 'otomatis'}, ubah di Pengaturan)
          </span>
        </p>
      </div>

      {/* Filter periode: menempel di atas saat menggulir */}
      <div className="sticky top-0 z-10 bg-[#FAF7F2]/95 backdrop-blur-sm -mx-1 px-1 py-2">
        <div className="bg-white border-2 border-slate-900 rounded-2xl p-3 shadow-[3px_3px_0px_#1e293b] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="flex items-center gap-1.5 text-slate-700 font-bold mb-1">
                <CalendarDays className="w-3.5 h-3.5" /> Tanggal (harian &amp; pekanan)
              </span>
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
                className="w-full min-h-[44px] border-2 border-slate-900 rounded-xl px-3 font-bold bg-white text-slate-900 outline-none"
              />
              <span className="block mt-1 text-[11px] font-semibold text-emerald-900">{formatTanggal(date, 'hari')}</span>
            </label>
            <label className="block">
              <span className="flex items-center gap-1.5 text-slate-700 font-bold mb-1">
                <CalendarDays className="w-3.5 h-3.5" /> Bulan (rekap &amp; laporan bulanan)
              </span>
              <input
                type="month"
                value={month}
                onChange={(e) => e.target.value && setMonth(e.target.value)}
                className="w-full min-h-[44px] border-2 border-slate-900 rounded-xl px-3 font-bold bg-white text-slate-900 outline-none"
              />
              <span className="block mt-1 text-[11px] font-semibold text-emerald-900">{formatBulan(month)}</span>
            </label>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="Kategori dokumen">
            {KATEGORI.map((k) => {
              const aktif = kategori === k.id;
              const jumlah = k.id === 'all' ? REPORT_CATALOG.length : REPORT_CATALOG.filter((r) => r.category === k.id).length;
              return (
                <button
                  key={k.id}
                  type="button"
                  role="tab"
                  aria-selected={aktif}
                  onClick={() => setKategori(k.id)}
                  className={`shrink-0 min-h-[40px] px-3 text-xs font-bold rounded-xl border-2 transition-colors ${
                    aktif
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:border-slate-900'
                  }`}
                >
                  {k.label} <span className={aktif ? 'text-emerald-300' : 'text-slate-400'}>{jumlah}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onOpenPreview(item.id, filter)}
            className="text-left bg-white border-2 border-slate-900 rounded-2xl p-4 shadow-[3px_3px_0px_#1e293b] hover:shadow-[5px_5px_0px_#1e293b] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none transition-all flex flex-col justify-between gap-3 cursor-pointer"
          >
            <div>
              <div className="flex items-start justify-between gap-2 mb-2">
                <span className={`neo-badge px-2.5 py-0.5 text-[10px] font-black ${item.badgeBg}`}>{item.badge}</span>
                <span className="text-[11px] text-slate-600 font-semibold text-right">
                  {getPeriodText(item.id, filter, weekStart)}
                </span>
              </div>
              <h3 className="font-display font-black text-slate-950 text-sm tracking-tight">{item.title}</h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed font-medium">{item.description}</p>
            </div>
            <span className="inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-xl bg-[#BBF7D0] border-2 border-slate-900 text-xs font-black text-emerald-950">
              <Eye className="w-4 h-4" />
              Buka &amp; Cetak
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};
