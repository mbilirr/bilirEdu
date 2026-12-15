// Aşama 701: kitap sayfa takibi (Mustafa, 14 Ara).
// Görevin "Yapılacaklar" yazısındaki sayfalar okunur ("Sayfa 122-129", "45–52. sayfalar", "s. 10-20, 25", "sf 30 ve 32").
// Görev kaydına yeni alan eklenmez: sınıf planı, kopyalama, aktarma ve öğrenci ekranı eskisi gibi çalışır.
// Kitabın sayfa aralığı (ilk–son) kitap kaydında durur; verilen / yapılan / kalan sayfalar bu ikisinden hesaplanır.

export type Aralik = [number, number];

const EN_COK = 5000; // sayfa numarası üst sınırı
const SAYI = String.raw`\d{1,4}`;
const ARA = String.raw`\s*(?:-|–|—|ile)\s*`;
const PARCA = String.raw`${SAYI}(?:${ARA}${SAYI})?`;
// Aşama 701: tek tek sayfalar virgül, nokta, boşluk, "ve" ile ayrılabilir ("Sayfa 12.21.34", "12, 21 ve 34. sayfalar")
const AYRAC = String.raw`(?:\s*(?:,|;|/|\bve\b|&|\.)\s*|\s+)`;
const LISTE = String.raw`${PARCA}(?:${AYRAC}${PARCA})*`;
// "sayfa", "sayfalar", "sayfaları", "sayfadaki", "sf", "syf", "s." (yalnız noktalı)
const KELIME = String.raw`(?:sayfa\p{L}*|syf\.?|sf\.?|s\.)`;
// sayıdan sonra miktar sözcüğü gelirse sayfa değildir ("sayfada 10 soru")
const MIKTAR_DEGIL = String.raw`(?!\d)(?![.,]\d)(?!\s*(?:soru|test|dk|dakika|tane|adet|kez|defa))`;
// Aşama 707: geriye bakış (?<!…) Safari 16.4 öncesinde modülü düşürür; yerine öndeki tek karakter (ya da metin başı) tüketilir.
// Yakalanan grup (m[1]) aynı kalır.
const ONCE = new RegExp(String.raw`(?:^|[^\p{L}\d])${KELIME}\s*:?\s*(?:no\.?\s*)?(${LISTE})${MIKTAR_DEGIL}`, 'giu');
// Sayıdan sonra: "45. sayfa", "45–52. sayfalar", "45-52 sayfaları", "10 ile 20 arası sayfalar".
// Noktasız tekil "5 sayfa" miktardır (beş sayfa), sayfa numarası sayılmaz.
const SONRA = new RegExp(
  String.raw`(?:^|[^\p{L}\d.])(${LISTE})\s*(?:\.\s*${KELIME}|(?:arası\p{L}*\s*)?sayfalar\p{L}*|arası\p{L}*\s*sayfa\p{L}*)`,
  'giu'
);

const parcalariAl = (liste: string, out: Aralik[]) => {
  // Aşama 701: boşluk da ayraç olduğu için liste bölünmez, parçalar sırayla bulunur ("122 - 129" tek aralık kalır)
  for (const m of liste.matchAll(new RegExp(String.raw`(${SAYI})(?:${ARA}(${SAYI}))?`, 'giu'))) {
    let a = Number(m[1]);
    let b = m[2] ? Number(m[2]) : a;
    if (a > b) [a, b] = [b, a];
    if (a < 1 || b > EN_COK || b - a > 2000) continue;
    out.push([a, b]);
  }
};

/** Yazıdaki sayfa aralıkları (sıralı, birleşik). Sayfa kelimesi olmayan sayılar (soru, test) okunmaz. */
export function sayfalariOku(yazi: string): Aralik[] {
  const t = String(yazi || '');
  if (!t) return [];
  const out: Aralik[] = [];
  for (const m of t.matchAll(ONCE)) parcalariAl(m[1], out);
  for (const m of t.matchAll(SONRA)) parcalariAl(m[1], out);
  return birlestir(out);
}

/** Aralıkları sıralar, çakışan ve bitişik olanları birleştirir */
export function birlestir(list: Aralik[]): Aralik[] {
  const s = list.filter(([a, b]) => a <= b).map(([a, b]) => [a, b] as Aralik).sort((x, y) => x[0] - y[0]);
  const out: Aralik[] = [];
  for (const [a, b] of s) {
    const son = out[out.length - 1];
    if (son && a <= son[1] + 1) son[1] = Math.max(son[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** a aralıklarından b'dekileri çıkarır */
export function cikar(a: Aralik[], b: Aralik[]): Aralik[] {
  const out: Aralik[] = [];
  const bb = birlestir(b);
  for (const [x0, x1] of birlestir(a)) {
    let bas = x0;
    for (const [y0, y1] of bb) {
      if (y1 < bas || y0 > x1) continue;
      if (y0 > bas) out.push([bas, y0 - 1]);
      bas = Math.max(bas, y1 + 1);
      if (bas > x1) break;
    }
    if (bas <= x1) out.push([bas, x1]);
  }
  return out;
}

/** İki aralık listesinin ortak kısmı */
export function kesisim(a: Aralik[], b: Aralik[]): Aralik[] {
  const out: Aralik[] = [];
  const aa = birlestir(a);
  const bb = birlestir(b);
  let i = 0;
  let j = 0;
  while (i < aa.length && j < bb.length) {
    const lo = Math.max(aa[i][0], bb[j][0]);
    const hi = Math.min(aa[i][1], bb[j][1]);
    if (lo <= hi) out.push([lo, hi]);
    if (aa[i][1] < bb[j][1]) i++;
    else j++;
  }
  return out;
}

export const sayfaSayisi = (list: Aralik[]) => list.reduce((n, [a, b]) => n + b - a + 1, 0);
export const araliklarYazi = (list: Aralik[], enCok = 6) => {
  const p = list.slice(0, enCok).map(([a, b]) => (a === b ? String(a) : `${a}–${b}`));
  return list.length > enCok ? `${p.join(', ')} …` : p.join(', ');
};

export interface KitapGorevi {
  studentId: string;
  book: string;
  note: string;
  doneAt: string | null;
}
export interface KitapKapsami {
  /** kitabın sayfa aralığı */
  aralik: Aralik;
  toplam: number;
  /** her öğrenciye verilmiş sayfalar (birden çok öğrencide: hepsine verilmiş olanlar) */
  verilen: Aralik[];
  /** her öğrencinin yaptığı sayfalar (birden çok öğrencide: hepsinin yaptığı) */
  yapilan: Aralik[];
  /** en az bir öğrenciye henüz verilmemiş sayfalar */
  kalan: Aralik[];
  verilenSayi: number;
  yapilanSayi: number;
  kalanSayi: number;
  /** bütün sayfalar verildi */
  bitti: boolean;
}

export const kitapAdiAnahtar = (s: string) => String(s || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('tr-TR');

/** Kitabın kapsamı: görevlerden (yalnız bu kitabın görevleri verilmeli) öğrenci başına hesaplanır, öğrencilerin ortağı alınır */
export function kitapKapsami(bas: number, son: number, ogrenciler: string[], gorevler: KitapGorevi[], ekSayfalar: Aralik[] = []): KitapKapsami {
  const aralik: Aralik = [Math.min(bas, son), Math.max(bas, son)];
  const tum: Aralik[] = [aralik];
  const ids = ogrenciler.length ? Array.from(new Set(ogrenciler)) : [''];
  const verilenBy = new Map<string, Aralik[]>();
  const yapilanBy = new Map<string, Aralik[]>();
  for (const g of gorevler) {
    const s = sayfalariOku(g.note);
    if (!s.length) continue;
    const k = ogrenciler.length ? g.studentId : '';
    verilenBy.set(k, [...(verilenBy.get(k) || []), ...s]);
    if (g.doneAt) yapilanBy.set(k, [...(yapilanBy.get(k) || []), ...s]);
  }
  let verilen: Aralik[] = tum;
  let yapilan: Aralik[] = tum;
  for (const id of ids) {
    verilen = kesisim(verilen, [...(verilenBy.get(id) || []), ...ekSayfalar]);
    yapilan = kesisim(yapilan, yapilanBy.get(id) || []);
  }
  const kalan = cikar(tum, verilen);
  const toplam = aralik[1] - aralik[0] + 1;
  return {
    aralik,
    toplam,
    verilen,
    yapilan,
    kalan,
    verilenSayi: sayfaSayisi(verilen),
    yapilanSayi: sayfaSayisi(yapilan),
    kalanSayi: sayfaSayisi(kalan),
    bitti: sayfaSayisi(kalan) === 0,
  };
}
