// ============================================================================
// Aşama 435: Öğrenci 360° karnesi — veritabanı işlevi ogrenci_360 (sql/435). Tek istek, birkaç KB.
// Yetki ve bölüm açıklığı veritabanında denetlenir; ekran yalnız dönen kartları çizer.
// ============================================================================
import { supabase } from '../lib/supabase';

const KURULU_DEGIL = "Öğrenci karnesi için veritabanı işlevi kurulu değil. Supabase SQL Editor'de sql/435_ogrenci_360.sql dosyasını çalıştırın.";

export async function ogrenci360Oku(ogrenciId: string, bas: string, bit: string): Promise<any> {
  const { data, error } = await supabase.rpc('ogrenci_360', { p_student_id: ogrenciId, p_bas: bas, p_bit: bit });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883' || /ogrenci_360/.test(error.message || '')) throw new Error(KURULU_DEGIL);
    throw new Error(error.message || 'Karne okunamadı.');
  }
  return data;
}
