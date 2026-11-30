// ============================================================================
// Aşama 446: optik formatın SADE görünümü (Açıklama | Başlangıç | Adet + dersler).
// Alan listesi ↔ sade model çevirisi tek yerde; ekran (OptikFormatEditor) ve testler bunu kullanır.
// ============================================================================
import { fieldsLength, type FieldRole, type OptikField } from './optik';
import type { ExamSubject } from './lgs';

/** Sade formun bilgi satırları (sıra ekrandaki sıradır) */
export type BilgiKey = 'name' | 'surname' | 'number' | 'grade' | 'section' | 'tc' | 'booklet';
export const BILGI: Array<{ key: BilgiKey; ad: string; ipucu: string }> = [
  { key: 'name', ad: 'Adı', ipucu: 'Optikte ad ve soyad tek kutudaysa buraya yazın, Soyadı’nı boş bırakın' },
  { key: 'surname', ad: 'Soyadı', ipucu: 'Ayrı kutu yoksa boş bırakın' },
  { key: 'number', ad: 'Öğrenci No', ipucu: '' },
  { key: 'grade', ad: 'Sınıf', ipucu: '' },
  { key: 'section', ad: 'Şube', ipucu: '' },
  { key: 'tc', ad: 'TC Kimlik No', ipucu: 'Okunur ama hiçbir yere kaydedilmez' },
  { key: 'booklet', ad: 'Kitapçık', ipucu: '' },
];
export type Hucre = { start: number | null; width: number | null };
export interface SadeModel {
  bilgi: Record<BilgiKey, Hucre>;
  ders: Record<string, number | null>; // ders → başlangıç
}

/** Alan listesi sade forma sığıyor mu? Sığıyorsa modeli döner */
export function sadeModelden(fields: OptikField[], subjects: ExamSubject[]): SadeModel | null {
  const bilgi = Object.fromEntries(BILGI.map((b) => [b.key, { start: null, width: null }])) as Record<BilgiKey, Hucre>;
  const ders: Record<string, number | null> = Object.fromEntries(subjects.map((s) => [s.key, null]));
  const gorulen = new Set<string>();
  for (const f of fields) {
    if (f.role === 'ignore') continue;
    if (f.role === 'answers') {
      if (!f.subject || !(f.subject in ders) || gorulen.has(`a:${f.subject}`)) return null;
      // blok denemenin soru sayısından darsa sade form genişletip komşu alana taşırdı → gelişmiş tablo
      if (f.width < (subjects.find((s) => s.key === f.subject)?.count || 1)) return null;
      gorulen.add(`a:${f.subject}`);
      ders[f.subject] = f.start;
      continue;
    }
    const key: BilgiKey = f.role === 'fullname' ? 'name' : (f.role as BilgiKey);
    if (!(key in bilgi) || gorulen.has(key)) return null;
    if (f.role === 'fullname' && gorulen.has('surname')) return null;
    gorulen.add(key);
    bilgi[key] = { start: f.start, width: f.width };
  }
  return { bilgi, ders };
}

/** Sade modelden alan listesi (kimlikler sabit: aynı satır her düzenlemede aynı alan kalır).
 *  satirUzunluk: TXT satırının boyu; okunmayan son karakterler (cinsiyet, oturum…) "Kullanılmaz" alanıyla kapatılır,
 *  yoksa TXT "satırlar formattan uzun" hatası verirdi (Aşama 446 kök neden). */
export function sadeAlanlar(m: SadeModel, subjects: ExamSubject[], satirUzunluk = 0): OptikField[] {
  const out: OptikField[] = [];
  const soyadVar = !!(m.bilgi.surname.start && m.bilgi.surname.width);
  for (const b of BILGI) {
    const h = m.bilgi[b.key];
    if (!h.start || !h.width) continue;
    const role: FieldRole = b.key === 'name' && !soyadVar ? 'fullname' : b.key;
    out.push({ id: `sade-${b.key}`, label: role === 'fullname' ? 'Adı Soyadı' : b.ad, role, start: h.start, width: h.width });
  }
  for (const s of subjects) {
    const st = m.ders[s.key];
    if (!st) continue;
    out.push({ id: `sade-ders-${s.key}`, label: s.name, role: 'answers', subject: s.key, start: st, width: Math.max(1, s.count) });
  }
  const son = fieldsLength(out);
  if (out.length && satirUzunluk > son) out.push({ id: 'sade-son', label: 'Satır sonu', role: 'ignore', start: son + 1, width: satirUzunluk - son });
  return out;
}

