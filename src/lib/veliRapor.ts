// ============================================================================
// Aşama 413: veli toplantısı raporu — PDF (jspdf + autotable, Türkçe yazı tipi) ve Excel.
//  İçerik sunucudan gelir ve rolüne göre süzülmüştür (sql/413): idare bütün sınıflar + öğretmen tablosu + bütün notlar;
//  öğretmen kendi sınıfları + yalnız kendi notları; gelmeyenler yalnız idare / sınıf öğretmenine.
//  Kütüphaneler yalnız indirme anında iner (tembel).
// ============================================================================
import { KONULAR, konuAd, saatYazi, toplantiGunu } from './veliRandevu';

export interface RaporOzet {
  toplanti: { ad: string; tarih: string; bas_saat: number; bit_saat: number; son_saat?: number; kapasite: number; durum: string };
  idare: boolean;
  /** Aşama 414: konu → memnun / şikâyet sayısı (kişinin görebildiği notlardan) */
  memnuniyet?: Record<string, { memnun: number; sikayet: number }>;
  siniflar: Array<{ id: string; ad: string; ogrenci: number; davet: number; randevu: number; gelen: number; saatler: number[]; gelmeyen: Array<{ ad: string; no: string; saat: number }> | null }>;
  ogretmenler: Array<{ ad: string; gorusme: number; notlu: number; aktarilan: number; bitti_at: string | null }> | null;
}
export interface RaporNot {
  ogrenci: string;
  no: string;
  sinif: string;
  ogretmen: string;
  gorusulen: string;
  notu: string;
  zaman: string;
  aktarilan: Array<'idare' | 'rehberlik'>;
  memnun?: string[];
  sikayet?: string[];
}

/** "Memnun: Eğitim, Yemekler · Şikâyet: Servis" (boşsa '') */
export function konuYazi(memnun?: string[], sikayet?: string[]): string {
  const p: string[] = [];
  if (memnun?.length) p.push(`Memnun: ${memnun.map(konuAd).join(', ')}`);
  if (sikayet?.length) p.push(`Şikâyet: ${sikayet.map(konuAd).join(', ')}`);
  return p.join(' · ');
}
const yuzde = (n: number, t: number) => (t > 0 ? `%${Math.round((100 * n) / t)}` : '—');
const AKTAR = { idare: 'İdare', rehberlik: 'Rehberlik' } as const;
const saatTR = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';

/** Rapor tabloları (PDF ve Excel aynı veriden) */
export function raporTablolari(o: RaporOzet, notlar: RaporNot[]) {
  // Aşama 414: taban saatler hep; ek saat (13:00 sonrası) yalnız randevu varsa sütun olur
  const son = o.toplanti.son_saat ?? o.toplanti.bit_saat;
  const saatler = Array.from({ length: son - o.toplanti.bas_saat }, (_, i) => o.toplanti.bas_saat + i).filter(
    (h, i) => h < o.toplanti.bit_saat || o.siniflar.some((c) => (c.saatler?.[i] ?? 0) > 0)
  );
  const sIdx = (h: number) => h - o.toplanti.bas_saat;
  const top = o.siniflar.reduce((a, c) => ({ ogrenci: a.ogrenci + c.ogrenci, davet: a.davet + c.davet, randevu: a.randevu + c.randevu, gelen: a.gelen + c.gelen }), { ogrenci: 0, davet: 0, randevu: 0, gelen: 0 });
  return {
    baslik: `${o.toplanti.ad} · ${toplantiGunu(o.toplanti.tarih)}`,
    ozet: [
      ['Davet edilen', String(top.davet)],
      ['Randevu alan', `${top.randevu} (${yuzde(top.randevu, top.davet)})`],
      ['Gelen veli', `${top.gelen} (${yuzde(top.gelen, top.randevu)})`],
      ['Sınıf', String(o.siniflar.length)],
    ],
    sinifBaslik: ['Sınıf', 'Öğrenci', 'Davet', 'Randevu', 'Gelen', 'Gelen %', ...saatler.map(saatYazi)],
    sinifSatir: [
      ...o.siniflar.map((c) => [c.ad, c.ogrenci, c.davet, c.randevu, c.gelen, yuzde(c.gelen, c.randevu), ...saatler.map((h) => c.saatler?.[sIdx(h)] ?? 0)].map(String)),
      ['Toplam', top.ogrenci, top.davet, top.randevu, top.gelen, yuzde(top.gelen, top.randevu), ...saatler.map((h) => o.siniflar.reduce((n, c) => n + (c.saatler?.[sIdx(h)] ?? 0), 0))].map(String),
    ],
    ogretmenBaslik: ['Öğretmen', 'Görüşme', 'Not', 'Aktarılan', 'Masa'],
    ogretmenSatir: (o.ogretmenler || []).map((t) => [t.ad, String(t.gorusme), String(t.notlu), String(t.aktarilan), t.bitti_at ? `Bitti ${saatTR(t.bitti_at)}` : 'Açık']),
    gelmeyenBaslik: ['Sınıf', 'No', 'Öğrenci', 'Randevu'],
    gelmeyenSatir: o.siniflar.flatMap((c) => (c.gelmeyen || []).map((g) => [c.ad, g.no, g.ad, saatYazi(g.saat)])),
    memnuniyetBaslik: ['Konu', 'Memnun', 'Şikâyetçi'],
    memnuniyetSatir: o.memnuniyet ? KONULAR.map((k) => [k.ad, String(o.memnuniyet?.[k.k]?.memnun ?? 0), String(o.memnuniyet?.[k.k]?.sikayet ?? 0)]) : [],
    notBaslik: ['Sınıf', 'Öğrenci', 'Öğretmen', 'Kiminle', 'Not', 'Memnun / şikâyet', 'Aktarılan'],
    notSatir: notlar.map((n) => [
      n.sinif,
      `${n.ogrenci}${n.no ? ` (${n.no})` : ''}`,
      n.ogretmen,
      n.gorusulen,
      n.notu || '—',
      konuYazi(n.memnun, n.sikayet),
      n.aktarilan.map((h) => AKTAR[h]).join(', '),
    ]),
  };
}

const dosyaKoku = (o: RaporOzet) => `veli-toplantisi-${o.toplanti.tarih}`;

export async function raporPdf(o: RaporOzet, notlar: RaporNot[], kurumAd: string, dosyaAdi = `${dosyaKoku(o)}.pdf`): Promise<ArrayBuffer | void> {
  const [a, b, c] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./pdfFonts')]);
  const doc = new a.jsPDF({ unit: 'pt', format: 'a4' });
  const autoTable = b.default;
  const F = c.registerTurkishPdfFont(doc) ? c.PDF_FONT : 'helvetica';
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 32;
  const t = raporTablolari(o, notlar);
  const stil = { font: F, fontSize: 8.5, textColor: 20, lineColor: 210, lineWidth: 0.5, cellPadding: 4, overflow: 'linebreak' as const };
  const bas = { font: F, fontStyle: 'bold' as const, fillColor: [238, 241, 247] as [number, number, number], textColor: 20 };
  let y = 44;
  doc.setFont(F, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(kurumAd || 'biliredu', M, y);
  y += 18;
  doc.setFont(F, 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15);
  doc.text(t.baslik, M, y);
  y += 10;
  autoTable(doc, { startY: y + 6, margin: { left: M, right: M }, body: t.ozet, theme: 'plain', styles: { ...stil, fontSize: 10 }, columnStyles: { 0: { cellWidth: 120, textColor: 90 }, 1: { fontStyle: 'bold' } } });
  const sonra = (bosluk = 18) => ((doc as any).lastAutoTable?.finalY || y) + bosluk;
  const baslik = (yazi: string, yy: number) => {
    if (yy > H - 80) {
      doc.addPage();
      yy = 48;
    }
    doc.setFont(F, 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15);
    doc.text(yazi, M, yy);
    return yy + 6;
  };
  y = baslik('Sınıflar ve saatler', sonra());
  autoTable(doc, { startY: y, margin: { left: M, right: M }, head: [t.sinifBaslik], body: t.sinifSatir, theme: 'grid', styles: stil, headStyles: bas, didParseCell: (d: any) => {
      if (d.section === 'body' && d.row.index === t.sinifSatir.length - 1) d.cell.styles.fontStyle = 'bold';
    } });
  if (t.ogretmenSatir.length) {
    y = baslik('Öğretmenler', sonra());
    autoTable(doc, { startY: y, margin: { left: M, right: M }, head: [t.ogretmenBaslik], body: t.ogretmenSatir, theme: 'grid', styles: stil, headStyles: bas });
  }
  if (t.memnuniyetSatir.some((r) => r[1] !== '0' || r[2] !== '0')) {
    y = baslik('Veli memnuniyeti (konu başına veli sayısı)', sonra());
    autoTable(doc, { startY: y, margin: { left: M, right: M }, head: [t.memnuniyetBaslik], body: t.memnuniyetSatir, theme: 'grid', styles: stil, headStyles: bas, tableWidth: 300 });
  }
  if (t.gelmeyenSatir.length) {
    y = baslik('Randevu alıp gelmeyenler', sonra());
    autoTable(doc, { startY: y, margin: { left: M, right: M }, head: [t.gelmeyenBaslik], body: t.gelmeyenSatir, theme: 'grid', styles: stil, headStyles: bas });
  }
  y = baslik(o.idare ? 'Görüşme notları' : 'Görüşme notlarım', sonra());
  if (t.notSatir.length)
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: [t.notBaslik],
      body: t.notSatir,
      theme: 'grid',
      styles: stil,
      headStyles: bas,
      columnStyles: { 0: { cellWidth: 34 }, 1: { cellWidth: 82 }, 2: { cellWidth: 62 }, 3: { cellWidth: 42 }, 5: { cellWidth: 84 }, 6: { cellWidth: 50 } },
    });
  else {
    doc.setFont(F, 'normal');
    doc.setFontSize(9);
    doc.text('Not yok.', M, y + 12);
  }
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    doc.setPage(p);
    doc.setFont(F, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`${t.baslik} · ${p} / ${n}`, W / 2, H - 18, { align: 'center' });
  }
  if (!dosyaAdi) return doc.output('arraybuffer');
  doc.save(dosyaAdi);
}

export async function raporExcel(o: RaporOzet, notlar: RaporNot[]): Promise<void> {
  const XLSX = await import('xlsx');
  const t = raporTablolari(o, notlar);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[t.baslik], [], ...t.ozet, [], t.sinifBaslik, ...t.sinifSatir]), 'Özet');
  if (t.ogretmenSatir.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([t.ogretmenBaslik, ...t.ogretmenSatir]), 'Öğretmenler');
  if (t.gelmeyenSatir.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([t.gelmeyenBaslik, ...t.gelmeyenSatir]), 'Gelmeyenler');
  if (t.memnuniyetSatir.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([t.memnuniyetBaslik, ...t.memnuniyetSatir]), 'Memnuniyet');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([t.notBaslik, ...t.notSatir]), 'Notlar');
  XLSX.writeFile(wb, `${dosyaKoku(o)}.xlsx`);
}

/** Rehberlik / idare: kendisine yönlendirilen notların PDF'i (ekrandaki liste; sunucu zaten süzmüş) */
export async function yonlendirilenPdf(
  satirlar: Array<{ ogrenci: string; sinif: string; kaynak: string; ogretmen: string; gorusulen: string; notu: string; zaman: string }>,
  kurumAd: string
): Promise<void> {
  const [a, b, c] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./pdfFonts')]);
  const doc = new a.jsPDF({ unit: 'pt', format: 'a4' });
  const F = c.registerTurkishPdfFont(doc) ? c.PDF_FONT : 'helvetica';
  doc.setFont(F, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(kurumAd || 'biliredu', 32, 44);
  doc.setFont(F, 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15);
  doc.text('Size yönlendirilen veli notları', 32, 62);
  b.default(doc, {
    startY: 76,
    margin: { left: 32, right: 32 },
    head: [['Tarih', 'Öğrenci', 'Kaynak', 'Öğretmen', 'Kiminle', 'Not']],
    body: satirlar.map((s) => [s.zaman, `${s.ogrenci} · ${s.sinif}`, s.kaynak, s.ogretmen, s.gorusulen, s.notu || '—']),
    theme: 'grid',
    styles: { font: F, fontSize: 8.5, textColor: 20, lineColor: 210, lineWidth: 0.5, cellPadding: 4, overflow: 'linebreak' },
    headStyles: { font: F, fontStyle: 'bold', fillColor: [238, 241, 247], textColor: 20 },
    columnStyles: { 0: { cellWidth: 62 }, 1: { cellWidth: 96 }, 2: { cellWidth: 56 }, 3: { cellWidth: 70 }, 4: { cellWidth: 50 } },
  });
  doc.save('yonlendirilen-veli-notlari.pdf');
}

/** Aşama 414: idare takibi — aylık veli araması, sınıf (sınıf öğretmeni) başına özet PDF. Sayılar ekrandaki tabloyla aynı
 *  kaynaktan (veli_okul_tablosu); not metni yok. */
export async function aramaOkulPdf(
  ayAd: string,
  siniflar: Array<{ ad: string; ogretmen_ad: string; toplam: number; gorusuldu: number; gorusulemedi: number; aranmadi: number; yonlendirilen: number }>,
  kurumAd: string,
  dosyaAdi: string
): Promise<void> {
  const [a, b, c] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./pdfFonts')]);
  const doc = new a.jsPDF({ unit: 'pt', format: 'a4' });
  const F = c.registerTurkishPdfFont(doc) ? c.PDF_FONT : 'helvetica';
  const top = siniflar.reduce(
    (t, s) => ({ toplam: t.toplam + s.toplam, gorusuldu: t.gorusuldu + s.gorusuldu, gorusulemedi: t.gorusulemedi + s.gorusulemedi, aranmadi: t.aranmadi + s.aranmadi, yonlendirilen: t.yonlendirilen + s.yonlendirilen }),
    { toplam: 0, gorusuldu: 0, gorusulemedi: 0, aranmadi: 0, yonlendirilen: 0 }
  );
  const yuzde = (x: number, y: number) => (y ? `%${Math.round((x / y) * 100)}` : '—');
  doc.setFont(F, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(kurumAd || 'biliredu', 32, 44);
  doc.setFont(F, 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15);
  doc.text(`Aylık veli araması · ${ayAd}`, 32, 62);
  doc.setFont(F, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(70);
  doc.text(`${siniflar.length} sınıf · ${top.toplam} öğrenci · görüşülen ${top.gorusuldu} (${yuzde(top.gorusuldu, top.toplam)}) · görüşülemedi ${top.gorusulemedi} · aranmadı ${top.aranmadi}`, 32, 78);
  b.default(doc, {
    startY: 90,
    margin: { left: 32, right: 32 },
    head: [['Sınıf', 'Sınıf öğretmeni', 'Öğrenci', 'Görüşüldü', 'Görüşülemedi', 'Aranmadı', 'Yönlendirilen', 'Oran']],
    body: [
      ...siniflar.map((s) => [s.ad, s.ogretmen_ad || '—', String(s.toplam), String(s.gorusuldu), String(s.gorusulemedi), String(s.aranmadi), String(s.yonlendirilen), yuzde(s.gorusuldu, s.toplam)]),
      ['Toplam', '', String(top.toplam), String(top.gorusuldu), String(top.gorusulemedi), String(top.aranmadi), String(top.yonlendirilen), yuzde(top.gorusuldu, top.toplam)],
    ],
    theme: 'grid',
    styles: { font: F, fontSize: 8.5, textColor: 20, lineColor: 210, lineWidth: 0.5, cellPadding: 4, overflow: 'linebreak' },
    headStyles: { font: F, fontStyle: 'bold', fillColor: [238, 241, 247], textColor: 20 },
    columnStyles: { 0: { cellWidth: 52 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },
    didParseCell: (d) => {
      if (d.section === 'body' && d.row.index === siniflar.length) d.cell.styles.fontStyle = 'bold';
    },
  });
  doc.save(dosyaAdi);
}

// ============================================================================
// Aşama 621: NOT PDF'LERİ
//  aramaNotlariPdf: aylık aramanın görüşme notları (öğretmen: kendi sınıfları ve yalnız kendi kayıtları; idare: seçilen
//   sınıf, bütün kayıtlar). İçerik ekranda görünenle aynı veriden (veli_arama_listesi / veli_sinif_kayitlari).
//  donemNotlariPdf: dönemin veli toplantısı notları; toplantı › sınıf sınıf. Notlar veli_toplanti_rapor_notlar'dan
//   (öğretmen yalnız kendi notunu, idare hepsini görür; süzgeç sunucuda).
// ============================================================================
export interface AramaNotSatiri {
  no: string;
  ad: string;
  sinif?: string;
  durum: string;
  kayitlar: Array<{ durum: string; gorusulen: string; notu: string; created_at: string; ogretmen_ad?: string; tekrar_tarihi: string | null; yonlendirme: Array<{ hedef: 'idare' | 'rehberlik' }> }>;
}
const tarihTR = (iso: string) =>
  iso ? new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short' }).format(new Date(iso)) : '';

async function notPdfHazirla(kurumAd: string, baslik: string, alt: string) {
  const [a, b, c] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./pdfFonts')]);
  const doc = new a.jsPDF({ unit: 'pt', format: 'a4' });
  const F = c.registerTurkishPdfFont(doc) ? c.PDF_FONT : 'helvetica';
  doc.setFont(F, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(kurumAd || 'biliredu', 32, 44);
  doc.setFont(F, 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15);
  doc.text(baslik, 32, 62);
  doc.setFont(F, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(70);
  doc.text(alt, 32, 78);
  const stil = { font: F, fontSize: 8.5, textColor: 20, lineColor: 210, lineWidth: 0.5, cellPadding: 4, overflow: 'linebreak' as const };
  const bas = { font: F, fontStyle: 'bold' as const, fillColor: [238, 241, 247] as [number, number, number], textColor: 20 };
  const H = doc.internal.pageSize.getHeight();
  const W = doc.internal.pageSize.getWidth();
  const bolum = (yazi: string, yy: number) => {
    if (yy > H - 90) {
      doc.addPage();
      yy = 48;
    }
    doc.setFont(F, 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15);
    doc.text(yazi, 32, yy);
    return yy + 6;
  };
  const bitir = (dosya: string) => {
    const n = doc.getNumberOfPages();
    for (let p = 1; p <= n; p++) {
      doc.setPage(p);
      doc.setFont(F, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(120);
      doc.text(`${baslik} · ${p} / ${n}`, W / 2, H - 18, { align: 'center' });
    }
    doc.save(dosya);
  };
  return { doc, autoTable: b.default, F, stil, bas, bolum, bitir, sonY: (v: number) => ((doc as any).lastAutoTable?.finalY || v) + 20 };
}

export async function aramaNotlariPdf(baslik: string, alt: string, satirlar: AramaNotSatiri[], kurumAd: string, dosyaAdi: string, ogretmenGoster: boolean): Promise<void> {
  const p = await notPdfHazirla(kurumAd, baslik, alt);
  const DURUM_AD: Record<string, string> = { gorusuldu: 'Görüşüldü', gorusulemedi: 'Ulaşılamadı', geldi: 'Geldi' };
  const body = satirlar.flatMap((o) =>
    o.kayitlar.length
      ? o.kayitlar.map((k, i) => [
          i ? '' : o.no,
          i ? '' : `${o.ad}${o.sinif ? ` (${o.sinif})` : ''}`,
          `${tarihTR(k.created_at)} · ${DURUM_AD[k.durum] || k.durum}${k.gorusulen ? ` · ${k.gorusulen}` : ''}${k.tekrar_tarihi ? ` · tekrar ${k.tekrar_tarihi.slice(8, 10)}.${k.tekrar_tarihi.slice(5, 7)}` : ''}`,
          k.notu || '—',
          ...(ogretmenGoster ? [k.ogretmen_ad || ''] : []),
          k.yonlendirme.map((y) => AKTAR[y.hedef]).join(', '),
        ])
      : [[o.no, `${o.ad}${o.sinif ? ` (${o.sinif})` : ''}`, o.durum === 'aranmadi' ? 'Aranmadı' : '', '—', ...(ogretmenGoster ? [''] : []), '']]
  );
  p.autoTable(p.doc, {
    startY: 90,
    margin: { left: 32, right: 32 },
    head: [['No', 'Öğrenci', 'Görüşme', 'Not', ...(ogretmenGoster ? ['Öğretmen'] : []), 'Aktarılan']],
    body,
    theme: 'grid',
    styles: p.stil,
    headStyles: p.bas,
    columnStyles: ogretmenGoster
      ? { 0: { cellWidth: 28 }, 1: { cellWidth: 90 }, 2: { cellWidth: 96 }, 4: { cellWidth: 62 }, 5: { cellWidth: 50 } }
      : { 0: { cellWidth: 28 }, 1: { cellWidth: 96 }, 2: { cellWidth: 110 }, 4: { cellWidth: 56 } },
  });
  p.bitir(dosyaAdi);
}

export async function donemNotlariPdf(
  baslik: string,
  toplantilar: Array<{ ad: string; tarih: string; notlar: RaporNot[]; gelmeyen: Array<{ sinif: string; no: string; ad: string }> }>,
  idare: boolean,
  kurumAd: string,
  dosyaAdi: string
): Promise<void> {
  const notSay = toplantilar.reduce((n, t) => n + t.notlar.length, 0);
  const p = await notPdfHazirla(kurumAd, baslik, `${toplantilar.length} toplantı · ${notSay} görüşme notu${idare ? '' : ' (yalnız sizin notlarınız)'}`);
  let y = 96;
  if (!toplantilar.length) {
    p.doc.text('Bu dönemde veli toplantısı yok.', 32, y);
  }
  for (const t of toplantilar) {
    y = p.bolum(`${t.ad} · ${toplantiGunu(t.tarih)}`, y);
    const siniflar = [...new Set(t.notlar.map((n) => n.sinif))];
    if (!siniflar.length) {
      p.doc.setFont(p.F, 'normal');
      p.doc.setFontSize(9);
      p.doc.text('Not yok.', 32, y + 12);
      y += 30;
    }
    for (const sf of siniflar) {
      y = p.bolum(sf || 'Sınıf', y + 8);
      p.autoTable(p.doc, {
        startY: y,
        margin: { left: 32, right: 32 },
        head: [['No', 'Öğrenci', 'Kiminle', 'Not', 'Memnun / şikâyet', ...(idare ? ['Öğretmen'] : []), 'Aktarılan']],
        body: t.notlar
          .filter((n) => n.sinif === sf)
          .map((n) => [n.no, n.ogrenci, n.gorusulen, n.notu || '—', konuYazi(n.memnun, n.sikayet), ...(idare ? [n.ogretmen] : []), n.aktarilan.map((h) => AKTAR[h]).join(', ')]),
        theme: 'grid',
        styles: p.stil,
        headStyles: p.bas,
        columnStyles: { 0: { cellWidth: 26 }, 1: { cellWidth: 80 }, 2: { cellWidth: 44 }, 4: { cellWidth: 74 }, ...(idare ? { 5: { cellWidth: 60 }, 6: { cellWidth: 46 } } : { 5: { cellWidth: 50 } }) },
      });
      y = p.sonY(y);
    }
    if (t.gelmeyen.length) {
      y = p.bolum('Randevu alıp gelmeyenler', y);
      p.autoTable(p.doc, {
        startY: y,
        margin: { left: 32, right: 32 },
        head: [['Sınıf', 'No', 'Öğrenci']],
        body: t.gelmeyen.map((g) => [g.sinif, g.no, g.ad]),
        theme: 'grid',
        styles: p.stil,
        headStyles: p.bas,
        tableWidth: 300,
      });
      y = p.sonY(y);
    }
  }
  p.bitir(dosyaAdi);
}
