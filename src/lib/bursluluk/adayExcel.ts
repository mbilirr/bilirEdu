// ============================================================================
// Aşama 753: BURSLULUK — Excel'den dış aday okuma (saf; ekran ve sınama aynı işlevi kullanır).
//  Yalnız MEB'in izin verdiği alanlar okunur: ad soyad, okul, sınıf, veli adı, veli telefonu, veli e-postası.
//  TC/kimlik sütunu dosyada olsa da OKUNMAZ (veritabanında alanı yoktur).
// ============================================================================
import { normalizeTurkishPhone, resolveColumns, tcBasligiMi, type ColumnSpec, type SheetRow } from '../importNormalize';

export type AdayAlan = 'adSoyad' | 'ad' | 'soyad' | 'okul' | 'sinif' | 'veliAd' | 'veliTel' | 'veliEposta';

export const ADAY_SUTUNLARI: Record<AdayAlan, ColumnSpec> = {
  adSoyad: { exact: ['ad soyad', 'adı soyadı', 'ad soyadı', 'öğrenci adı soyadı', 'öğrencinin adı soyadı', 'aday adı soyadı', 'isim soyisim'], partial: ['adsoyad', 'adısoyadı'] },
  ad: { exact: ['ad', 'adı', 'isim', 'öğrenci adı', 'öğrencinin adı'] },
  soyad: { exact: ['soyad', 'soyadı', 'soyisim', 'öğrenci soyadı', 'öğrencinin soyadı'] },
  okul: { exact: ['okul', 'okulu', 'okul adı', 'okuduğu okul', 'kayıtlı olduğu okul'], partial: ['okul'] },
  sinif: { exact: ['sınıf', 'sınıfı', 'sınıf düzeyi', 'düzey', 'seviye'], partial: ['sınıf'] },
  veliAd: { exact: ['veli', 'veli adı', 'veli adı soyadı', 'velinin adı soyadı', 'veli ad soyad'], partial: ['veli ad', 'velinin ad'] },
  veliTel: { exact: ['veli telefon', 'veli telefonu', 'veli tel', 'telefon', 'cep telefonu', 'veli cep'], partial: ['telefon', 'tel'] },
  veliEposta: { exact: ['veli e-posta', 'veli eposta', 'e-posta', 'eposta', 'e posta', 'mail', 'veli mail'], partial: ['posta', 'mail'] },
};

export interface AdaySatiri {
  satir: number;
  ad_soyad: string;
  okul: string;
  duzey: number | null;
  veli_ad: string;
  veli_tel: string;
  veli_eposta: string;
  sorun: string | null;
}

/** "6", "6. sınıf", "6-A", "6/B", "Altıncı" değil: yalnız baştaki 1-12 sayısı */
export function duzeyOku(ham: string): number | null {
  const m = String(ham || '').trim().match(/^(\d{1,2})(?!\d)/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 12 ? n : null;
}

export function adaySatirlariniOku(headers: string[], rows: SheetRow[], duzeyler: number[]): { satirlar: AdaySatiri[]; tcVar: boolean } {
  const kol = resolveColumns(headers, ADAY_SUTUNLARI);
  const al = (r: SheetRow, f: AdayAlan) => (kol[f] ? String(r.values[kol[f] as string] ?? '').trim() : '');
  const tcVar = headers.some((h) => tcBasligiMi(h));
  const satirlar = rows
    .map((r): AdaySatiri => {
      const ad_soyad = (al(r, 'adSoyad') || `${al(r, 'ad')} ${al(r, 'soyad')}`).replace(/\s+/g, ' ').trim();
      const duzey = duzeyOku(al(r, 'sinif'));
      const tel = normalizeTurkishPhone(al(r, 'veliTel'));
      const veli_eposta = al(r, 'veliEposta').toLowerCase();
      let sorun: string | null = null;
      if (ad_soyad.length < 2) sorun = 'Ad soyad yok';
      else if (duzey === null) sorun = 'Sınıf okunamadı';
      else if (!duzeyler.includes(duzey)) sorun = `${duzey}. sınıf bu sınavda yok`;
      else if (!tel.valid) sorun = 'Veli telefonu geçersiz';
      else if (veli_eposta && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(veli_eposta)) sorun = 'Veli e-postası geçersiz';
      else if (!tel.value && !veli_eposta) sorun = 'Veli telefonu ya da e-postası yok';
      return { satir: r.rowNumber, ad_soyad, okul: al(r, 'okul'), duzey, veli_ad: al(r, 'veliAd'), veli_tel: tel.value, veli_eposta, sorun };
    })
    .filter((s) => s.ad_soyad || s.veli_tel || s.veli_eposta);
  return { satirlar, tcVar };
}
