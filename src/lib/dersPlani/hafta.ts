// ============================================================================
// Aşama 430: Haftam — planın haftası, sınıf düzeyi ve dersi (plan metni → dosya adı → kazanım kodu; bulunamazsa
// yüklemede seçilir) ve hafta ↔ tarih çevirileri. Plan veritabanında TARİHLE saklanır (hafta_bas / hafta_bit);
// hafta numarası yalnız gösterim ve dosyadan okuma içindir (1. hafta = haftam_yil_bas, sql/430).
// ============================================================================
import type { DersPlani } from './okuyucu';
import { ciktiKisaAd } from './rehber';
import { ALL_SUBJECTS, normalizeSubject } from '../subjects';

/** "6.7.hafta", "2. ve 3.hafta", "4-5. hafta", "1.hafta", "Hafta 12" → [6, 7] / [2, 3] / [4, 5] / [1] / [12] */
export function haftaMetinden(s: string): number[] {
  const t = (s || '').replace(/\s+/g, ' ');
  const m = /(\d{1,2})(?:\s*\.?\s*(?:ve|-|–|\.)\s*(\d{1,2}))?\s*\.?\s*hafta/i.exec(t) || /hafta\s*:?\s*(\d{1,2})(?:\s*(?:ve|-|–)\s*(\d{1,2}))?/i.exec(t);
  if (!m) return [];
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  if (!(a >= 1 && a <= 40 && b >= a && b - a <= 3)) return [];
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

/** Sınıf düzeyi: planın "sınıf" alanı, yoksa dosya adı ("6.sınıf"), yoksa kazanım kodu (FB.6.2.3 → 6) */
export function sinifDuzeyi(p: DersPlani, dosya = ''): number | null {
  for (const s of [p.genel.sinif || '', dosya]) {
    const m = /(\d{1,2})\s*\.?\s*s[ıi]n[ıi]f/i.exec(s);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return Number(m[1]);
  }
  const k = /^[A-ZÇĞİÖŞÜ]{1,5}(?:\.[A-ZÇĞİÖŞÜ]{1,3})?\.(\d{1,2})\./.exec(p.ciktilar[0]?.kod || '');
  return k && Number(k[1]) >= 1 && Number(k[1]) <= 12 ? Number(k[1]) : null;
}

/** Planın haftası: plan metnindeki genel alanlar, sonra dosya adı */
export function planHaftasi(p: DersPlani, dosya = ''): number[] {
  for (const v of Object.values(p.genel)) {
    const h = haftaMetinden(String(v));
    if (h.length) return h;
  }
  return haftaMetinden(dosya);
}

const katlaD = (s: string) =>
  (s || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c] || c)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
/** Kazanım kodunun ön eki → ders (yalnız ders adı yazılmamışsa) */
const KOD_DERS: Array<[RegExp, string]> = [
  [/^FB\./, 'Fen Bilimleri'],
  [/^(MAT|M)\./, 'Matematik'],
  [/^T\./, 'Türkçe'],
  [/^SB\./, 'Sosyal Bilgiler'],
  [/^(İTA|ITA|İNK)\./, 'T.C. İnkılap Tarihi'],
  [/^DKAB\./, 'Din Kültürü'],
  [/^(ENG|İNG|ING|E)\./, 'İngilizce'],
];
/** Dosya adlarında sık kısaltmalar (tam ad bulunamazsa) */
const KISA_AD: Array<[string, string]> = [
  ['inkilap', 'T.C. İnkılap Tarihi'],
  ['din', 'Din Kültürü'],
  ['dkab', 'Din Kültürü'],
  ['sosyal', 'Sosyal Bilgiler'],
  ['fen', 'Fen Bilimleri'],
  ['mat', 'Matematik'],
  ['ingilizce', 'İngilizce'],
  ['bilisim', 'Bilişim Teknolojileri'],
  ['gorsel', 'Görsel Sanatlar'],
];
/**
 * Planın dersi (sistemdeki ders adıyla): planın "Ders" alanı, sonra dosya adı, sonra kazanım kodu.
 * Uzun adlar önce denenir ("Türk Dili ve Edebiyatı" "Türkçe"den önce). Bulunamazsa '' (yüklemede seçilir).
 */
export function planDersi(p: DersPlani, dosya = ''): string {
  const adlar = [...ALL_SUBJECTS, 'Fen Bilgisi'].filter((s) => s !== 'Genel').sort((a, b) => b.length - a.length);
  for (const kaynak of [p.genel.ders || '', p.genel.dersin_adi || '', dosya]) {
    const k = ` ${katlaD(kaynak)} `;
    if (!k.trim()) continue;
    for (const s of adlar) if (k.includes(` ${katlaD(s)} `)) return normalizeSubject(s);
    for (const [kisa, d] of KISA_AD) if (k.includes(` ${kisa} `)) return d;
  }
  for (const c of p.ciktilar) for (const [re, d] of KOD_DERS) if (re.test(c.kod)) return d;
  return '';
}
/** Ders adı anahtarı (sql/430 haftam_ders_anahtar ile aynı kural) */
export const dersAnahtari = (d: string) => katlaD(d).replace(/fen bilgisi/g, 'fen bilimleri');

// ----------------------------------------------------------------------------- hafta ↔ tarih (yerel takvim günü, saat dilimi kaymaz)
const GUN = 864e5;
const tarihten = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const isoYaz = (d: Date) => d.toISOString().slice(0, 10);
export const gunEkle = (iso: string, n: number) => isoYaz(new Date(tarihten(iso).getTime() + n * GUN));
/** Haftanın pazartesisi */
export const pazartesi = (iso: string) => {
  const d = tarihten(iso);
  return gunEkle(iso, -((d.getUTCDay() + 6) % 7));
};
/** 1 = pazartesi … 7 = pazar */
export const isoGun = (iso: string) => ((tarihten(iso).getUTCDay() + 6) % 7) + 1;
/** Tarihin eğitim yılındaki hafta numarası (1. hafta = yilBas'ın haftası) */
export const haftaNo = (yilBas: string, iso: string) => Math.floor((tarihten(pazartesi(iso)).getTime() - tarihten(pazartesi(yilBas)).getTime()) / (7 * GUN)) + 1;
/** Hafta numaraları → tarih aralığı (pazartesi … cuma) */
export function haftaAraligi(yilBas: string, hafta: number[]): { bas: string; bit: string } {
  const p = pazartesi(yilBas);
  return { bas: gunEkle(p, (hafta[0] - 1) * 7), bit: gunEkle(p, (hafta[hafta.length - 1] - 1) * 7 + 4) };
}
/** "6.–7. hafta" */
export function haftaYazi(yilBas: string, bas: string, bit: string): string {
  const a = haftaNo(yilBas, bas);
  const b = haftaNo(yilBas, bit);
  return a === b ? `${a}. hafta` : `${a}.–${b}. hafta`;
}
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
/** "12–23 Ekim" / "28 Eylül – 2 Ekim" */
export function tarihAraligiYazi(bas: string, bit: string): string {
  const a = tarihten(bas);
  const b = tarihten(bit);
  return a.getUTCMonth() === b.getUTCMonth()
    ? `${a.getUTCDate()}–${b.getUTCDate()} ${AYLAR[b.getUTCMonth()]}`
    : `${a.getUTCDate()} ${AYLAR[a.getUTCMonth()]} – ${b.getUTCDate()} ${AYLAR[b.getUTCMonth()]}`;
}
/** Plan bugüne göre nerede: işlendi / bu hafta / sırada */
export type PlanDurumu = 'bitti' | 'bu' | 'sirada';
export const planDurumu = (bugun: string, bas: string, bit: string): PlanDurumu => (bit < pazartesi(bugun) ? 'bitti' : bas <= gunEkle(pazartesi(bugun), 6) ? 'bu' : 'sirada');

// ----------------------------------------------------------------------------- kart özeti (veritabanına plandan ayrı, küçük)
export interface PlanOzetVeri {
  tema: string;
  kisa: string;
  ciktilar: Array<{ kod: string; ad: string }>;
  dersSayisi: number;
}
/** "2. TEMA: KUVVETİN ETKİSİNDE HAREKET" → "Kuvvetin Etkisinde Hareket" */
export function temaAdi(t: string): string {
  const x = (t || '').split('·')[0].replace(/^\s*\d+\s*\.?\s*tema\s*:?\s*/i, '').trim();
  if (x && x === x.toLocaleUpperCase('tr-TR'))
    return x
      .toLocaleLowerCase('tr-TR')
      .replace(/(^|\s)(\S)/g, (_m, a: string, b: string) => a + b.toLocaleUpperCase('tr-TR'))
      .replace(/ (Ve|İle|Ya Da|Veya) /g, (m) => m.toLocaleLowerCase('tr-TR'));
  return x;
}
export function planOzeti(p: DersPlani): PlanOzetVeri {
  return {
    tema: temaAdi(p.genel.tema || '').slice(0, 120),
    kisa: (p.ciktilar.map((c) => ciktiKisaAd(c.ad)).join(' · ') || p.dersler[0]?.ad || '').slice(0, 240),
    ciktilar: p.ciktilar.slice(0, 6).map((c) => ({ kod: c.kod.slice(0, 30), ad: c.ad.slice(0, 300) })),
    dersSayisi: p.dersler.length,
  };
}
