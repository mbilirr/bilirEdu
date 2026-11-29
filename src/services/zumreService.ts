// ============================================================================
// Aşama 438: Zümreler — veritabanı işlevi zumre_ozet (sql/438). Tek istek, birkaç KB.
// Zümre = öğretmenin kayıtlı branşı (zümre başkanı rolüyle aynı kural). İdare bütün zümreleri, zümre başkanı kendininkini alır.
// ============================================================================
import { supabase } from '../lib/supabase';

const KURULU_DEGIL = "Zümreler için veritabanı işlevi kurulu değil. Supabase SQL Editor'de sql/438_zumre_ozeti.sql dosyasını çalıştırın.";

export interface ZumreUyesi {
  id: string;
  ad: string;
  brans: string;
  baskan: boolean;
  dersler: Array<{ sinif: string; ders: string }>;
}
export interface ZumreOzeti {
  zumreler: Array<{ ad: string; n: number }>;
  secili: string | null;
  bas: string;
  bit: string;
  dersler?: string[];
  uyeler?: ZumreUyesi[];
  etut?: { toplam: number; ogrenci: number; yoklama: number; katilim: number | null; ogretmen: Record<string, number>; ders: Array<{ d: string; n: number }> };
  evrak?: { toplam: number; donemde: number; tur: Record<string, number>; son: Array<{ id: string; ad: string; tur: string; ders: string; kim: string; t: string }> };
  etkinlik?: Array<{ id: string; ad: string; t: string; bitis: string | null; zumre: string; yer: string }>;
  deneme?: Array<{ ad: string; t: string | null; sinif: string; ders: string; soru: number; net: number; ogrenci: number }>;
}

export async function zumreOzetOku(zumre: string | null, bas: string, bit: string): Promise<ZumreOzeti> {
  const { data, error } = await supabase.rpc('zumre_ozet', { p_zumre: zumre, p_bas: bas, p_bit: bit });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883' || /zumre_ozet/.test(error.message || '')) throw new Error(KURULU_DEGIL);
    throw new Error(error.message || 'Zümre bilgisi okunamadı.');
  }
  return data as ZumreOzeti;
}
