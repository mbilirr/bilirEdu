// ============================================================================
// Aşama 664: ÖĞRENCİ "AYRILDI / NAKİL" — silmeden arşive alma ve geri getirme (sql/664)
// Kurum ayarı varsayılan kapalı. Ayrılan öğrenci giremez, etkin listelerde görünmez (mezun gibi); geçmişi silinmez.
// ============================================================================
import { supabase } from '../lib/supabase';

export type AyrilisNeden = 'nakil' | 'ayrildi';
export const NEDEN_YAZI: Record<AyrilisNeden, string> = { nakil: 'Nakil gitti', ayrildi: 'Ayrıldı' };
export type AyrilanOgrenci = { id: string; ad: string; no: string; sinif: string; neden: AyrilisNeden; not: string; tarih: string | null; kim: string; arsivde: boolean };

const kuruluDegil = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST202' || /ogrenci_ayril|schema cache/i.test(e.message || ''));
export const AYRILIS_KURULU_DEGIL = "Ayrıldı / Nakil için veritabanı kurulu değil. Supabase SQL Editor'de sql/664_ogrenci_ayrildi.sql dosyasını çalıştırın.";

/** Kurumda açık mı? Kurulu değilse ya da okunamazsa false (düğme görünmez, silme eskisi gibi) */
export async function ayrilisAcik(kurumId?: string | null): Promise<boolean> {
  const { data, error } = await supabase.rpc('ogrenci_ayrildi_acik', kurumId ? { p_kurum: kurumId } : {});
  return !error && data === true;
}

/** null: kurulu değil */
export async function ayrilisAyarOku(kurumId?: string | null): Promise<boolean | null> {
  const { data, error } = await supabase.rpc('ogrenci_ayrildi_acik', kurumId ? { p_kurum: kurumId } : {});
  if (error) return kuruluDegil(error) ? null : false;
  return data === true;
}

export async function ayrilisAyarKaydet(kurumId: string, acik: boolean): Promise<boolean> {
  const { data, error } = await supabase.rpc('ogrenci_ayrildi_ayar_kaydet', { p_kurum: kurumId, p_acik: acik });
  if (error) throw new Error(kuruluDegil(error) ? AYRILIS_KURULU_DEGIL : error.message);
  return data === true;
}

export async function ayrildiIsaretle(ids: string[], neden: AyrilisNeden, not = ''): Promise<number> {
  const { data, error } = await supabase.rpc('ogrenci_ayrildi_isaretle', { p_ids: ids, p_neden: neden, p_not: not });
  if (error) throw new Error(kuruluDegil(error) ? AYRILIS_KURULU_DEGIL : error.message);
  return Number(data) || 0;
}

export async function ayrildiGeriAl(id: string): Promise<void> {
  const { error } = await supabase.rpc('ogrenci_ayrildi_geri_al', { p_id: id });
  if (error) throw new Error(kuruluDegil(error) ? AYRILIS_KURULU_DEGIL : error.message);
}

export async function ayrilanlariOku(kurumId?: string | null): Promise<AyrilanOgrenci[]> {
  const { data, error } = await supabase.rpc('ogrenci_ayrilanlar', kurumId ? { p_kurum: kurumId } : {});
  if (error) throw new Error(kuruluDegil(error) ? AYRILIS_KURULU_DEGIL : error.message);
  return (Array.isArray(data) ? data : []).map((x: any) => ({
    id: String(x.id),
    ad: String(x.ad || ''),
    no: String(x.no || ''),
    sinif: String(x.sinif || ''),
    neden: x.neden === 'nakil' ? 'nakil' : 'ayrildi',
    not: String(x.not || ''),
    tarih: x.tarih || null,
    kim: String(x.kim || ''),
    arsivde: !!x.arsivde,
  }));
}
