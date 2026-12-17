// ============================================================================
// Aşama 758: BURSLULUK — puan hesabı, optik TXT ve Excel'den puan okuma (saf; ekran ve sınama aynı işlevi kullanır).
//  Puan: "dogru" → doğru sayısı; "dyd3" → doğru − yanlış ÷ 3 (eksiye düşmez). SQL burs_puan_hesap ile aynı.
//  Optik: Deneme bölümünün format okuyucusu (parseTxt) YALNIZ OKUNUR; Deneme'ye hiçbir şey yazılmaz.
//  Aday optikteki "numara" alanıyla eşleşir (aday no). Ad, TC okunmaz/saklanmaz.
// ============================================================================
import { resolveColumns, type ColumnSpec, type SheetRow } from '../importNormalize';
import type { OptikRow } from '../deneme/optik';
import type { BursPuanYontemi } from './tipler';

export function puanHesapla(yontem: BursPuanYontemi, d: number | null, y: number): number | null {
  if (d === null || !Number.isFinite(d)) return null;
  const p = yontem === 'dyd3' ? Math.max(d - (y || 0) / 3, 0) : d;
  return Math.round(p * 1000) / 1000;
}

export interface PuanSatiri {
  aday_no: string;
  d: number | null;
  y: number;
  b: number;
  acik: number | null;
  /** ekranda gösterim için */
  kaynak: string;
  sorun: string | null;
}

/** Cevap anahtarı: yalnız A-E harfleri; boşluk, virgül, rakam atılır ("1A 2B…" da okunur) */
export const anahtarTemizle = (s: string) =>
  String(s || '')
    .toLocaleUpperCase('tr-TR')
    .replace(/\d+[).:-]?/g, '')
    .replace(/[^A-E]/g, '');

/** Bir adayın cevapları ile anahtar karşılaştırılır; anahtarın uzunluğu soru sayısıdır */
export function cevapPuanla(cevap: string, anahtar: string): { d: number; y: number; b: number } {
  let d = 0;
  let y = 0;
  let b = 0;
  for (let i = 0; i < anahtar.length; i++) {
    const c = (cevap[i] || ' ').toLocaleUpperCase('tr-TR');
    if (!/[A-E]/.test(c)) b++;
    else if (c === anahtar[i]) d++;
    else y++;
  }
  return { d, y, b };
}

/** Optik satırları → puan satırları. Bütün ders alanları sırayla uç uca eklenir (tek kitapçık). */
export function optikSatirlari(rows: OptikRow[], adayDuzey: Map<string, number>, anahtarlar: Record<number, string>): PuanSatiri[] {
  const gorulen = new Set<string>();
  return rows.map((r) => {
    const no = String(r.number || '').replace(/^0+(?=\d)/, '');
    const kaynak = `${r.file} · satır ${r.line}`;
    const bos = { aday_no: no, d: null, y: 0, b: 0, acik: null, kaynak };
    if (!no) return { ...bos, sorun: 'Aday no okunamadı' };
    const duzey = adayDuzey.get(no);
    if (duzey === undefined) return { ...bos, sorun: 'Bu sınavda bu aday no yok' };
    if (gorulen.has(no)) return { ...bos, sorun: 'Aynı aday no ikinci kez' };
    gorulen.add(no);
    const anahtar = anahtarlar[duzey] || '';
    if (!anahtar) return { ...bos, sorun: `${duzey}. sınıf cevap anahtarı girilmedi` };
    const cevap = Object.values(r.answers).join('');
    return { ...bos, ...cevapPuanla(cevap, anahtar), sorun: null };
  });
}

export type PuanAlan = 'no' | 'd' | 'y' | 'b' | 'acik';
export const PUAN_SUTUNLARI: Record<PuanAlan, ColumnSpec> = {
  no: { exact: ['aday no', 'aday numarası', 'aday numarasi', 'no', 'numara', 'öğrenci no', 'sınav no'], partial: ['aday no', 'numara'] },
  d: { exact: ['doğru', 'd', 'doğru sayısı', 'toplam doğru'], partial: ['doğru'] },
  y: { exact: ['yanlış', 'y', 'yanlış sayısı', 'toplam yanlış'], partial: ['yanlış'] },
  b: { exact: ['boş', 'b', 'boş sayısı', 'toplam boş'], partial: ['boş'] },
  acik: { exact: ['açık uçlu', 'açık uçlu puan', 'açık uçlu puanı', 'yazılı', 'yazılı puan'], partial: ['açık uç'] },
};

const sayi = (v: string): number | null => {
  const t = String(v ?? '').trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

export function excelPuanSatirlari(headers: string[], rows: SheetRow[], adayDuzey: Map<string, number>): PuanSatiri[] {
  const kol = resolveColumns(headers, PUAN_SUTUNLARI);
  if (!kol.no || !kol.d) return [];
  const al = (r: SheetRow, f: PuanAlan) => (kol[f] ? String(r.values[kol[f] as string] ?? '').trim() : '');
  const gorulen = new Set<string>();
  return rows
    .map((r): PuanSatiri => {
      const no = al(r, 'no').replace(/\.0+$/, '').replace(/^0+(?=\d)/, '');
      const d = sayi(al(r, 'd'));
      const y = sayi(al(r, 'y'));
      const b = sayi(al(r, 'b'));
      const acik = sayi(al(r, 'acik'));
      const s: PuanSatiri = { aday_no: no, d, y: y ?? 0, b: b ?? 0, acik, kaynak: `satır ${r.rowNumber}`, sorun: null };
      const tamMi = (n: number | null) => n === null || (Number.isInteger(n) && n >= 0);
      if (!no) s.sorun = 'Aday no yok';
      else if (!adayDuzey.has(no)) s.sorun = 'Bu sınavda bu aday no yok';
      else if (gorulen.has(no)) s.sorun = 'Aynı aday no ikinci kez';
      else if (d === null) s.sorun = 'Doğru sayısı yok';
      else if (!tamMi(d) || !tamMi(y) || !tamMi(b)) s.sorun = 'Doğru, yanlış, boş 0 ya da pozitif tam sayı olmalı';
      else if (acik !== null && !(acik >= 0 && acik <= 100)) s.sorun = 'Açık uçlu puan 0-100 arasında olmalı';
      if (no) gorulen.add(no);
      return s;
    })
    .filter((s) => s.aday_no || s.d !== null);
}

/** Sunucuya giden biçim */
export const sunucuSatiri = (s: Pick<PuanSatiri, 'aday_no' | 'd' | 'y' | 'b' | 'acik'>) => ({ aday_no: s.aday_no, d: s.d, y: s.y, b: s.b, acik: s.acik });

/** Burs oranının okunuşu */
export const oranYaz = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n > 0 ? `%${n}` : 'Burs yok');
