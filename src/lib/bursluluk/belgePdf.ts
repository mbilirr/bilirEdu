// ============================================================================
// Aşama 754: BURSLULUK — giriş belgesi, salon kapı listesi ve imza listesi (PDF, tarayıcıda üretilir).
//  • Giriş belgesi A5 dikey; tekli belge A5 sayfa, toplu belge A4 yatay sayfaya yan yana iki belge (ortadan kesilir).
//  • Karekodda yalnız "BURS:<sınav kısa kodu>:<aday no>" vardır (kişisel bilgi YOK); sınav günü ekranı bunu okur.
//  • Renk: koyu gri yazı + ince lacivert çizgi (yazıcıda gri tonlu da okunur). Logo kurum kimliğinden (getKurumBrand).
//  • PDF kütüphaneleri yalnız indirirken yüklenir. Dosya adı verilmezse ArrayBuffer döner (sınama için).
// ============================================================================
import type { jsPDF } from 'jspdf';
import qrcode from 'qrcode-generator';
import { tarihYaz } from './tipler';

export interface BelgeSinav {
  id?: string;
  ad: string;
  yil: string;
  tarih: string | null;
  saat: string | null;
  sure_dk: number | null;
  bina: string;
  kurallar: string;
  valilik_tarih?: string | null;
  valilik_sayi?: string;
  /** false: kurum içi sınav belgesi (başlık "Sınav giriş belgesi", valilik ve ücret satırı yok) */
  bursluluk: boolean;
}

export interface BelgeAday {
  aday_no: string;
  ad_soyad: string;
  okul: string;
  sinif: string;
  salon: string | null;
  sira: number | null;
}

export interface BelgeKurum {
  ad: string;
  logo: string;
}

/** Karekod metni: sınavın ilk 8 onaltılık hanesi + aday no (SQL burs_yoklama_no ile aynı biçim) */
export const belgeKodu = (sinavId: string, adayNo: string) => `BURS:${sinavId.replace(/-/g, '').slice(0, 8).toUpperCase()}:${adayNo}`;

/** Kural metni → madde listesi (boş satırlar ve baştaki "-", "•", "1." atılır; en çok 8 madde) */
export const kuralMaddeleri = (metin: string) =>
  metin
    .split(/\r?\n/)
    .map((s) => s.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 8);

const MUREKKEP: [number, number, number] = [31, 41, 55];
const SOLUK: [number, number, number] = [100, 110, 125];
const LACIVERT: [number, number, number] = [30, 58, 95];

type Pdf = { doc: jsPDF; F: string };

async function pdfAc(orient: 'p' | 'l', format: 'a4' | 'a5'): Promise<Pdf & { autoTable: (d: jsPDF, o: unknown) => void }> {
  const [a, b, c] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('../pdfFonts')]);
  const doc = new a.jsPDF({ unit: 'mm', format, orientation: orient });
  const F = c.registerTurkishPdfFont(doc) ? c.PDF_FONT : 'helvetica';
  return { doc, F, autoTable: b.default as unknown as (d: jsPDF, o: unknown) => void };
}

function karekod(doc: jsPDF, metin: string, x: number, y: number, boyut: number) {
  const q = qrcode(0, 'M');
  q.addData(metin);
  q.make();
  const n = q.getModuleCount();
  const m = boyut / n;
  doc.setFillColor(0, 0, 0);
  for (let r = 0; r < n; r++) {
    let bas = -1;
    for (let c = 0; c <= n; c++) {
      const koyu = c < n && q.isDark(r, c);
      if (koyu && bas < 0) bas = c;
      if (!koyu && bas >= 0) {
        doc.rect(x + bas * m, y + r * m, (c - bas) * m, m, 'F');
        bas = -1;
      }
    }
  }
}

function logoCiz(doc: jsPDF, logo: string, x: number, y: number, maxH: number, maxW: number): number {
  if (!logo) return 0;
  try {
    const pr = doc.getImageProperties(logo);
    const oran = pr && pr.height ? pr.width / pr.height : 1;
    let h = maxH;
    let w = h * oran;
    if (w > maxW) {
      w = maxW;
      h = w / oran;
    }
    doc.addImage(logo, logo.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', x, y + (maxH - h) / 2, w, h, 'kurum-logo', 'FAST');
    return w;
  } catch {
    return 0; // logo okunamazsa yalnız ad yazılır
  }
}

/** Tek belgeyi (148 × 210 mm alan) verilen köşeden çizer */
function belgeCiz({ doc, F }: Pdf, x0: number, y0: number, s: BelgeSinav, a: BelgeAday, k: BelgeKurum) {
  const W = 148;
  const M = 10;
  const sag = x0 + W - M;
  let y = y0 + M;
  const renk = (c: [number, number, number]) => doc.setTextColor(c[0], c[1], c[2]);

  // Üst: logo + kurum adı, sağda aday no kutusu
  const lw = logoCiz(doc, k.logo, x0 + M, y, 14, 34);
  const adX = x0 + M + (lw ? lw + 3 : 0);
  doc.setFont(F, 'bold');
  doc.setFontSize(10.5);
  renk(MUREKKEP);
  const kurumSatir = doc.splitTextToSize(k.ad || '', sag - 34 - adX).slice(0, 2) as string[];
  doc.text(kurumSatir, adX, y + (kurumSatir.length > 1 ? 5 : 8.5));
  doc.setDrawColor(LACIVERT[0], LACIVERT[1], LACIVERT[2]);
  doc.setLineWidth(0.4);
  doc.roundedRect(sag - 30, y, 30, 14, 2, 2, 'S');
  doc.setFont(F, 'normal');
  doc.setFontSize(7);
  renk(SOLUK);
  doc.text('ADAY NO', sag - 15, y + 4.2, { align: 'center' });
  doc.setFont(F, 'bold');
  doc.setFontSize(14);
  renk(MUREKKEP);
  doc.text(a.aday_no, sag - 15, y + 11, { align: 'center' });
  y += 19;
  doc.setLineWidth(0.6);
  doc.line(x0 + M, y, sag, y);

  // Başlık
  y += 8;
  doc.setFont(F, 'bold');
  doc.setFontSize(13);
  doc.text(s.bursluluk ? 'BURSLULUK SINAVI GİRİŞ BELGESİ' : 'SINAV GİRİŞ BELGESİ', x0 + W / 2, y, { align: 'center' });
  y += 5.5;
  doc.setFont(F, 'normal');
  doc.setFontSize(9);
  renk(SOLUK);
  doc.text([s.ad, s.yil].filter(Boolean).join(' · '), x0 + W / 2, y, { align: 'center' });

  // Bilgiler (solda) + karekod (sağda)
  y += 7;
  const kare = 30;
  const satirlar: Array<[string, string]> = [
    ['Adı soyadı', a.ad_soyad],
    ['Okulu', a.okul || '—'],
    ['Sınıfı', a.sinif],
    ['Sınav tarihi', tarihYaz(s.tarih) || '—'],
    ['Saat · süre', [s.saat ? s.saat.slice(0, 5) : '', s.sure_dk ? `${s.sure_dk} dakika` : ''].filter(Boolean).join(' · ') || '—'],
    ['Sınav yeri', s.bina || k.ad || '—'],
    ['Salon · sıra', a.salon ? `${a.salon} · ${a.sira ?? '—'}` : '—'],
  ];
  const etiketW = 24;
  const degerW = sag - kare - 4 - (x0 + M + etiketW);
  const basY = y;
  for (const [e, d] of satirlar) {
    doc.setFont(F, 'normal');
    doc.setFontSize(8);
    renk(SOLUK);
    doc.text(e, x0 + M, y + 4);
    doc.setFont(F, e === 'Adı soyadı' || e === 'Salon · sıra' ? 'bold' : 'normal');
    doc.setFontSize(e === 'Adı soyadı' ? 11 : 9.5);
    renk(MUREKKEP);
    const parca = (doc.splitTextToSize(d, degerW) as string[]).slice(0, 2);
    doc.text(parca, x0 + M + etiketW, y + 4);
    y += 6.6 + (parca.length - 1) * 4.2;
    doc.setDrawColor(225, 228, 233);
    doc.setLineWidth(0.2);
    doc.line(x0 + M, y, sag - kare - 4, y);
  }
  if (s.id) {
    karekod(doc, belgeKodu(s.id, a.aday_no), sag - kare, basY + 1, kare);
    doc.setFont(F, 'normal');
    doc.setFontSize(6.5);
    renk(SOLUK);
    doc.text('Girişte okutulur', sag - kare / 2, basY + kare + 5, { align: 'center' });
  }

  // Kurallar
  const maddeler = kuralMaddeleri(s.kurallar);
  y += 7;
  if (maddeler.length) {
    doc.setFont(F, 'bold');
    doc.setFontSize(9);
    renk(MUREKKEP);
    doc.text('Sınav kuralları', x0 + M, y);
    y += 1.5;
    doc.setFont(F, 'normal');
    doc.setFontSize(8.5);
    for (const m of maddeler) {
      const parca = doc.splitTextToSize(m, W - 2 * M - 5) as string[];
      if (y + parca.length * 4 > y0 + 210 - 26) break; // alt bilgiye taşmasın
      doc.text('•', x0 + M + 1, y + 4);
      doc.text(parca, x0 + M + 5, y + 4);
      y += parca.length * 4 + 1.2;
    }
  }

  // Alt bilgi
  const altY = y0 + 210 - M - 8;
  doc.setDrawColor(LACIVERT[0], LACIVERT[1], LACIVERT[2]);
  doc.setLineWidth(0.4);
  doc.line(x0 + M, altY - 4, sag, altY - 4);
  doc.setFont(F, 'normal');
  doc.setFontSize(7.5);
  renk(SOLUK);
  const alt: string[] = [];
  if (s.bursluluk) {
    alt.push(
      ['Sınav ücretsizdir. Sonuç yalnız öğrenci ve veliye bildirilir.', s.valilik_tarih && s.valilik_sayi ? `Valilik izni: ${s.valilik_tarih.split('-').reverse().join('.')} · ${s.valilik_sayi}` : '']
        .filter(Boolean)
        .join(' '),
    );
  }
  alt.push(`Bu belge ${new Date().toLocaleDateString('tr-TR')} tarihinde düzenlendi. Kimlik belgenizle birlikte getirin.`);
  doc.text(doc.splitTextToSize(alt.join('\n'), W - 2 * M) as string[], x0 + M, altY);
}

/** Giriş belgeleri: tek aday → A5; birden çok → A4 yatay, sayfada iki belge */
export async function girisBelgesiPdf(s: BelgeSinav, adaylar: BelgeAday[], k: BelgeKurum, dosyaAdi?: string): Promise<ArrayBuffer | void> {
  if (!adaylar.length) return;
  const tek = adaylar.length === 1;
  const p = await pdfAc(tek ? 'p' : 'l', tek ? 'a5' : 'a4');
  adaylar.forEach((a, i) => {
    if (tek) return belgeCiz(p, 0, 0, s, a, k);
    if (i > 0 && i % 2 === 0) p.doc.addPage('a4', 'l');
    const x = (i % 2) * 148.5;
    belgeCiz(p, x, 0, s, a, k);
    if (i % 2 === 1 || i === adaylar.length - 1) {
      // kesme çizgisi
      p.doc.setDrawColor(190, 195, 202);
      p.doc.setLineWidth(0.2);
      p.doc.setLineDashPattern([2, 2], 0);
      p.doc.line(148.5, 6, 148.5, 204);
      p.doc.setLineDashPattern([], 0);
    }
  });
  if (!dosyaAdi) return p.doc.output('arraybuffer');
  p.doc.save(dosyaAdi);
}

export interface SalonListesi {
  ad: string;
  gozetmen: string;
  adaylar: Array<BelgeAday & { geldi?: boolean }>;
}

/** Salon kapı listesi (kapıya asılır) ya da imza listesi (gözetmen yoklama alır); her salon yeni sayfada */
export async function salonListesiPdf(
  tur: 'kapi' | 'imza',
  s: Pick<BelgeSinav, 'ad' | 'yil' | 'tarih' | 'saat'>,
  salonlar: SalonListesi[],
  k: BelgeKurum,
  dosyaAdi?: string,
): Promise<ArrayBuffer | void> {
  const { doc, F, autoTable } = await pdfAc('p', 'a4');
  const W = 210;
  const M = 14;
  salonlar.forEach((l, i) => {
    if (i > 0) doc.addPage();
    const lw = logoCiz(doc, k.logo, M, 10, 12, 30);
    doc.setTextColor(MUREKKEP[0], MUREKKEP[1], MUREKKEP[2]);
    doc.setFont(F, 'bold');
    doc.setFontSize(10);
    doc.text(k.ad || '', M + (lw ? lw + 3 : 0), 17.5);
    doc.setFontSize(15);
    doc.text(`${l.ad}${tur === 'kapi' ? '' : ' · imza listesi'}`, M, 32);
    doc.setFont(F, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(SOLUK[0], SOLUK[1], SOLUK[2]);
    doc.text([s.ad, tarihYaz(s.tarih), s.saat ? s.saat.slice(0, 5) : '', `${l.adaylar.length} aday`, l.gozetmen ? `Gözetmen: ${l.gozetmen}` : ''].filter(Boolean).join(' · '), M, 38);
    doc.setDrawColor(LACIVERT[0], LACIVERT[1], LACIVERT[2]);
    doc.setLineWidth(0.5);
    doc.line(M, 41, W - M, 41);
    const imza = tur === 'imza';
    autoTable(doc, {
      startY: 45,
      margin: { left: M, right: M, bottom: imza ? 30 : 16 },
      head: [imza ? ['Sıra', 'Aday no', 'Adı soyadı', 'Sınıfı', 'Okulu', 'İmza'] : ['Sıra', 'Aday no', 'Adı soyadı', 'Sınıfı']],
      body: l.adaylar.map((a) => (imza ? [String(a.sira ?? ''), a.aday_no, a.ad_soyad, a.sinif, a.okul, ''] : [String(a.sira ?? ''), a.aday_no, a.ad_soyad, a.sinif])),
      theme: 'grid',
      styles: { font: F, fontSize: imza ? 9 : 11, textColor: 30, lineColor: 170, lineWidth: 0.2, cellPadding: imza ? 2.4 : 2.2, minCellHeight: imza ? 9 : 0 },
      headStyles: { font: F, fontStyle: 'bold', fillColor: [241, 243, 246], textColor: 30 },
      columnStyles: imza ? { 0: { cellWidth: 12, halign: 'center' }, 1: { cellWidth: 20 }, 3: { cellWidth: 18 }, 4: { cellWidth: 40 }, 5: { cellWidth: 34 } } : { 0: { cellWidth: 16, halign: 'center' }, 1: { cellWidth: 28 }, 3: { cellWidth: 30 } },
    });
    if (imza) {
      const y = Math.min(((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 60) + 12, 297 - 22);
      doc.setFont(F, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(MUREKKEP[0], MUREKKEP[1], MUREKKEP[2]);
      doc.text('Gelen: ........    Gelmeyen: ........', M, y);
      doc.text('Gözetmen adı soyadı / imza: ..........................................', W - M, y, { align: 'right' });
    }
  });
  if (!dosyaAdi) return doc.output('arraybuffer');
  doc.save(dosyaAdi);
}
