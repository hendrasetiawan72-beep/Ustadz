import type jsPDF from 'jspdf';
import { AppSettings } from '../types';
import { OFFICIAL_LOGO_URL } from './constants';
import { formatTanggal, formatWaktuCetak, parseISODate, todayISO } from './dates';
import { ReportTable, getSignatories } from './report';

export interface PDFReportOptions {
  table: ReportTable;
  settings: AppSettings;
}

export function formatDocumentDate(settings: AppSettings): { city: string; dateStr: string; fullTitimangsa: string } {
  const city = (settings.documentCity || 'Bawang').trim();
  let dateStr = formatTanggal(todayISO());
  if (settings.documentDateMode === 'manual' && settings.manualDocumentDate) {
    dateStr = parseISODate(settings.manualDocumentDate)
      ? formatTanggal(settings.manualDocumentDate)
      : settings.manualDocumentDate;
  }
  return { city, dateStr, fullTitimangsa: `${city}, ${dateStr}` };
}

// Cache logo agar tidak diunduh ulang setiap kali PDF dibuat
const logoCache = new Map<string, string | null>();

export async function getBase64ImageFromUrl(imageUrl: string): Promise<string | null> {
  if (!imageUrl) return null;
  if (logoCache.has(imageUrl)) return logoCache.get(imageUrl) ?? null;

  const result = await new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 200;
        canvas.height = img.naturalHeight || 200;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        // Latar putih agar logo transparan tidak menjadi hitam
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });

  let final = result;
  if (!final) {
    try {
      const res = await fetch(imageUrl, { mode: 'cors' });
      const blob = await res.blob();
      final = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch {
      final = null;
    }
  }

  logoCache.set(imageUrl, final);
  return final;
}

export async function generatePesantrenPDF(options: PDFReportOptions): Promise<jsPDF> {
  const { table, settings } = options;

  const [{ default: JsPDF }, autoTableModule] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const autoTable = (autoTableModule.default || autoTableModule) as any;

  const landscape = table.landscape;
  const doc = new JsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });

  const pageWidth = landscape ? 297 : 210;
  const pageHeight = landscape ? 210 : 297;
  const marginLeft = 20;
  const marginRight = 15;
  const marginTop = 15;
  const printableWidth = pageWidth - marginLeft - marginRight;
  const centerX = marginLeft + printableWidth / 2;

  const logo = await getBase64ImageFromUrl(settings.logoUrl || OFFICIAL_LOGO_URL);

  // ----- Kop surat -----
  const yStart = marginTop;
  if (logo) {
    try {
      doc.addImage(logo, logo.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', marginLeft, yStart, 20, 20);
    } catch {
      /* lewati logo bila gagal */
    }
  }
  const textX = marginLeft + 24 + (printableWidth - 24) / 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.institutionName || 'PONPES BAITUL ARQOM SMK MUHIBA', textX, yStart + 7, { align: 'center' });
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
  doc.text(settings.subTitle || 'SMK MUHAMMADIYAH BAWANG', textX, yStart + 12.5, { align: 'center' });

  const contact = [settings.address, settings.phone ? `Telp/WA: ${settings.phone}` : '', settings.email ? `Email: ${settings.email}` : '']
    .filter(Boolean)
    .join(' | ');
  if (contact) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(contact, textX, yStart + 17, { align: 'center' });
  }

  const lineY = yStart + 23;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.8);
  doc.line(marginLeft, lineY, pageWidth - marginRight, lineY);
  doc.setLineWidth(0.25);
  doc.line(marginLeft, lineY + 1.2, pageWidth - marginRight, lineY + 1.2);

  // ----- Judul -----
  let y = lineY + 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(table.title.toUpperCase(), centerX, y, { align: 'center' });
  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Periode: ${table.periodText}`, centerX, y, { align: 'center' });
  y += 7;

  // ----- Paragraf pembuka (opsional) -----
  if (table.intro) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    const baris = doc.splitTextToSize(table.intro, printableWidth) as string[];
    doc.text(baris, marginLeft, y);
    y += baris.length * 4.2 + 3;
  }

  // ----- Tabel (satu atau lebih bagian) -----
  const footerReserve = 14;
  table.sections.forEach((section) => {
    if (section.heading) {
      if (y > pageHeight - 40) {
        doc.addPage();
        y = marginTop + 5;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(section.heading, marginLeft, y);
      y += 3;
    }

    const body = section.rows.length > 0 ? section.rows : [[{ content: section.emptyText, colSpan: section.headers.length, styles: { halign: 'center', textColor: [100, 116, 139] } }]];
    const columnStyles: Record<number, { halign: 'left' | 'center' }> = {};
    section.align.forEach((a, i) => {
      columnStyles[i] = { halign: a };
    });

    autoTable(doc, {
      startY: y,
      head: [section.headers],
      body,
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.8, textColor: [15, 23, 42], lineColor: [148, 163, 184], lineWidth: 0.15, valign: 'middle' },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'center' },
      columnStyles,
      // Kolom tanda tangan: baris tinggi & nomor urut berselang-seling kiri/kanan
      didParseCell: (data) => {
        if (section.signatureCol === undefined || data.section !== 'body') return;
        data.cell.styles.minCellHeight = 14;
        if (data.column.index === section.signatureCol) {
          data.cell.styles.halign = data.row.index % 2 === 0 ? 'left' : 'right';
          data.cell.styles.valign = 'bottom';
        }
      },
      margin: { left: marginLeft, right: marginRight, top: marginTop, bottom: footerReserve },
    });
    // @ts-expect-error lastAutoTable ditambahkan oleh plugin autotable
    y = (doc.lastAutoTable?.finalY || y) + 8;
  });

  if (table.summary) {
    if (y > pageHeight - 30) {
      doc.addPage();
      y = marginTop + 5;
    }
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(table.summary, marginLeft, y - 2);
    y += 4;
  }

  // ----- Tanda tangan -----
  const sig = getSignatories(settings);
  const blockHeight = 38;
  if (y + blockHeight > pageHeight - footerReserve) {
    doc.addPage();
    y = marginTop + 6;
  }
  const leftX = marginLeft + 35;
  const rightX = pageWidth - marginRight - 35;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text('Mengetahui / Memeriksa,', leftX, y, { align: 'center' });
  doc.text(formatDocumentDate(settings).fullTitimangsa, rightX, y, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(sig.kiri.jabatan, leftX, y + 4.5, { align: 'center' });
  doc.text(sig.kanan.jabatan, rightX, y + 4.5, { align: 'center' });
  doc.text(sig.kiri.nama, leftX, y + 26, { align: 'center' });
  doc.text(sig.kanan.nama, rightX, y + 26, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`NBM: ${sig.kiri.nbm}`, leftX, y + 30, { align: 'center' });
  doc.text(`NBM: ${sig.kanan.nbm}`, rightX, y + 30, { align: 'center' });

  // ----- Footer & nomor halaman (sekali, setelah seluruh halaman jadi) -----
  const total = doc.getNumberOfPages();
  const waktu = formatWaktuCetak();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`${settings.institutionName || 'Ponpes Baitul Arqom'} | Dicetak ${waktu}`, marginLeft, pageHeight - 8);
    doc.text(`Halaman ${i} dari ${total}`, pageWidth - marginRight, pageHeight - 8, { align: 'right' });
  }

  return doc;
}
