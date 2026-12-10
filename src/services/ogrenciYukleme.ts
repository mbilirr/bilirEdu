// ============================================================================
// Aşama 666: toplu öğrenci yüklemesinin kaydı ve geri alınması (sql/666). Silme mevcut silme işlemiyle yapılır.
// ============================================================================
import { supabase } from '../lib/supabase';

export type Yukleme = { id: string; tarih: string; kim: string; dosya: string; sayi: number; mevcut: number; geriAlindi: string | null };
export const YUKLEME_KURULU_DEGIL = "Son yüklemeler için veritabanı kurulu değil. Supabase SQL Editor'de sql/666_ogrenci_yukleme.sql dosyasını çalıştırın.";
const kuruluDegil = (e: { code?: string; message?: string }) => e.code === 'PGRST202' || /ogrenci_yukleme|schema cache/i.test(e.message || '');

/** Yüklemeyi kaydeder; kurulu değilse ya da yazılamazsa sessizce null (yükleme bundan etkilenmez) */
export async function yuklemeKaydet(ids: string[], dosya: string | null): Promise<string | null> {
  if (!ids.length) return null;
  const { data, error } = await supabase.rpc('ogrenci_yukleme_kaydet', { p_ids: ids, p_dosya: dosya || '' });
  return error ? null : (data as string | null);
}

export async function yuklemeleriOku(): Promise<Yukleme[]> {
  const { data, error } = await supabase.rpc('ogrenci_yuklemeleri');
  if (error) throw new Error(kuruluDegil(error) ? YUKLEME_KURULU_DEGIL : error.message);
  return (Array.isArray(data) ? data : []).map((x: any) => ({
    id: String(x.id),
    tarih: String(x.tarih || ''),
    kim: String(x.kim || ''),
    dosya: String(x.dosya || ''),
    sayi: Number(x.sayi) || 0,
    mevcut: Number(x.mevcut) || 0,
    geriAlindi: x.geri_alindi || null,
  }));
}

export async function yuklemeOgrencileri(id: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('ogrenci_yukleme_ogrencileri', { p_id: id });
  if (error) throw new Error(kuruluDegil(error) ? YUKLEME_KURULU_DEGIL : error.message);
  return Array.isArray(data) ? data.map(String) : [];
}

export async function yuklemeKapat(id: string): Promise<void> {
  const { error } = await supabase.rpc('ogrenci_yukleme_kapat', { p_id: id });
  if (error) throw new Error(kuruluDegil(error) ? YUKLEME_KURULU_DEGIL : error.message);
}
