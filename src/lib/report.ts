import {
  AppSettings,
  ReportType,
  Ustadz,
  Santri,
  PiketSchedule,
  ActivitySession,
  StudentAttendance,
} from '../types';
import {
  addDays,
  endOfMonthISO,
  formatBulan,
  formatRentang,
  formatTanggal,
  labelPekanSingkat,
  pekanDalamBulan,
  startOfWeekISO,
  todayISO,
} from './dates';
import { getStatusTampil, labelStatusPiket } from './piket';

export interface ReportFilter {
  date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
}

export interface ReportDataset {
  ustadzList: Ustadz[];
  santriList: Santri[];
  schedules: PiketSchedule[];
  sessions: ActivitySession[];
  attendances: StudentAttendance[];
}

export interface ReportSection {
  heading?: string;
  headers: string[];
  rows: (string | number)[][];
  align: ('left' | 'center')[];
  emptyText: string;
  // Kolom tanda tangan penerima: baris dibuat tinggi, nomor urut berselang-seling kiri/kanan
  signatureCol?: number;
}

export interface ReportTable {
  type: ReportType;
  title: string;
  periodText: string;
  fileSlug: string;
  landscape: boolean;
  sections: ReportSection[];
  summary?: string;
  // Paragraf pembuka di atas tabel (mis. pernyataan penerimaan)
  intro?: string;
}

export interface ReportMeta {
  id: ReportType;
  title: string;
  description: string;
  category: 'piket' | 'absensi' | 'rekap' | 'khusus';
  badge: string;
  badgeBg: string;
}

export const REPORT_CATALOG: ReportMeta[] = [
  { id: 'jadwal_mingguan', title: 'Jadwal Piket Ustadz Mingguan', description: 'Penugasan Ustadz piket dalam satu pekan (Senin - Ahad).', category: 'piket', badge: 'Mingguan', badgeBg: 'bg-[#E0F2FE] text-sky-950' },
  { id: 'jadwal_bulanan', title: 'Jadwal Piket Ustadz Bulanan', description: 'Pembagian tugas piket seluruh Ustadz dalam satu bulan.', category: 'piket', badge: 'Bulanan', badgeBg: 'bg-[#E0F2FE] text-sky-950' },
  { id: 'realisasi_piket', title: 'Realisasi Piket Ustadz Bulanan', description: 'Status pelaksanaan setiap jadwal piket Ustadz dalam satu bulan.', category: 'piket', badge: 'Realisasi', badgeBg: 'bg-[#DCFCE7] text-emerald-950' },
  { id: 'absensi_harian', title: 'Absensi Santri Harian', description: 'Daftar hadir santri pada tanggal terpilih untuk semua sesi.', category: 'absensi', badge: 'Harian', badgeBg: 'bg-[#FEF9C3] text-amber-950' },
  { id: 'absensi_malam', title: 'Absensi Kegiatan Malam (Maghrib - Isya)', description: 'Kehadiran santri pada sesi malam di tanggal terpilih.', category: 'absensi', badge: 'Maghrib-Isya', badgeBg: 'bg-[#EDE9FE] text-purple-950' },
  { id: 'absensi_pagi', title: 'Absensi Kegiatan Pagi (Subuh - 06:00 WIB)', description: 'Kehadiran santri pada sesi pagi di tanggal terpilih.', category: 'absensi', badge: 'Subuh', badgeBg: 'bg-[#FEF08A] text-amber-950' },
  { id: 'rekap_santri_bulanan', title: 'Rekap Kehadiran Santri Bulanan', description: 'Akumulasi Hadir, Izin, Sakit, Alpa, Terlambat, dan persentase per santri.', category: 'rekap', badge: 'Santri', badgeBg: 'bg-[#BBF7D0] text-emerald-950' },
  { id: 'rekap_ustadz_bulanan', title: 'Rekap Kehadiran Ustadz Bulanan', description: 'Kepatuhan setiap Ustadz terhadap jadwal piket dalam satu bulan.', category: 'rekap', badge: 'Ustadz', badgeBg: 'bg-[#DCFCE7] text-emerald-950' },
  { id: 'insentif_ustadz_bulanan', title: 'Tanda Terima Insentif Ustadz/Ustadzah Bulanan', description: 'Daftar Ustadz/Ustadzah yang sudah bertugas pada bulan terpilih, lengkap dengan kolom tanda tangan penerimaan insentif.', category: 'rekap', badge: 'Insentif', badgeBg: 'bg-[#FEF08A] text-amber-950' },
  { id: 'laporan_kegiatan', title: 'Laporan Kegiatan Pesantren', description: 'Daftar sesi, materi, Ustadz bertugas, dan waktu pelaksanaan.', category: 'rekap', badge: 'Materi & Sesi', badgeBg: 'bg-[#FEF9C3] text-amber-950' },
  { id: 'santri_ketidakhadiran_tinggi', title: 'Daftar Santri Ketidakhadiran Tinggi', description: 'Santri dengan Alpa, Sakit, dan Izin terbanyak untuk tindak lanjut.', category: 'khusus', badge: 'Evaluasi', badgeBg: 'bg-[#FFE4E6] text-rose-950' },
  { id: 'catatan_kejadian', title: 'Laporan Catatan Kejadian', description: 'Catatan kejadian khusus yang dicatat pada sesi kegiatan.', category: 'khusus', badge: 'Berita Acara', badgeBg: 'bg-[#FFE4E6] text-rose-950' },
  { id: 'laporan_lengkap_bulanan', title: 'Laporan Lengkap Bulanan', description: 'Gabungan ringkasan, rekap Ustadz, dan rekap santri untuk Pimpinan.', category: 'khusus', badge: 'Laporan Utama', badgeBg: 'bg-[#DCFCE7] text-emerald-950' },
];

// Tarif insentif piket per sesi (malam maupun pagi). Ubah angka ini bila tarif berubah.
export const TARIF_PIKET_PER_SESI = 50000;

export function formatRupiah(n: number): string {
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
}

export function getReportTitle(type: ReportType): string {
  return REPORT_CATALOG.find((r) => r.id === type)?.title || 'Laporan Pesantren';
}

type Periode = 'hari' | 'pekan' | 'bulan';

function getPeriodKind(type: ReportType): Periode {
  if (type === 'absensi_harian' || type === 'absensi_malam' || type === 'absensi_pagi') return 'hari';
  if (type === 'jadwal_mingguan') return 'pekan';
  return 'bulan';
}

export function getReportRange(type: ReportType, f: ReportFilter, weekStartsOn = 1): { start: string; end: string } {
  const kind = getPeriodKind(type);
  if (kind === 'hari') return { start: f.date, end: f.date };
  if (kind === 'pekan') {
    const start = startOfWeekISO(f.date, weekStartsOn);
    return { start, end: addDays(start, 6) };
  }
  return { start: `${f.month}-01`, end: endOfMonthISO(f.month) };
}

export function getPeriodText(type: ReportType, f: ReportFilter, weekStartsOn = 1): string {
  const kind = getPeriodKind(type);
  if (kind === 'hari') return formatTanggal(f.date, 'hari');
  if (kind === 'pekan') {
    const r = getReportRange(type, f, weekStartsOn);
    const pk = pekanDalamBulan(r.start);
    return `Pekan ke-${pk.nomor} ${formatBulan(pk.bulan)} (${formatRentang(r.start, r.end)})`;
  }
  return formatBulan(f.month);
}

// Data apa saja yang perlu diambil dari server untuk jenis laporan ini
export function getReportNeeds(type: ReportType): { schedules: boolean; sessions: boolean; attendances: boolean } {
  switch (type) {
    case 'jadwal_mingguan':
    case 'jadwal_bulanan':
    case 'realisasi_piket':
    case 'rekap_ustadz_bulanan':
    case 'insentif_ustadz_bulanan':
      return { schedules: true, sessions: false, attendances: false };
    case 'laporan_kegiatan':
    case 'catatan_kejadian':
      return { schedules: false, sessions: true, attendances: false };
    case 'laporan_lengkap_bulanan':
      return { schedules: true, sessions: true, attendances: true };
    default:
      return { schedules: false, sessions: true, attendances: true };
  }
}

export function isLandscape(type: ReportType): boolean {
  return type === 'rekap_santri_bulanan' || type === 'laporan_lengkap_bulanan';
}

const PLACEHOLDER_NAMES = ['Pimpinan Pondok Pesantren', 'Pimpinan Ponpes Baitul Arqom', 'Koordinator Piket Pesantren', ''];
const TITIK = '..............................';

export interface Signatory {
  jabatan: string;
  nama: string;
  nbm: string;
}

function cleanName(name: string | undefined): string {
  const n = (name || '').trim();
  return PLACEHOLDER_NAMES.includes(n) ? TITIK : n;
}

function cleanNbm(nbm: string | undefined): string {
  const n = (nbm || '').trim();
  return !n || n === '-' ? '..............' : n;
}

export function getSignatories(settings: AppSettings): { kiri: Signatory; kanan: Signatory } {
  return {
    kiri: {
      jabatan: 'Koordinator Piket & Kesantrian',
      nama: cleanName(settings.dutySupervisorName),
      nbm: cleanNbm(settings.dutySupervisorNip),
    },
    kanan: {
      jabatan: 'Pimpinan Pondok Pesantren',
      nama: cleanName(settings.leaderName),
      nbm: cleanNbm(settings.leaderNip),
    },
  };
}

// ---------- Label ----------
const SESI_JADWAL: Record<string, string> = {
  morning: 'Pagi (Subuh)',
  night: 'Malam (Maghrib)',
  both: 'Malam & Pagi',
};

const STATUS_HADIR: Record<string, string> = {
  hadir: 'Hadir',
  izin: 'Izin',
  sakit: 'Sakit',
  alpa: 'Alpa',
  terlambat: 'Terlambat',
  dispensasi: 'Dispensasi',
};

function inRange(date: string, r: { start: string; end: string }): boolean {
  return date >= r.start && date <= r.end;
}

function byText(a: string, b: string): number {
  return a.localeCompare(b, 'id');
}

function pct(n: number, d: number): number {
  return d > 0 ? Math.round((n / d) * 100) : 0;
}

function countStatus(list: StudentAttendance[], s: string): number {
  return list.filter((a) => a.attendanceStatus === s).length;
}

// ---------- Pembangun section ----------
function sectionJadwal(schedules: PiketSchedule[], ustadzMap: Map<string, Ustadz>): ReportSection {
  const hari = todayISO();
  return {
    headers: ['No', 'Pekan', 'Hari / Tanggal', 'Petugas Piket', 'NBM', 'Sesi', 'Status', 'Catatan'],
    align: ['center', 'center', 'left', 'left', 'left', 'center', 'center', 'left'],
    emptyText: 'Belum ada jadwal piket pada periode ini.',
    rows: schedules.map((s, i) => [
      i + 1,
      labelPekanSingkat(s.scheduleDate),
      `${s.dayName}, ${formatTanggal(s.scheduleDate, 'pendek')}`,
      s.ustadzName || ustadzMap.get(s.ustadzId)?.fullName || '-',
      ustadzMap.get(s.ustadzId)?.employeeNumber || '-',
      SESI_JADWAL[s.sessionType] || '-',
      labelStatusPiket(s, hari),
      s.notes || (s.overrideReason ? `Pengecualian: ${s.overrideReason}` : '-'),
    ]),
  };
}

function sectionRealisasi(schedules: PiketSchedule[], ustadzMap: Map<string, Ustadz>): ReportSection {
  const hari = todayISO();
  return {
    headers: ['No', 'Pekan', 'Hari / Tanggal', 'Petugas Piket', 'Sesi', 'Realisasi', 'Keterangan'],
    align: ['center', 'center', 'left', 'left', 'center', 'center', 'left'],
    emptyText: 'Belum ada jadwal piket pada bulan ini.',
    rows: schedules.map((s, i) => [
      i + 1,
      labelPekanSingkat(s.scheduleDate),
      `${s.dayName}, ${formatTanggal(s.scheduleDate, 'pendek')}`,
      s.ustadzName || ustadzMap.get(s.ustadzId)?.fullName || '-',
      SESI_JADWAL[s.sessionType] || '-',
      labelStatusPiket(s, hari),
      s.notes || '-',
    ]),
  };
}

function sectionRekapUstadz(ustadzList: Ustadz[], schedules: PiketSchedule[]): ReportSection {
  const hari = todayISO();
  const rows: (string | number)[][] = [];
  let no = 0;
  ustadzList.forEach((u) => {
    const mine = schedules.filter((s) => s.ustadzId === u.id);
    if (!u.isActive && mine.length === 0) return;
    const total = mine.length;
    const tampil = mine.map((s) => getStatusTampil(s, hari));
    const done = tampil.filter((t) => t === 'sudah_bertugas').length;
    const diganti = tampil.filter((t) => t === 'izin_diganti').length;
    const absen = tampil.filter((t) => t === 'absen').length;
    const terjadwal = tampil.filter((t) => t === 'terjadwal').length;
    const p = pct(done, total);
    no += 1;
    rows.push([
      no,
      u.fullName,
      u.employeeNumber || '-',
      total,
      done,
      diganti,
      absen,
      terjadwal,
      `${p}%`,
      total === 0 ? 'Tidak terjadwal' : p >= 80 ? 'Disiplin' : p >= 50 ? 'Cukup' : 'Perlu Pembinaan',
    ]);
  });
  return {
    headers: ['No', 'Nama Ustadz / Ustadzah', 'NBM', 'Jadwal', 'Sudah Bertugas', 'Izin / Diganti', 'Absen', 'Terjadwal', '%', 'Keterangan'],
    align: ['center', 'left', 'left', 'center', 'center', 'center', 'center', 'center', 'center', 'left'],
    emptyText: 'Belum ada data Ustadz.',
    rows,
  };
}

function santriStats(santriList: Santri[], atts: StudentAttendance[]) {
  const bySantri = new Map<string, StudentAttendance[]>();
  atts.forEach((a) => {
    const arr = bySantri.get(a.santriId);
    if (arr) arr.push(a);
    else bySantri.set(a.santriId, [a]);
  });
  return santriList
    .filter((s) => s.isActive)
    .sort((a, b) => byText(a.className, b.className) || byText(a.fullName, b.fullName))
    .map((s) => {
      const list = bySantri.get(s.id) || [];
      const hadir = countStatus(list, 'hadir');
      const izin = countStatus(list, 'izin');
      const sakit = countStatus(list, 'sakit');
      const alpa = countStatus(list, 'alpa');
      const terlambat = countStatus(list, 'terlambat');
      const dispensasi = countStatus(list, 'dispensasi');
      return { s, total: list.length, hadir, izin, sakit, alpa, terlambat, dispensasi, p: pct(hadir + dispensasi, list.length) };
    });
}

function sectionRekapSantri(santriList: Santri[], atts: StudentAttendance[]): ReportSection {
  return {
    headers: ['No', 'NIS', 'Nama Santri', 'Kelas', 'Sesi', 'Hadir', 'Izin', 'Sakit', 'Alpa', 'Terlambat', 'Dispensasi', '% Hadir'],
    align: ['center', 'left', 'left', 'left', 'center', 'center', 'center', 'center', 'center', 'center', 'center', 'center'],
    emptyText: 'Belum ada data santri.',
    rows: santriStats(santriList, atts).map((x, i) => [
      i + 1, x.s.studentNumber, x.s.fullName, x.s.className, x.total, x.hadir, x.izin, x.sakit, x.alpa, x.terlambat, x.dispensasi, `${x.p}%`,
    ]),
  };
}

function ringkasanAbsensi(atts: StudentAttendance[]): string {
  if (atts.length === 0) return '';
  const parts = Object.keys(STATUS_HADIR)
    .map((k) => ({ k, n: countStatus(atts, k) }))
    .filter((x) => x.n > 0)
    .map((x) => `${STATUS_HADIR[x.k]}: ${x.n}`);
  return `Jumlah catatan: ${atts.length} | ${parts.join(' | ')}`;
}

// ---------- Fungsi utama ----------
export function buildReport(
  type: ReportType,
  ds: ReportDataset,
  f: ReportFilter,
  settings: AppSettings
): ReportTable {
  const weekStart = settings.weekStartsOn ?? 1;
  const range = getReportRange(type, f, weekStart);
  const periodText = getPeriodText(type, f, weekStart);
  const title = getReportTitle(type);
  const landscape = isLandscape(type);
  const slugPeriode = periodText.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const fileSlug = `${title.replace(/[^a-zA-Z0-9]+/g, '_')}_${slugPeriode}`;

  const ustadzMap = new Map(ds.ustadzList.map((u) => [u.id, u]));
  const santriMap = new Map(ds.santriList.map((s) => [s.id, s]));

  const schedules = ds.schedules
    .filter((s) => inRange(s.scheduleDate, range))
    .sort((a, b) => a.scheduleDate.localeCompare(b.scheduleDate));
  const sessions = ds.sessions
    .filter((s) => inRange(s.activityDate, range))
    .sort((a, b) => a.activityDate.localeCompare(b.activityDate) || a.startTime.localeCompare(b.startTime));
  const sessionIds = new Set(sessions.map((s) => s.id));
  const atts = ds.attendances.filter((a) => sessionIds.has(a.sessionId));

  const base = { type, title, periodText, fileSlug, landscape };

  if (type === 'jadwal_mingguan' || type === 'jadwal_bulanan') {
    return { ...base, sections: [sectionJadwal(schedules, ustadzMap)] };
  }

  if (type === 'realisasi_piket') {
    const hari = todayISO();
    const done = schedules.filter((s) => getStatusTampil(s, hari) === 'sudah_bertugas').length;
    const absen = schedules.filter((s) => getStatusTampil(s, hari) === 'absen').length;
    return {
      ...base,
      sections: [sectionRealisasi(schedules, ustadzMap)],
      summary: schedules.length
        ? `Sudah bertugas ${done} dari ${schedules.length} jadwal (${pct(done, schedules.length)}%)${absen ? `, absen ${absen}` : ''}`
        : '',
    };
  }

  if (type === 'rekap_ustadz_bulanan') {
    return { ...base, sections: [sectionRekapUstadz(ds.ustadzList, schedules)] };
  }

  if (type === 'insentif_ustadz_bulanan') {
    const hari = todayISO();
    // Hanya jadwal berstatus "Sudah Bertugas" yang berhak atas insentif
    const bertugas = schedules.filter((s) => getStatusTampil(s, hari) === 'sudah_bertugas');
    const perUstadz = new Map<string, PiketSchedule[]>();
    bertugas.forEach((s) => {
      const arr = perUstadz.get(s.ustadzId);
      if (arr) arr.push(s);
      else perUstadz.set(s.ustadzId, [s]);
    });
    // Satu jadwal "Malam & Pagi" = 2 sesi piket (malam + pagi), masing-masing bertarif
    const hitungSesi = (list: PiketSchedule[]) => ({
      malam: list.filter((s) => s.sessionType === 'night' || s.sessionType === 'both' || !s.sessionType).length,
      pagi: list.filter((s) => s.sessionType === 'morning' || s.sessionType === 'both' || !s.sessionType).length,
    });
    const daftar = Array.from(perUstadz.entries())
      .map(([id, list]) => ({ id, list, ...hitungSesi(list), nama: ustadzMap.get(id)?.fullName || list[0].ustadzName || '-' }))
      .sort((a, b) => byText(a.nama, b.nama));
    const totalMalam = daftar.reduce((n, x) => n + x.malam, 0);
    const totalPagi = daftar.reduce((n, x) => n + x.pagi, 0);
    const totalRupiah = (totalMalam + totalPagi) * TARIF_PIKET_PER_SESI;
    const rows = daftar.map((x, i) => [
      i + 1,
      x.nama,
      ustadzMap.get(x.id)?.employeeNumber || '-',
      x.list.map((s) => Number(s.scheduleDate.slice(8, 10))).join(', '),
      x.malam,
      x.pagi,
      formatRupiah((x.malam + x.pagi) * TARIF_PIKET_PER_SESI),
      `${i + 1}.`,
    ]);
    const instansi = settings.institutionName || 'Ponpes Baitul Arqom';
    return {
      ...base,
      intro: `Yang bertanda tangan di bawah ini adalah Ustadz/Ustadzah pembina piket ${instansi} menyatakan telah menerima insentif piket bulan ${formatBulan(f.month)} sebesar ${formatRupiah(TARIF_PIKET_PER_SESI)} per sesi piket (malam maupun pagi) untuk tugas yang telah dilaksanakan (berstatus "Sudah Bertugas"), dengan rincian sebagai berikut:`,
      sections: [{
        headers: ['No', 'Nama Ustadz / Ustadzah', 'NBM', 'Tanggal Bertugas', 'Sesi Malam', 'Sesi Pagi', 'Jumlah Diterima', 'Tanda Tangan'],
        align: ['center', 'left', 'left', 'left', 'center', 'center', 'center', 'left'],
        rows,
        signatureCol: 7,
        emptyText: 'Belum ada Ustadz/Ustadzah berstatus "Sudah Bertugas" pada bulan ini.',
      }],
      summary: daftar.length
        ? `Total: ${daftar.length} Ustadz/Ustadzah, ${totalMalam} sesi malam + ${totalPagi} sesi pagi = ${totalMalam + totalPagi} sesi x ${formatRupiah(TARIF_PIKET_PER_SESI)} = ${formatRupiah(totalRupiah)}`
        : '',
    };
  }

  if (type === 'absensi_harian' || type === 'absensi_malam' || type === 'absensi_pagi') {
    const wanted = type === 'absensi_malam' ? 'night' : type === 'absensi_pagi' ? 'morning' : null;
    const sessMap = new Map(sessions.filter((s) => !wanted || s.sessionType === wanted).map((s) => [s.id, s]));
    const list = atts
      .filter((a) => sessMap.has(a.sessionId))
      .map((a) => ({ a, s: santriMap.get(a.santriId), sess: sessMap.get(a.sessionId)! }))
      .sort(
        (x, y) =>
          x.sess.sessionType.localeCompare(y.sess.sessionType) ||
          byText(x.s?.className || '', y.s?.className || '') ||
          byText(x.s?.fullName || '', y.s?.fullName || '')
      );
    const showSesi = type === 'absensi_harian';
    const headers = ['No', 'NIS', 'Nama Santri', 'Kelas', 'Asrama'];
    const align: ('left' | 'center')[] = ['center', 'left', 'left', 'left', 'left'];
    if (showSesi) {
      headers.push('Sesi');
      align.push('center');
    }
    headers.push('Status', 'Keterangan');
    align.push('center', 'left');
    const rows = list.map((x, i) => {
      const row: (string | number)[] = [
        i + 1,
        x.s?.studentNumber || '-',
        x.s?.fullName || x.a.santriName || 'Santri',
        x.s?.className || '-',
        x.s?.dormitory || '-',
      ];
      if (showSesi) row.push(x.sess.sessionType === 'morning' ? 'Pagi' : 'Malam');
      row.push(STATUS_HADIR[x.a.attendanceStatus] || x.a.attendanceStatus, x.a.notes || '-');
      return row;
    });
    return {
      ...base,
      sections: [{ headers, align, rows, emptyText: 'Belum ada catatan absensi pada tanggal ini.' }],
      summary: ringkasanAbsensi(list.map((x) => x.a)),
    };
  }

  if (type === 'rekap_santri_bulanan') {
    return { ...base, sections: [sectionRekapSantri(ds.santriList, atts)] };
  }

  if (type === 'santri_ketidakhadiran_tinggi') {
    const rows = santriStats(ds.santriList, atts)
      .filter((x) => x.alpa + x.sakit + x.izin > 0)
      .sort((a, b) => b.alpa + b.sakit + b.izin - (a.alpa + a.sakit + a.izin) || b.alpa - a.alpa)
      .map((x, i) => [
        i + 1, x.s.studentNumber, x.s.fullName, x.s.className, x.alpa, x.sakit, x.izin, x.alpa + x.sakit + x.izin,
        x.alpa >= 2 ? 'Surat Panggilan Orang Tua' : 'Pembinaan oleh Ustadz',
      ]);
    return {
      ...base,
      sections: [{
        headers: ['No', 'NIS', 'Nama Santri', 'Kelas', 'Alpa', 'Sakit', 'Izin', 'Total', 'Tindak Lanjut'],
        align: ['center', 'left', 'left', 'left', 'center', 'center', 'center', 'center', 'left'],
        rows,
        emptyText: 'Tidak ada santri dengan ketidakhadiran pada bulan ini.',
      }],
    };
  }

  if (type === 'catatan_kejadian') {
    const rows = sessions
      .filter((s) => (s.incidentNotes || '').trim())
      .map((s, i) => [
        i + 1,
        formatTanggal(s.activityDate, 'pendek'),
        s.sessionType === 'morning' ? 'Pagi' : 'Malam',
        s.ustadzName || '-',
        s.topic || s.activityName || '-',
        s.incidentNotes || '-',
      ]);
    return {
      ...base,
      sections: [{
        headers: ['No', 'Tanggal', 'Sesi', 'Ustadz Bertugas', 'Kegiatan', 'Catatan Kejadian'],
        align: ['center', 'left', 'center', 'left', 'left', 'left'],
        rows,
        emptyText: 'Tidak ada catatan kejadian khusus pada bulan ini.',
      }],
    };
  }

  if (type === 'laporan_kegiatan') {
    return {
      ...base,
      sections: [{
        headers: ['No', 'Tanggal', 'Sesi', 'Waktu', 'Ustadz Bertugas', 'Materi / Kegiatan', 'Status'],
        align: ['center', 'left', 'center', 'center', 'left', 'left', 'center'],
        rows: sessions.map((s, i) => [
          i + 1,
          formatTanggal(s.activityDate, 'pendek'),
          s.sessionType === 'morning' ? 'Pagi' : 'Malam',
          `${s.startTime} - ${s.endTime}`,
          s.ustadzName || '-',
          s.topic || s.activityName,
          s.status === 'selesai' ? 'Selesai' : s.status === 'berlangsung' ? 'Berlangsung' : 'Dibatalkan',
        ]),
        emptyText: 'Belum ada kegiatan tercatat pada bulan ini.',
      }],
    };
  }

  // laporan_lengkap_bulanan
  const stats = santriStats(ds.santriList, atts);
  const avg = stats.length ? Math.round(stats.reduce((n, x) => n + x.p, 0) / stats.length) : 0;
  const jadwalDone = schedules.filter((s) => s.status === 'sudah_bertugas').length;
  return {
    ...base,
    sections: [
      {
        heading: 'A. Ringkasan',
        headers: ['Uraian', 'Nilai'],
        align: ['left', 'center'],
        emptyText: '',
        rows: [
          ['Jumlah sesi kegiatan', sessions.length],
          ['Sesi malam / pagi', `${sessions.filter((s) => s.sessionType === 'night').length} / ${sessions.filter((s) => s.sessionType === 'morning').length}`],
          ['Rata-rata kehadiran santri', `${avg}%`],
          ['Jadwal piket sudah bertugas', `${jadwalDone} dari ${schedules.length}`],
        ],
      },
      { heading: 'B. Rekap Kepatuhan Piket Ustadz', ...sectionRekapUstadz(ds.ustadzList, schedules) },
      { heading: 'C. Rekap Kehadiran Santri', ...sectionRekapSantri(ds.santriList, atts) },
    ],
  };
}
