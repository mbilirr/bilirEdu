// ============================================================================
// Aşama 436: öğretmen çalışma karnesi — veritabanı işlevi ogretmen_karnesi (sql/436). Tek istek, birkaç KB.
// ============================================================================
import { supabase } from '../lib/supabase';

const KURULU_DEGIL = "Öğretmen karnesi için veritabanı işlevi kurulu değil. Supabase SQL Editor'de sql/436_ogretmen_karnesi.sql dosyasını çalıştırın.";

export async function ogretmenKarnesiOku(teacherId: string, bas: string, bit: string): Promise<any> {
  const { data, error } = await supabase.rpc('ogretmen_karnesi', { p_teacher_id: teacherId, p_bas: bas, p_bit: bit });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883' || /ogretmen_karnesi/.test(error.message || '')) throw new Error(KURULU_DEGIL);
    throw new Error(error.message || 'Karne okunamadı.');
  }
  return data;
}
