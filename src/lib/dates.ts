export const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export const NAMA_BULAN_PENDEK = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

export const NAMA_HARI = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const TZ = 'Asia/Jakarta';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Tanggal hari ini (WIB) dalam format YYYY-MM-DD. Aman dari bug UTC (toISOString)
// yang membuat tanggal mundur sehari sebelum pukul 07.00 WIB.
export function todayISO(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: TZ });
}

export function currentMonthISO(): string {
  return todayISO().slice(0, 7);
}

export function parseISODate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return isNaN(d.getTime()) ? null : d;
}

export function addDays(iso: string, days: number): string {
  const d = parseISODate(iso) || new Date();
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function startOfWeekISO(iso: string, weekStartsOn = 1): string {
  const d = parseISODate(iso) || new Date();
  const diff = (d.getDay() - weekStartsOn + 7) % 7;
  d.setDate(d.getDate() - diff);
  return toISODate(d);
}

export function endOfMonthISO(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return toISODate(new Date(y, m, 0));
}

export type TanggalGaya = 'panjang' | 'pendek' | 'hari';

// 2026-12-10 -> "10 Desember 2026" | "10 Des 2026" | "Kamis, 10 Desember 2026"
export function formatTanggal(iso: string, gaya: TanggalGaya = 'panjang'): string {
  const d = parseISODate(iso);
  if (!d) return iso || '-';
  const bulan = gaya === 'pendek' ? NAMA_BULAN_PENDEK[d.getMonth()] : NAMA_BULAN[d.getMonth()];
  const dasar = `${d.getDate()} ${bulan} ${d.getFullYear()}`;
  return gaya === 'hari' ? `${NAMA_HARI[d.getDay()]}, ${dasar}` : dasar;
}

// 2026-10 -> "Oktober 2026"
export function formatBulan(month: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(month || '');
  if (!m) return month || '-';
  return `${NAMA_BULAN[Number(m[2]) - 1] || m[2]} ${m[1]}`;
}

// 2026-10-05, 2026-10-11 -> "5 - 11 Oktober 2026"
export function formatRentang(startISO: string, endISO: string): string {
  const a = parseISODate(startISO);
  const b = parseISODate(endISO);
  if (!a || !b) return `${startISO} - ${endISO}`;
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return `${a.getDate()} - ${b.getDate()} ${NAMA_BULAN[b.getMonth()]} ${b.getFullYear()}`;
  }
  if (a.getFullYear() === b.getFullYear()) {
    return `${a.getDate()} ${NAMA_BULAN[a.getMonth()]} - ${b.getDate()} ${NAMA_BULAN[b.getMonth()]} ${b.getFullYear()}`;
  }
  return `${formatTanggal(startISO)} - ${formatTanggal(endISO)}`;
}

export function formatWaktuCetak(): string {
  const tgl = formatTanggal(todayISO());
  const jam = new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TZ,
  });
  return `${tgl}, ${jam.replace(/\./g, ':')} WIB`;
}
