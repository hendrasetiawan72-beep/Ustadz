import React from 'react';
import { ChevronRight, Compass, Calendar, Zap, Sun, Moon } from 'lucide-react';
import { NavigationTab, MENU_ITEMS } from './Sidebar';
import { AppSettings, UserRole } from '../types';
import { formatTanggal, todayISO } from '../lib/dates';

interface SubHeaderProps {
  currentTab: NavigationTab;
  // Properti lama dipertahankan opsional agar pemanggil tidak perlu diubah
  settings?: AppSettings;
  userRole?: UserRole;
  isSupabaseLive?: boolean;
}

export const SubHeader: React.FC<SubHeaderProps> = ({
  currentTab,
}) => {
  const currentItem = MENU_ITEMS.find((m) => m.id === currentTab);
  const CurrentIcon = currentItem?.icon || Compass;

  const currentHour = new Date().getHours();
  const isMorningSession = currentHour >= 4 && currentHour < 12;
  const isNightSession = currentHour >= 17 && currentHour < 22;

  return (
    <div className="no-print bg-white border-b-2 border-slate-900 px-3 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs text-slate-950 shadow-xs shrink-0 z-20">
      {/* Kiri: breadcrumb & halaman aktif (boleh terpotong, tidak pernah menabrak sisi kanan) */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <div className="hidden md:flex items-center gap-1.5 text-slate-700 font-bold text-[11px] shrink-0">
          <span>Baitul Arqom</span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border-1.5 border-slate-900 rounded-lg text-slate-950 font-black shadow-[1.5px_1.5px_0px_#1e293b] min-w-0">
          <CurrentIcon className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span className="text-xs truncate">{currentItem?.label || 'Modul Sistem'}</span>
        </div>

        {currentItem?.badge && (
          <span className="hidden lg:inline-flex shrink-0 items-center gap-1 text-[9px] px-2 py-0.5 rounded-md font-black bg-[#BAE6FD] text-sky-950 border-1.5 border-slate-900 shadow-[1.5px_1.5px_0px_#1e293b] uppercase tracking-wider">
            <Zap className="w-2.5 h-2.5 text-amber-600 fill-amber-500" />
            {currentItem.badge}
          </span>
        )}
      </div>

      {/* Kanan: sesi aktif & tanggal hari ini */}
      <div className="flex items-center gap-1.5 text-[11px] font-bold shrink-0">
        {isMorningSession && (
          <div className="flex items-center gap-1 px-2 py-0.5 bg-white border-1.5 border-slate-900 rounded-full text-amber-950" title="Sesi Pagi">
            <Sun className="w-3 h-3 text-amber-600" />
            <span className="hidden sm:inline text-[10px] font-extrabold">Sesi Pagi</span>
          </div>
        )}
        {isNightSession && (
          <div className="flex items-center gap-1 px-2 py-0.5 bg-white border-1.5 border-slate-900 rounded-full text-purple-950" title="Sesi Malam">
            <Moon className="w-3 h-3 text-purple-700" />
            <span className="hidden sm:inline text-[10px] font-extrabold">Sesi Malam</span>
          </div>
        )}
        <div className="flex items-center gap-1.5 px-2.5 py-0.5 bg-[#BAE6FD] border-1.5 border-slate-900 rounded-full text-sky-950">
          <Calendar className="w-3 h-3 text-sky-800 shrink-0" />
          <span className="text-[10px] font-black whitespace-nowrap sm:hidden">{formatTanggal(todayISO(), 'pendek')}</span>
          <span className="text-[10px] font-black whitespace-nowrap hidden sm:inline">{formatTanggal(todayISO(), 'hari')}</span>
        </div>
      </div>
    </div>
  );
};
