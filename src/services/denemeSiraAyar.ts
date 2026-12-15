// ============================================================================
// Aşama 704: Kurum ayarı "Öğrenciye deneme sırasını göster" (varsayılan AÇIK, bugünkü gibi).
// Kapalıyken öğrenci ekranında ve öğrencinin indirdiği karnede sınıf / kurum sırası yerine
// sınıf ortalamasına göre fark ve kurum içi yüzdelik görünür. Öğretmen ekranları değişmez.
// Veritabanı: 704 SQL (deneme_sira_goster, deneme_sira_ayar_kaydet).
// ============================================================================
import { supabase } from '../lib/supabase';

const kuruluDegil = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || /deneme_sira_|schema cache/i.test(e.message || ''));
export const SIRA_AYAR_KURULU_DEGIL = "Bu ayar için Supabase SQL Editor'de 704-deneme-sira-ve-ogrenci-yetkisi.sql dosyasını çalıştırın.";

/** Sıra gösterilsin mi? Kurulu değilse null; okunamazsa true (bugünkü gibi sıra görünür). Öğrenci için kendi kurumu. */
export async function denemeSiraGoster(kurumId?: string | null): Promise<boolean | null> {
  const { data, error } = await supabase.rpc('deneme_sira_goster', kurumId ? { p_kurum: kurumId } : {});
  if (error) return kuruluDegil(error) ? null : true;
  return data !== false;
}

export async function denemeSiraAyarKaydet(kurumId: string, goster: boolean): Promise<boolean> {
  const { data, error } = await supabase.rpc('deneme_sira_ayar_kaydet', { p_kurum: kurumId, p_goster: goster });
  if (error) throw new Error(kuruluDegil(error) ? SIRA_AYAR_KURULU_DEGIL : error.message);
  return data !== false;
}
