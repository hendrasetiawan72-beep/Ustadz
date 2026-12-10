import { todayISO } from './dates';

export type StatusTampil = 'sudah_bertugas' | 'absen' | 'terjadwal' | 'izin_diganti';

export const LABEL_STATUS_TAMPIL: Record<StatusTampil, string> = {
  sudah_bertugas: 'Sudah Bertugas',
  absen: 'Absen',
  terjadwal: 'Terjadwal',
  izin_diganti: 'Izin / Diganti',
};

// Status yang ditampilkan ke pengguna.
// - Ditandai bertugas            -> Sudah Bertugas
// - Izin / diganti               -> Izin / Diganti
// - Belum ditandai & tanggal lewat -> Absen
// - Belum ditandai & hari ini/akan datang -> Terjadwal
export function getStatusTampil(
  s: { status: string; scheduleDate: string },
  hari: string = todayISO()
): StatusTampil {
  if (s.status === 'sudah_bertugas') return 'sudah_bertugas';
  if (s.status === 'izin_diganti') return 'izin_diganti';
  return s.scheduleDate < hari ? 'absen' : 'terjadwal';
}

export function labelStatusPiket(s: { status: string; scheduleDate: string }, hari?: string): string {
  return LABEL_STATUS_TAMPIL[getStatusTampil(s, hari)];
}
