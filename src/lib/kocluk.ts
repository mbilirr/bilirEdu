// ============================================================================
// Aşama 490: KOÇLUK GRUPLARI — saf yardımcılar (ekran ve test ortak kullanır).
// Grup, farklı sınıflardan öğrencilerin yalnız akademik başarı (deneme, soru çözümü) için toplandığı listedir;
// yoklama, ders ve etüt yoktur. Sayılar veritabanında hesaplanır (sql/490 kocluk_sonuc_satirlari / kocluk_uyarilar);
// burada yalnız yazıya çevirme ve süzme vardır.
// ============================================================================

export const GRUP_EN_COK_UYE = 150; // sql/490 ile aynı üst sınır
export const GRUP_AD_EN_COK = 60;

export interface KoclukDuzey {
  duzey: number;
  n: number;
  /** son denemede o düzeyin grup ortalaması (net); deneme yoksa null */
  son_ort: number | null;
  /** bir önceki denemeye göre değişim; yoksa null */
  fark: number | null;
}

export interface KoclukGrup {
  id: string;
  ad: string;
  koc_id: string | null;
  koc_ad: string | null;
  benim: boolean;
  arsiv_at: string | null;
  created_at: string;
  uye_sayisi: number;
  duzeyler: KoclukDuzey[];
  uyari_sayisi: number;
}

export interface KoclukUye {
  id: string;
  ad: string;
  no: string | null;
  sinif: string | null;
  duzey: number | null;
  giris_at: string;
}

export interface KoclukAday {
  id: string;
  ad: string;
  no: string | null;
  sinif: string | null;
  duzey: number | null;
  /** bu grupta zaten üye */
  grupta: boolean;
  /** başka bir grupta üye (grubun adı gösterilmez) */
  baska: boolean;
}

export type KoclukUyariKodu = 'dusus' | 'hedef' | 'soru' | 'katilim';
export const UYARI_YAZI: Record<KoclukUyariKodu, string> = {
  dusus: 'Son denemelerde art arda düşüş',
  hedef: 'Hedef puanın belirgin altında',
  soru: '14 gündür soru girişi yok',
  katilim: 'Son denemelerin çoğuna katılmadı',
};
export const uyariYazisi = (kod: string): string => UYARI_YAZI[kod as KoclukUyariKodu] || kod;

/** 7.8 → "7,8"; null → "–" */
export const netYaz = (x: number | null | undefined): string =>
  x == null || !Number.isFinite(Number(x)) ? '–' : Number(x).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** +1,2 / −0,4 / 0,0; null → "–" (eksi işareti gerçek eksi, okunaklı) */
export const farkYaz = (x: number | null | undefined): string => {
  if (x == null || !Number.isFinite(Number(x))) return '–';
  const v = Math.round(Number(x) * 10) / 10;
  if (v === 0) return '0,0';
  const s = Math.abs(v).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return v > 0 ? `+${s}` : `−${s}`;
};

export type FarkYonu = 'yukari' | 'asagi' | 'sabit' | 'yok';
export const farkYonu = (x: number | null | undefined): FarkYonu => {
  if (x == null || !Number.isFinite(Number(x))) return 'yok';
  const v = Math.round(Number(x) * 10) / 10;
  return v > 0 ? 'yukari' : v < 0 ? 'asagi' : 'sabit';
};

export const duzeyAd = (d: number | null | undefined): string => (d == null ? 'Düzey yok' : `${d}. sınıf`);

/** [8, 7] → "7. ve 8. sınıf"; [5,7,8] → "5., 7. ve 8. sınıf"; tek → "8. sınıf"; boş → "" */
export function duzeylerYazisi(duzeyler: Array<number | null | undefined>): string {
  const d = Array.from(new Set(duzeyler.filter((x): x is number => typeof x === 'number'))).sort((a, b) => a - b);
  if (!d.length) return '';
  if (d.length === 1) return `${d[0]}. sınıf`;
  const bas = d.slice(0, -1).map((x) => `${x}.`).join(', ');
  return `${bas} ve ${d[d.length - 1]}. sınıf`;
}

/** "Ayşe Kaya Demir" → "Ayşe K."; tek sözcük aynen */
export function kisaAd(ad: string | null | undefined): string {
  const p = String(ad || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '';
  if (p.length === 1) return p[0];
  const soyad = p[p.length - 1];
  return `${p.slice(0, -1).join(' ')} ${soyad.charAt(0).toLocaleUpperCase('tr-TR')}.`;
}

/** Avatar baş harfleri: "Ayşe Kaya" → "AK" */
export function bas(ad: string | null | undefined): string {
  const p = String(ad || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return '?';
  const a = p[0].charAt(0);
  const b = p.length > 1 ? p[p.length - 1].charAt(0) : '';
  return (a + b).toLocaleUpperCase('tr-TR');
}

/** Arama için: küçük harf + Türkçe harfler sadeleşir (sql kocluk_norm ile aynı kural) */
export const norm = (s: string | null | undefined): string =>
  String(s || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/[ıİ]/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');

/** Grup listesini ada ve koça göre süzer (ad, koç adı; Türkçe harf farkı gözetilmez) */
export function filtreleGruplar(liste: KoclukGrup[], q: string): KoclukGrup[] {
  const k = norm(q).trim();
  if (!k) return liste;
  return liste.filter((g) => norm(g.ad).includes(k) || norm(g.koc_ad).includes(k));
}

/** Açık / arşiv ayrımı (veritabanı hepsini döner; istemci ayırır) */
export const aciklar = (liste: KoclukGrup[]): KoclukGrup[] => liste.filter((g) => !g.arsiv_at);
export const arsivler = (liste: KoclukGrup[]): KoclukGrup[] => liste.filter((g) => !!g.arsiv_at);

/** Kart altındaki düzey özeti için: yalnız denemesi olan düzeyler, küçükten büyüğe */
export const duzeyOzetleri = (g: Pick<KoclukGrup, 'duzeyler'>): KoclukDuzey[] =>
  [...(g.duzeyler || [])].sort((a, b) => a.duzey - b.duzey);

export const uyeYazisi = (n: number): string => `${n} öğrenci`;
