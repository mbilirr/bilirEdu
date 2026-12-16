// Aşama 722: akademik takvimde sınıf yazımı ve Excel ay sayfası adının çözülmesi (saf işlevler; testte doğrudan denenir).
// Kurumların Excel'inde aynı şey çok farklı yazılıyor: "5. SINIF", "5-6-7. SINIF", "5,6 VE 7. SINIFLAR", "TÜM OKUL",
// "İLKOKUL", "3YAŞ"; ay sayfası "NİSAN 2027", "Mayıs Ayı", "EYLUL". Eskiden bunlar tanınmıyordu: sınıf süzgeci,
// kademe ve zümreye hatırlatma (sınıf düzeyine göre) yanlış çalışıyor, sayfa adı tam "NİSAN" değilse sayfa atlanıyordu.

export const trBuyuk = (v: unknown): string =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/i/g, 'İ')
    .replace(/ı/g, 'I')
    .toUpperCase();

/** Türkçe harfleri Latin'e indirir (EYLÜL ~ EYLUL karşılaştırması için) */
const latin = (s: string) => s.replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ç/g, 'C');

const ANA = ['3 YAŞ', '4 YAŞ', '5 YAŞ'];
const ILK = ['1.SINIF', '2.SINIF', '3.SINIF', '4.SINIF'];
const ORTA = ['5.SINIF', '6.SINIF', '7.SINIF', '8.SINIF'];
const sinif = (n: number) => `${n}.SINIF`;

/**
 * Sınıf hücresi → standart sınıf listesi. [] = bütün sınıflar (okul geneli). null = tanınmadı (olduğu gibi saklanır).
 * Kural: "5-8" gibi iki sayı arası 1'den büyükse ARALIK (5, 6, 7, 8); "5-6-7" ve "5,6,7" LİSTE.
 */
export function sinifCoz(v: unknown): string[] | null {
  const t = trBuyuk(v);
  if (!t) return [];
  const l = latin(t);
  if (/^(TUM|BUTUN|HEPSI|TUMU|GENEL|OKUL GENELI|TUM OKUL|BUTUN OKUL|TUM SINIFLAR|BUTUN SINIFLAR|TUM KADEMELER)( |$)/.test(l) || l === 'OKUL') return [];
  const kumeler: string[] = [];
  if (/ANASINIF|ANA SINIF|OKUL ONCESI/.test(l)) kumeler.push(...ANA);
  if (/ILKOKUL/.test(l)) kumeler.push(...ILK);
  if (/ORTAOKUL/.test(l)) kumeler.push(...ORTA);
  if (kumeler.length && !/\d/.test(l)) return kumeler;
  const yas = /YAS/.test(l) ? [...l.matchAll(/\d+/g)].map((m) => Number(m[0])).filter((n) => n >= 3 && n <= 5) : [];
  if (yas.length) return [...new Set(yas)].sort().map((n) => `${n} YAŞ`);
  if (!/SINIF/.test(l) && !/^\s*[\d\s.,/\-–VE&]+\s*$/.test(l)) return null;
  const sayi = [...l.matchAll(/\d{1,2}/g)].map((m) => Number(m[0])).filter((n) => n >= 1 && n <= 12);
  if (!sayi.length) return null;
  let liste = sayi;
  const aralik = l.match(/^\D*(\d{1,2})\s*\.?\s*[-–]\s*(\d{1,2})\D*$/);
  if (aralik) {
    const a = Number(aralik[1]);
    const b = Number(aralik[2]);
    if (b - a > 1 && b <= 12) liste = Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }
  return [...new Set(liste)].sort((a, b) => a - b).map(sinif);
}

/** Bir sınıf satırının kapsadığı standart sınıflar (bütün sınıflar için boş dizi; tanınmayan yazı kendisi) */
export const sinifKapsami = (s: string): string[] => sinifCoz(s) ?? [trBuyuk(s)];

const AYLAR: Array<[string, number]> = [
  ['EYLUL', 9], ['EKIM', 10], ['KASIM', 11], ['ARALIK', 12], ['OCAK', 1], ['SUBAT', 2], ['MART', 3], ['NISAN', 4], ['MAYIS', 5], ['HAZIRAN', 6],
  ['TEMMUZ', 7], ['AGUSTOS', 8], // Aşama 727: yıl 15 Ağustos – 14 Temmuz
];
/** Excel sayfa adı → ay (1–12). "NİSAN 2027", "Mayıs Ayı", "EYLUL", "10-EKİM" tanınır; iki ay geçiyorsa 0. */
export function sayfaAyi(ad: unknown): number {
  const kelime = latin(trBuyuk(ad)).split(/[^A-Z]+/).filter(Boolean);
  const bulunan = [...new Set(kelime.map((w) => AYLAR.find(([a]) => a === w)?.[1]).filter((x): x is number => !!x))];
  return bulunan.length === 1 ? bulunan[0] : 0;
}
