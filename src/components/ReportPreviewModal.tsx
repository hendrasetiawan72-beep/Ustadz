import React, { useEffect, useMemo, useState } from 'react';
import { Printer, Download, FileSpreadsheet, X, Loader2, AlertCircle } from 'lucide-react';
import { AppSettings, ReportType, Ustadz, Santri, PiketSchedule, ActivitySession, StudentAttendance } from '../types';
import { KopSurat } from './KopSurat';
import { formatDocumentDate, generatePesantrenPDF } from '../lib/pdf';
import { exportReportToExcel } from '../lib/excel';
import { getReportDataset } from '../lib/db';
import {
  ReportDataset,
  ReportFilter,
  buildReport,
  getReportNeeds,
  getReportRange,
  getSignatories,
} from '../lib/report';

interface ReportPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  reportType: ReportType;
  filter: ReportFilter;
  settings: AppSettings;
  ustadzList: Ustadz[];
  santriList: Santri[];
  // Data cadangan dari memori aplikasi, dipakai bila pengambilan data periode gagal
  cached: {
    schedules: PiketSchedule[];
    sessions: ActivitySession[];
    attendances: StudentAttendance[];
  };
}

export const ReportPreviewModal: React.FC<ReportPreviewModalProps> = ({
  isOpen,
  onClose,
  reportType,
  filter,
  settings,
  ustadzList,
  santriList,
  cached,
}) => {
  const [busy, setBusy] = useState<null | 'pdf' | 'excel'>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [periodData, setPeriodData] = useState<Pick<ReportDataset, 'schedules' | 'sessions' | 'attendances'> | null>(null);

  // Ambil data hanya untuk periode laporan yang dibuka (hemat beban server)
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setPeriodData(null);
    getReportDataset(getReportRange(reportType, filter, settings.weekStartsOn ?? 1), getReportNeeds(reportType))
      .then((res) => {
        if (!cancelled) setPeriodData(res);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : String(err));
        setPeriodData(cached);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, reportType, filter.date, filter.month]);

  // Esc untuk menutup + kunci scroll halaman di belakang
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

  const table = useMemo(() => {
    if (!isOpen || !periodData) return null;
    return buildReport(reportType, { ustadzList, santriList, ...periodData }, filter, settings);
  }, [isOpen, periodData, reportType, ustadzList, santriList, filter, settings]);

  if (!isOpen) return null;

  const ready = Boolean(table) && !loading;

  const handleDownloadPDF = async () => {
    if (!table) return;
    try {
      setBusy('pdf');
      const doc = await generatePesantrenPDF({ table, settings });
      doc.save(`${table.fileSlug}.pdf`);
    } catch (err) {
      console.error('Error downloading PDF:', err);
      alert('Terjadi kesalahan saat membuat PDF. Silakan coba lagi.');
    } finally {
      setBusy(null);
    }
  };

  const handleExportExcel = async () => {
    if (!table) return;
    try {
      setBusy('excel');
      await exportReportToExcel(table, table.fileSlug);
    } catch (err) {
      console.error('Error exporting Excel:', err);
      alert('Terjadi kesalahan saat membuat file Excel. Silakan coba lagi.');
    } finally {
      setBusy(null);
    }
  };

  const sig = getSignatories(settings);
  const titimangsa = formatDocumentDate(settings).fullTitimangsa;

  return (
    <div
      className="report-modal-overlay fixed inset-0 z-50 bg-slate-950/65 flex items-stretch sm:items-center justify-center sm:p-4 print:static print:inset-auto print:z-auto print:p-0 print:m-0 print:bg-white print:block print:overflow-visible print:w-full print:h-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Pratinjau dokumen"
    >
      <style>{`@media print { @page { size: A4 ${table?.landscape ? 'landscape' : 'portrait'}; margin: 12mm 15mm 15mm 20mm; } }`}</style>

      <div className="report-modal-dialog bg-white sm:rounded-[1.75rem] sm:shadow-[8px_8px_0px_#1e293b] w-full max-w-5xl h-full sm:h-auto sm:max-h-[94vh] flex flex-col overflow-hidden sm:border-2 border-slate-900 print:rounded-none print:shadow-none print:border-none print:max-w-none print:max-h-none print:h-auto print:w-full print:overflow-visible print:m-0 print:p-0 print:block">
        {/* Bilah aksi: satu set tombol, selalu terlihat */}
        <div className="no-print bg-[#FEF9C3] border-b-2 border-slate-900 px-3 sm:px-5 py-3 space-y-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display font-black text-slate-950 text-sm sm:text-base leading-tight truncate">
                {table?.title || 'Memuat dokumen...'}
              </h3>
              <p className="text-xs text-slate-700 font-medium mt-0.5 truncate">
                {table ? `Periode: ${table.periodText}` : 'Menyiapkan pratinjau'}
                {' \u00b7 A4 '}
                {table?.landscape ? 'Landscape' : 'Portrait'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau"
              className="neo-btn shrink-0 min-h-[40px] px-3 bg-white hover:bg-rose-100 text-slate-900 text-xs font-bold flex items-center gap-1.5"
            >
              <X className="w-4 h-4" />
              <span>Tutup</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!ready}
              className="neo-btn min-h-[44px] px-2 text-xs font-black text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={!ready || busy !== null}
              className="neo-btn min-h-[44px] px-2 text-xs font-black text-emerald-950 bg-[#BBF7D0] hover:bg-[#86EFAC] disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              {busy === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>{busy === 'pdf' ? 'Memproses...' : 'Unduh PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={!ready || busy !== null}
              className="neo-btn min-h-[44px] px-2 text-xs font-black text-emerald-950 bg-[#DCFCE7] hover:bg-[#BBF7D0] disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              {busy === 'excel' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
              <span>{busy === 'excel' ? 'Memproses...' : 'Excel'}</span>
            </button>
          </div>

          {loadError && (
            <div className="flex items-start gap-2 text-[11px] font-semibold text-rose-950 bg-[#FFE4E6] border border-slate-900 rounded-lg px-2.5 py-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-700" />
              <span>Data periode gagal dimuat dari server, memakai data yang sudah ada di aplikasi. {loadError}</span>
            </div>
          )}
        </div>

        {/* Lembar dokumen */}
        <div className="report-modal-sheet-wrapper flex-1 overflow-auto p-3 sm:p-8 bg-slate-100 print:p-0 print:m-0 print:bg-white print:overflow-visible print:block print:w-full">
          {!table ? (
            <div className="min-h-[240px] flex items-center justify-center text-xs font-semibold text-slate-600 gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Memuat data periode...</span>
            </div>
          ) : (
            <div className="report-printable-sheet mx-auto bg-white w-full max-w-[210mm] p-5 sm:p-10 shadow-md border border-slate-200 text-slate-900 text-sm print:max-w-none print:p-0 print:m-0 print:shadow-none print:border-none print:w-full print:text-black">
              <KopSurat settings={settings} reportTitle={table.title} reportPeriod={table.periodText} />

              {table.intro && (
                <p className="mt-4 text-xs leading-relaxed text-justify print:mt-3 print:text-[10pt]">{table.intro}</p>
              )}

              {table.sections.map((section, si) => (
                <div key={si} className="mt-4 print:mt-3">
                  {section.heading && <h4 className="font-bold text-xs mb-1.5">{section.heading}</h4>}
                  <div className="overflow-x-auto print:overflow-visible">
                    <table className="w-full border-collapse border border-slate-400 text-xs print:text-[9.5pt]">
                      <thead>
                        <tr className="bg-slate-100">
                          {section.headers.map((h, i) => (
                            <th key={i} className="border border-slate-400 p-1.5 text-center font-bold align-middle">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {section.rows.length === 0 ? (
                          <tr>
                            <td colSpan={section.headers.length} className="border border-slate-400 p-4 text-center text-slate-500">
                              {section.emptyText}
                            </td>
                          </tr>
                        ) : (
                          section.rows.map((row, ri) => (
                            <tr key={ri} className="break-inside-avoid">
                              {row.map((cell, ci) => (
                                <td
                                  key={ci}
                                  style={section.signatureCol !== undefined ? { height: '14mm' } : undefined}
                                  className={`border border-slate-400 p-1.5 ${
                                    section.signatureCol === ci ? 'align-bottom' : section.signatureCol !== undefined ? 'align-middle' : 'align-top'
                                  } ${
                                    section.signatureCol === ci
                                      ? ri % 2 === 0
                                        ? 'text-left'
                                        : 'text-right'
                                      : section.align[ci] === 'center'
                                      ? 'text-center'
                                      : 'text-left'
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}

              {table.summary && <p className="mt-2 text-[11px] italic text-slate-700">{table.summary}</p>}

              <div className="document-signature-block mt-10 pt-4 grid grid-cols-2 gap-4 text-xs text-slate-800 print:mt-8 print:text-[10pt]">
                <div className="text-center">
                  <p>Mengetahui / Memeriksa,</p>
                  <p className="font-semibold mt-0.5">{sig.kiri.jabatan}</p>
                  <div className="h-16" />
                  <p className="font-bold underline">{sig.kiri.nama}</p>
                  <p className="text-[10px] text-slate-500">NBM: {sig.kiri.nbm}</p>
                </div>
                <div className="text-center">
                  <p>{titimangsa}</p>
                  <p className="font-semibold mt-0.5">{sig.kanan.jabatan}</p>
                  <div className="h-16" />
                  <p className="font-bold underline">{sig.kanan.nama}</p>
                  <p className="text-[10px] text-slate-500">NBM: {sig.kanan.nbm}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
