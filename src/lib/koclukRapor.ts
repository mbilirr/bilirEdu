// ============================================================================
// Aşama 492: KOÇLUK GRUBU RAPORU — PDF (jspdf + autotable, Türkçe yazı tipi) ve Excel (biçimli xlsx).
//  Koç görüşmesi için: grubun her düzeyi ayrı bölüm (karşılaştırma yalnız düzey içinde). İçerik ekrandakiyle AYNI
//  kaynaktan (kocluk_grup_ozet, sql/491): denemeler ve grup ortalaması, öğrenciler (son netler, son puan, hedef, değişim,
//  son 14 gün soru, uyarılar), grupta en zayıf kazanımlar. Sıralama listesi yoktur (sınıf ve ada göre).
//  İletişim bilgisi (telefon, e-posta, veli) raporda YOK. Kütüphaneler yalnız indirme anında iner (tembel).
// ============================================================================
import {
  duzeyinZayiflari, duzeylerYazisi, grupOrtalamasi, hedefeKalan, kisaTarih, netDegisimi, netYaz, farkYaz, ozetSayilari, puanYaz, tabloSirasi, uyariAciklamasi, zayifOran,
  type KoclukGrup, type KoclukOzet,
} from './kocluk';

export interface RaporBolumu {
  duzey: number;
  baslik: string;
  ozet: string[];
  sinavBaslik: string[];
  sinavSatir: string[][];
  ogrBaslik: string[];
  ogrSatir: string[][];
  zayifBaslik: string[];
  zayifSatir: string[][];
}
export interface KoclukRaporu {
  baslik: string;
  alt: string;
  tarih: string;
  bolumler: RaporBolumu[];
  not: string;
}

const duzeyNo = (d: number | null | undefined) => Number(d ?? 0);

/** Saf: raporun bütün tabloları (PDF ve Excel aynı tabloyu yazar; sınanabilir) */
export function raporTablolari(grup: Pick<KoclukGrup, 'ad' | 'koc_ad'>, ozet: KoclukOzet, bugun: string): KoclukRaporu {
  const duzeyler = [...ozet.duzeyler].map((d) => ({ ...d, duzey: duzeyNo(d.duzey) })).sort((a, b) => a.duzey - b.duzey);
  const bolumler: RaporBolumu[] = duzeyler.map((d) => {
    const ogr = tabloSirasi(ozet.ogrenciler.filter((o) => duzeyNo(o.duzey) === d.duzey));
    const say = ozetSayilari(ogr);
    const ort = grupOrtalamasi(d);
    const sinavlar = d.sinavlar;
    const ozetSatir = [
      `${ogr.length} öğrenci`,
      ozet.deneme_acik ? `Grup ortalaması ${netYaz(ort.son)} net${ort.fark !== null ? ` (önceki denemeye göre ${farkYaz(ort.fark)})` : ''}` : '',
      ozet.deneme_acik && say.hedefli ? `Hedefe ulaşan ${say.hedefte} / ${say.hedefli}` : '',
      ozet.soru_acik ? `Son 14 günde soru çözen ${say.soruCozen} / ${say.n}` : '',
      `Uyarılı öğrenci ${say.dikkat}`,
    ].filter(Boolean);
    const netSutun = ozet.deneme_acik ? sinavlar.map((s, i) => kisaTarih(s.tarih) || `D${i + 1}`) : [];
    const ogrBaslik = ['Öğrenci', 'Sınıf', ...netSutun, ...(ozet.deneme_acik ? ['Değişim', 'Son puan', 'Hedef'] : []), ...(ozet.soru_acik ? ['Soru (14 gün)'] : []), 'Uyarılar'];
    const ogrSatir = ogr.map((o) => {
      const kalan = hedefeKalan(o);
      return [
        o.ad,
        o.sinif || '',
        ...(ozet.deneme_acik ? sinavlar.map((_, i) => (o.net[i] == null ? '–' : netYaz(o.net[i]))) : []),
        ...(ozet.deneme_acik
          ? [farkYaz(netDegisimi(o.net)), puanYaz(o.puan), o.hedef == null ? '–' : `${puanYaz(o.hedef)}${kalan !== null ? (kalan <= 0 ? ' (hedefte)' : ` (${puanYaz(kalan)} kaldı)`) : ''}`]
          : []),
        ...(ozet.soru_acik ? [String(o.soru ?? 0)] : []),
        o.uyarilar.length ? o.uyarilar.map(uyariAciklamasi).join('; ') : '–',
      ];
    });
    return {
      duzey: d.duzey,
      baslik: d.duzey ? `${d.duzey}. sınıf` : 'Düzeyi belirsiz',
      ozet: ozetSatir,
      sinavBaslik: ['Deneme', 'Tarih', 'Giren', 'Grup ortalaması (net)'],
      sinavSatir: ozet.deneme_acik ? [...sinavlar].reverse().map((s) => [s.ad, kisaTarih(s.tarih), `${s.katilan} / ${d.n}`, netYaz(s.ort)]) : [],
      ogrBaslik,
      ogrSatir,
      zayifBaslik: ['Ders', 'Kazanım', 'Doğru %', 'Doğru / Yanlış / Boş'],
      zayifSatir: ozet.deneme_acik
        ? duzeyinZayiflari(ozet, d.duzey).map((z) => [z.ders, [z.kod, z.ad].filter(Boolean).join(' '), `%${zayifOran(z)}`, `${z.dogru} / ${z.yanlis} / ${z.bos}`])
        : [],
    };
  });
  return {
    baslik: `Koçluk grubu raporu · ${grup.ad}`,
    alt: [duzeylerYazisi(duzeyler.map((d) => d.duzey)), `${ozet.ogrenciler.length} öğrenci`, grup.koc_ad ? `Koç: ${grup.koc_ad}` : ''].filter(Boolean).join(' · '),
    tarih: bugun,
    bolumler,
    not: 'Yalnız yayımlanmış denemeler sayılır; net karşılaştırması aynı sınıf düzeyinde yapılır. Uyarılar: art arda düşüş, hedef puanın 30 puan altı, 14 gün soru girişi yok, son 3 denemenin 2’sine girmeme. Kazanım: son 3 deneme, boş da başarısız sayılır.',
  };
}

/** Dosya adı: "kocluk-lgs-koclugu-2026-12-03" */
export function raporDosyaKoku(ad: string, bugun: string): string {
  const k = ad
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `kocluk-${k || 'grup'}-${bugun}`;
}

export async function koclukRaporPdf(r: KoclukRaporu, kurumAd: string, dosya: string): Promise<void> {
  const [a, b, c] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./pdfFonts')]);
  const doc = new a.jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const F = c.registerTurkishPdfFont(doc) ? c.PDF_FONT : 'helvetica';
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 32;
  const stil = { font: F, fontSize: 8, textColor: 20, lineColor: 210, lineWidth: 0.5, cellPadding: 3.5, overflow: 'linebreak' as const };
  const bas = { font: F, fontStyle: 'bold' as const, fillColor: [238, 241, 247] as [number, number, number], textColor: 20 };
  const sonY = () => ((doc as any).lastAutoTable?.finalY as number | undefined) ?? 0;
  const yer = (y: number, gerek = 60) => {
    if (y + gerek > H - 40) {
      doc.addPage();
      return 44;
    }
    return y;
  };
  const altBaslik = (yazi: string, y: number) => {
    const yy = yer(y);
    doc.setFont(F, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15);
    doc.text(yazi, M, yy);
    return yy + 6;
  };

  doc.setFont(F, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90);
  doc.text(`${kurumAd || 'biliredu'} · ${r.tarih}`, M, 40);
  doc.setFont(F, 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15);
  doc.text(r.baslik, M, 58);
  doc.setFont(F, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(70);
  doc.text(r.alt, M, 73);
  let y = 88;
  r.bolumler.forEach((bl, i) => {
    if (i > 0) {
      doc.addPage();
      y = 44;
    }
    y = yer(y, 80);
    doc.setFont(F, 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15);
    doc.text(bl.baslik, M, y);
    doc.setFont(F, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(70);
    doc.text(doc.splitTextToSize(bl.ozet.join(' · '), W - 2 * M), M, y + 15);
    y += 28;
    if (bl.sinavSatir.length) {
      y = altBaslik('Denemeler', y + 6);
      b.default(doc, { startY: y, margin: { left: M, right: M }, head: [bl.sinavBaslik], body: bl.sinavSatir, theme: 'grid', styles: stil, headStyles: bas, tableWidth: 420 });
      y = sonY() + 18;
    }
    y = altBaslik('Öğrenciler', y);
    b.default(doc, { startY: y, margin: { left: M, right: M }, head: [bl.ogrBaslik], body: bl.ogrSatir.length ? bl.ogrSatir : [[ 'Öğrenci yok' ]], theme: 'grid', styles: stil, headStyles: bas, columnStyles: { 0: { cellWidth: 110 }, [bl.ogrBaslik.length - 1]: { cellWidth: 170 } } });
    y = sonY() + 18;
    if (bl.zayifSatir.length) {
      y = altBaslik('Grupta en zayıf kazanımlar (son 3 deneme)', y);
      b.default(doc, { startY: y, margin: { left: M, right: M }, head: [bl.zayifBaslik], body: bl.zayifSatir, theme: 'grid', styles: stil, headStyles: bas, columnStyles: { 0: { cellWidth: 90 }, 2: { cellWidth: 60, halign: 'right' }, 3: { cellWidth: 110 } } });
      y = sonY() + 18;
    }
  });
  y = yer(y, 30);
  doc.setFont(F, 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(110);
  doc.text(doc.splitTextToSize(r.not, W - 2 * M), M, y);
  const n = doc.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    doc.setPage(p);
    doc.setFont(F, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`${r.baslik} · ${p} / ${n}`, W / 2, H - 18, { align: 'center' });
  }
  doc.save(`${dosya}.pdf`);
}

export async function koclukRaporExcel(r: KoclukRaporu, dosya: string): Promise<void> {
  const { downloadStyledXlsx, safeSheetName } = await import('./xlsxStyled');
  const kullanilan = new Set<string>();
  const sayfalar = r.bolumler.map((bl) => {
    const rows: any[][] = [
      [{ v: r.baslik, s: 'title' }],
      [r.alt],
      [{ v: `${bl.baslik} · ${bl.ozet.join(' · ')}`, s: 'bold' }],
      [],
    ];
    if (bl.sinavSatir.length) {
      rows.push([{ v: 'Denemeler', s: 'bold' }], bl.sinavBaslik.map((h) => ({ v: h, s: 'head' })), ...bl.sinavSatir, []);
    }
    rows.push([{ v: 'Öğrenciler', s: 'bold' }], bl.ogrBaslik.map((h) => ({ v: h, s: 'head' })), ...bl.ogrSatir.map((s, i) => s.map((v) => ({ v, s: i % 2 ? 'zebra' : 'plain' }))), []);
    if (bl.zayifSatir.length) rows.push([{ v: 'Grupta en zayıf kazanımlar (son 3 deneme)', s: 'bold' }], bl.zayifBaslik.map((h) => ({ v: h, s: 'head' })), ...bl.zayifSatir, []);
    rows.push([r.not]);
    return { name: safeSheetName(bl.baslik, kullanilan), rows, cols: [26, 10, ...bl.ogrBaslik.slice(2).map(() => 12)] };
  });
  await downloadStyledXlsx(`${dosya}.xlsx`, sayfalar);
}
