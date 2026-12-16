import type { HomeworkResource, HomeworkSubmission } from '../types';

// Aşama 708: öğrencinin gerçek teslimi ile öğretmenin kontrol işaretini ayırmak için ortak kurallar.
// sql/708 kuruluysa sunucu iki ayrı saat tutar: ogrenciTeslimAt (öğrencinin İLK teslimi) ve kontrolAt (öğretmenin son
// işareti). Kurulu değilse (alan hiç gelmez, undefined) eski kayıttan tahmin edilir: öğretmenin otomatik notuyla açılan
// boş satır öğrenci teslimi sayılmaz.

// Öğretmen "Yaptı / Eksik ..." işaretlerken satır yoksa yazılan otomatik notlar (öğrencinin yazdığı not değildir)
export const OGRETMEN_KONTROL_NOTLARI: ReadonlySet<string> = new Set([
  'Ödev tamamlandı',
  'Eksik ödev',
  'Ödev yapılmadı',
  'İzinli',
  'Ödev getirilmedi', // Aşama 708: 624'te eklenen not burada eksikti
  'Derse gelmedi',
]);

/** Teslimde öğrencinin bir içeriği (not, bağlantı ya da dosya) var mı? Boş teslim gönderilmez (B10-01). */
export function teslimIcerigiVar(notes?: string | null, link?: string | null, resources?: HomeworkResource[] | null): boolean {
  return (notes || '').trim() !== '' || (link || '').trim() !== '' || (Array.isArray(resources) && resources.length > 0);
}

function ogrenciIcerigi(s: HomeworkSubmission): boolean {
  const not = (s.notes || '').trim();
  return (not !== '' && !OGRETMEN_KONTROL_NOTLARI.has(not)) || teslimIcerigiVar('', s.attachmentLink, s.resources);
}

function zaman(iso?: string | null): number {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(t) ? t : NaN;
}

/** Öğrenci bu ödevi sistemden gerçekten teslim etti mi (öğretmenin işaretiyle açılan satır sayılmaz)? */
export function ogrenciTeslimEtti(s?: HomeworkSubmission | null): boolean {
  if (!s) return false;
  if (s.ogrenciTeslimAt !== undefined) return !!s.ogrenciTeslimAt;
  return s.status !== 'not_submitted' && ogrenciIcerigi(s);
}

/** Öğrencinin ilk teslim saati (bilinmiyorsa son teslim saati; teslim yoksa boş) */
export function ilkTeslimZamani(s?: HomeworkSubmission | null): string | undefined {
  if (!s || !ogrenciTeslimEtti(s)) return undefined;
  return s.ogrenciTeslimAt || s.submittedAt || undefined;
}

/** İlk tesliminden sonra öğrenci teslimini güncelledi mi (bir dakikadan uzun ara)? */
export function teslimGuncellendi(s?: HomeworkSubmission | null): boolean {
  if (!s || !s.ogrenciTeslimAt) return false;
  const ilk = zaman(s.ogrenciTeslimAt);
  const son = zaman(s.submittedAt);
  return Number.isFinite(ilk) && Number.isFinite(son) && son - ilk > 60_000;
}

/** Öğretmen işaretledikten SONRA öğrenci teslim etti / güncelledi mi? (öğretmen yeniden bakmalı) */
export function kontroldenSonraTeslim(s?: HomeworkSubmission | null): boolean {
  if (!s || !s.checkStatus || !s.kontrolAt || !ogrenciTeslimEtti(s)) return false;
  const k = zaman(s.kontrolAt);
  const son = zaman(s.submittedAt);
  return Number.isFinite(k) && Number.isFinite(son) && son > k;
}

// Aşama 719 (B8-04, B19-06): öğretmenin işaretlerken yazılan otomatik notu (sunucu odev_kontrol_kaydet) yalnız
// öğretmenin açtığı satırda (öğrenci teslimi yok) ya da şu anki işaretin kendi notuysa gizlenir; öğrencinin teslimde
// yazdığı "Ödev tamamlandı" artık kaybolmaz.
const KONTROL_NOTU: Record<string, string> = { yapti: 'Ödev tamamlandı', eksik: 'Eksik ödev', yapmadi: 'Ödev yapılmadı', izinli: 'İzinli', getirmedi: 'Ödev getirilmedi', gelmedi: 'Derse gelmedi' };
/** Öğrencinin kendi yazdığı not (öğretmenin otomatik notu sayılmaz) */
export function ogrenciNotu(s?: HomeworkSubmission | null): string {
  const not = (s?.notes || '').trim();
  if (!not) return '';
  if (OGRETMEN_KONTROL_NOTLARI.has(not) && (!ogrenciTeslimEtti(s) || (!!s?.checkStatus && KONTROL_NOTU[s.checkStatus] === not))) return '';
  return not;
}
