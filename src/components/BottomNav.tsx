import React from 'react';
import { CalendarDays, LayoutDashboard, Menu, Moon, Sun, UserCheck } from 'lucide-react';
import { UserRole } from '../types';
import { NavigationTab } from './Sidebar';

interface BottomNavProps {
  currentTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
  onOpenMenu: () => void;
  isMenuOpen: boolean;
  // Lembar cepat untuk mengubah kehadiran Ustadz/Ustadzah (tidak diberikan = tombol disembunyikan)
  onOpenPiket?: () => void;
  isPiketOpen?: boolean;
  userRole?: UserRole;
}

interface NavItem {
  id: NavigationTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

// Urutan mengikuti frekuensi pakai: absen dulu, lalu jadwal, lalu dashboard.
const ABSEN_MALAM: NavItem = { id: 'kegiatan_malam', label: 'Absen Malam', shortLabel: 'Malam', icon: Moon };
const ABSEN_PAGI: NavItem = { id: 'kegiatan_pagi', label: 'Absen Pagi', shortLabel: 'Pagi', icon: Sun };
const JADWAL: NavItem = { id: 'jadwal_piket', label: 'Jadwal', shortLabel: 'Jadwal', icon: CalendarDays };
const BERANDA: NavItem = { id: 'dashboard', label: 'Beranda', shortLabel: 'Beranda', icon: LayoutDashboard };

function getItems(role: UserRole): { items: NavItem[]; showMenu: boolean } {
  if (role === 'ustadz_piket') {
    // Ustadz piket hanya punya 3 menu, semuanya muat di bilah bawah
    return { items: [ABSEN_MALAM, ABSEN_PAGI, JADWAL], showMenu: false };
  }
  return { items: [BERANDA, ABSEN_MALAM, ABSEN_PAGI, JADWAL], showMenu: true };
}

// Sesi yang sedang berlangsung, supaya tombol absen yang relevan langsung terlihat
function getSesiAktif(): NavigationTab | null {
  const jam = Number(
    new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' })
  );
  if (jam >= 4 && jam < 12) return 'kegiatan_pagi';
  if (jam >= 17 && jam < 22) return 'kegiatan_malam';
  return null;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentTab,
  onSelectTab,
  onOpenMenu,
  isMenuOpen,
  onOpenPiket,
  isPiketOpen = false,
  userRole = 'admin',
}) => {
  const { items, showMenu } = getItems(userRole);
  const showPiket = Boolean(onOpenPiket);
  // Bila tombol banyak, pakai label singkat agar tidak terpotong di layar sempit
  const pakaiSingkat = items.length + (showPiket ? 1 : 0) + (showMenu ? 1 : 0) > 5;
  const sesiAktif = getSesiAktif();

  const itemBase =
    'flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 pt-1.5 pb-1 cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-slate-900';

  return (
    <nav
      aria-label="Navigasi utama"
      className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t-2 border-slate-900 pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="flex items-stretch h-14 max-w-2xl mx-auto px-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          const isLive = sesiAktif === item.id;

          return (
            <React.Fragment key={item.id}>
            {item.id === 'jadwal_piket' && showPiket && (
              <li className="flex-1 min-w-0 flex">
                <button
                  type="button"
                  onClick={onOpenPiket}
                  aria-haspopup="dialog"
                  aria-expanded={isPiketOpen}
                  className={itemBase}
                >
                  <span
                    className={`flex items-center justify-center w-12 h-7 rounded-full border-2 border-slate-900 shadow-[1.5px_1.5px_0px_#1e293b] transition-colors ${
                      isPiketOpen ? 'bg-[#BBF7D0]' : 'bg-[#A7F3D0]'
                    }`}
                  >
                    <UserCheck className="w-[18px] h-[18px] text-slate-950" />
                  </span>
                  <span className="text-[10.5px] leading-tight font-black text-slate-950">Ustadz</span>
                </button>
              </li>
            )}
            <li className="flex-1 min-w-0 flex">
              <button
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={itemBase}
              >
                <span
                  className={`relative flex items-center justify-center w-12 h-7 rounded-full border-2 transition-colors ${
                    isActive
                      ? 'bg-[#FEF08A] border-slate-900 shadow-[1.5px_1.5px_0px_#1e293b]'
                      : 'bg-transparent border-transparent'
                  }`}
                >
                  <Icon className={`w-[18px] h-[18px] ${isActive ? 'text-slate-950' : 'text-slate-600'}`} />
                  {isLive && (
                    <span
                      className="absolute -top-0.5 right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span
                  className={`text-[10.5px] leading-tight truncate max-w-full px-0.5 ${
                    isActive ? 'font-black text-slate-950' : 'font-bold text-slate-600'
                  }`}
                >
                  {pakaiSingkat ? item.shortLabel : item.label}
                  {isLive && <span className="sr-only"> (sesi sedang berlangsung)</span>}
                </span>
              </button>
            </li>
            </React.Fragment>
          );
        })}

        {showMenu && (
          <li className="flex-1 min-w-0 flex">
            <button
              type="button"
              onClick={onOpenMenu}
              aria-expanded={isMenuOpen}
              aria-haspopup="dialog"
              className={itemBase}
            >
              <span
                className={`flex items-center justify-center w-12 h-7 rounded-full border-2 transition-colors ${
                  isMenuOpen
                    ? 'bg-[#BAE6FD] border-slate-900 shadow-[1.5px_1.5px_0px_#1e293b]'
                    : 'bg-transparent border-transparent'
                }`}
              >
                <Menu className={`w-[18px] h-[18px] ${isMenuOpen ? 'text-slate-950' : 'text-slate-600'}`} />
              </span>
              <span className={`text-[10.5px] leading-tight ${isMenuOpen ? 'font-black text-slate-950' : 'font-bold text-slate-600'}`}>
                Menu
              </span>
            </button>
          </li>
        )}
      </ul>
    </nav>
  );
};
