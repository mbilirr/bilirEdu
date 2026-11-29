// ============================================================================
// Aşama 437: e-OKUL BİÇİMİNDE SINIF LİSTESİ (PDF)
// MEB e-Okul'un "Şube Sınıf Listesi" çıktısıyla aynı düzen: T.C. / İL VALİLİĞİ / İlçe / Okul Müdürlüğü,
// "5. Sınıf / A Şubesi Sınıf Listesi", sınıf öğretmeni ve sınıf müdür yardımcısı satırları, tablo
// (S.No, Öğrenci No, Adı, Soyadı, Cinsiyeti), altta kız / erkek / toplam ve tarih. Her sınıf yeni sayfada başlar.
// Ad ve soyad sistemde tek alandır: soyadı son kelimedir (iki kelimelik soyadı yanlış bölünebilir).
// PDF kütüphaneleri yalnız indirirken yüklenir.
// ============================================================================

export interface EokulOgrenci {
  no: string;
  adSoyad: string;
  cinsiyet: 'K' | 'E' | '' | undefined | null;
}
export interface EokulSinif {
  seviye: string; // "5"
  sube: string; // "A"
  ad: string; // ekrandaki sınıf adı (seviye/şube çıkarılamazsa başlıkta kullanılır)
  sinifOgretmeni: string;
  ogrenciler: EokulOgrenci[];
}
export interface EokulBaslik {
  il: string;
  ilce: string;
  okul: string; // resmî ad (ör. Özel Antalya İsabet Ortaokulu)
}

const buyuk = (s: string) => (s || '').toLocaleUpperCase('tr-TR').replace(/\s+/g, ' ').trim();

/** "Ali Hamza Ağlamaz" → ["ALİ HAMZA", "AĞLAMAZ"] (soyadı son kelime) */
export function adSoyadAyir(adSoyad: string): [string, string] {
  const k = buyuk(adSoyad).split(' ').filter(Boolean);
  if (k.length < 2) return [k[0] || '', ''];
  return [k.slice(0, -1).join(' '), k[k.length - 1]];
}

/** Sınıf adından seviye ve şube: "8/C", "8-C", "8 C", "8C", "8. Sınıf C" → ["8", "C"] */
export function seviyeSube(ad: string, seviye?: string, sube?: string): [string, string] {
  const s = (seviye || '').match(/\d+/)?.[0] || '';
  const b = (sube || '').trim();
  if (s && b && b.length <= 3) return [s, buyuk(b)];
  const m = (ad || '').match(/(\d{1,2})\s*[./\-]?\s*(?:sınıf\s*)?[/\-\s]*([A-Za-zÇĞİÖŞÜçğıöşü]{1,3})\b/i);
  return m ? [m[1], buyuk(m[2])] : [s, buyuk(b)];
}

/** Okul numarası sırası (sayısal), sonra ad */
const noSirala = (a: EokulOgrenci, b: EokulOgrenci) => {
  const x = parseInt(a.no, 10);
  const y = parseInt(b.no, 10);
  if (Number.isFinite(x) && Number.isFinite(y) && x !== y) return x - y;
  if (Number.isFinite(x) !== Number.isFinite(y)) return Number.isFinite(x) ? -1 : 1;
  return a.adSoyad.localeCompare(b.adSoyad, 'tr');
};

/** dosyaAdi boşsa indirmez, PDF'i bayt olarak döner (sınama) */
export async function eokulListePdf(baslik: EokulBaslik, siniflar: EokulSinif[], dosyaAdi: string): Promise<ArrayBuffer | void> {
  const [a, b, c] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./pdfFonts')]);
  const doc = new a.jsPDF({ unit: 'pt', format: 'a4' });
  const autoTable = b.default;
  const fontOk = c.registerTurkishPdfFont(doc);
  const F = fontOk ? c.PDF_FONT : 'helvetica';
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 24;
  const now = new Date();
  const iki = (n: number) => String(n).padStart(2, '0');
  const zaman = `${iki(now.getDate())}/${iki(now.getMonth() + 1)}/${now.getFullYear()} ${iki(now.getHours())}:${iki(now.getMinutes())}:${iki(now.getSeconds())}`; // e-Okul biçimi
  const ortala = (t: string, y: number, boyut: number, kalin = true) => {
    doc.setFont(F, kalin ? 'bold' : 'normal');
    doc.setFontSize(boyut);
    doc.text(t, W / 2, y, { align: 'center' });
  };
  let sayfa = 0;
  siniflar.forEach((s, i) => {
    if (i > 0) doc.addPage();
    const [sev, sube] = seviyeSube(s.ad, s.seviye, s.sube);
    const baslikSatiri = sev && sube ? `${sev}. Sınıf / ${sube} Şubesi Sınıf Listesi` : `${s.ad} Sınıf Listesi`;
    const ust = (y0: number) => {
      ortala('T.C.', y0, 10);
      ortala(`${buyuk(baslik.il)} VALİLİĞİ`, y0 + 14, 10);
      ortala(`${baslik.ilce ? `${baslik.ilce} / ` : ''}${baslik.okul} Müdürlüğü`, y0 + 28, 10);
      ortala(baslikSatiri, y0 + 46, 10);
      doc.setFont(F, 'normal');
      doc.setFontSize(9);
      doc.text(`Sınıf Öğretmeni: ${buyuk(s.sinifOgretmeni)}`, M, y0 + 66);
      doc.text('Sınıf Başkanı:', W / 2 + 10, y0 + 66);
      doc.text('Sınıf Müdür Yrd:', M, y0 + 80);
      doc.text('Sınıf Başkan Yrd:', W / 2 + 10, y0 + 80);
    };
    ust(40);
    const liste = [...s.ogrenciler].sort(noSirala);
    const kiz = liste.filter((o) => o.cinsiyet === 'K').length;
    const erkek = liste.filter((o) => o.cinsiyet === 'E').length;
    autoTable(doc, {
      startY: 128,
      margin: { left: M, right: M, top: 40, bottom: 50 },
      head: [['S.No', 'Öğrenci No', 'Adı', 'Soyadı', 'Cinsiyeti']],
      body: liste.map((o, k) => {
        const [ad, soyad] = adSoyadAyir(o.adSoyad);
        return [String(k + 1), o.no || '', ad, soyad, o.cinsiyet === 'K' ? 'Kız' : o.cinsiyet === 'E' ? 'Erkek' : ''];
      }),
      theme: 'grid',
      styles: { font: F, fontSize: 9, textColor: 20, lineColor: 120, lineWidth: 0.5, cellPadding: 3 },
      headStyles: { font: F, fontStyle: 'bold', fillColor: 255, textColor: 20 },
      columnStyles: { 0: { cellWidth: 40, halign: 'center' }, 1: { cellWidth: 72 }, 2: { cellWidth: (W - 2 * M - 182) / 2 }, 4: { cellWidth: 70 } }, // Adı ve Soyadı eşit (e-Okul gibi)
    });
    const y = Math.min(((doc as any).lastAutoTable?.finalY || 128) + 18, H - 60);
    doc.setFont(F, 'bold');
    doc.setFontSize(9);
    doc.text(`Kız Öğrenci Sayısı : ${kiz}`, M, y);
    doc.text(`Erkek Öğrenci Sayısı : ${erkek}`, W / 2 - 70, y);
    doc.text(`Toplam Öğrenci Sayısı : ${liste.length}`, W - M, y, { align: 'right' });
    doc.setFont(F, 'normal');
    doc.text(zaman, W - M, y + 16, { align: 'right' });
    sayfa = doc.getNumberOfPages();
  });
  // sayfa numarası (her sayfanın altı ortası)
  for (let p = 1; p <= sayfa; p++) {
    doc.setPage(p);
    doc.setFont(F, 'normal');
    doc.setFontSize(8);
    doc.text(String(p), W / 2, H - 20, { align: 'center' });
  }
  if (!dosyaAdi) return doc.output('arraybuffer');
  doc.save(dosyaAdi);
}
