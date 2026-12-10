// ============================================================================
// Aşama 662: YÖNETİM — silme öncesi etki özeti (salt okur, sql/662 yonetim_etki_ozeti)
// Yalnız sayı döner. İşlev kurulu değilse ya da okunamazsa null: pencere eskisi gibi açılır (özet görünmez).
// ============================================================================
import { supabase } from '../lib/supabase';

export type EtkiTur = 'ogrenci' | 'ogretmen';
export type EtkiOzeti = Record<string, number>;

export async function silmeEtkisiOku(tur: EtkiTur, ids: string[]): Promise<EtkiOzeti | null> {
  if (!ids.length) return null;
  const { data, error } = await supabase.rpc('yonetim_etki_ozeti', { p_tur: tur, p_ids: ids.slice(0, 2000) });
  if (error || !data || typeof data !== 'object') return null;
  const out: EtkiOzeti = {};
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) out[k] = Number(v) || 0;
  return out;
}

const ETIKET: Record<string, string> = {
  odev_teslimi: 'ödev teslimi',
  kocluk: 'koçluk kaydı',
  veli: 'veli bağlantısı / görüşmesi',
  izin: 'gün izni',
  ders_saati: 'ders programı saati',
  ders_gecmisi: 'geçmiş program satırı',
  vekillik: 'vekillik',
  sinif_dersi: 'sınıf-ders eşleşmesi',
  sinif_ogretmenligi: 'sınıf öğretmenliği',
  unvan: 'unvan',
};

/** "3 ödev teslimi, 2 koçluk kaydı" — sıfır olanlar yazılmaz; hiç yoksa boş dizi */
export function etkiSatirlari(o: EtkiOzeti | null): string[] {
  if (!o) return [];
  return Object.keys(ETIKET)
    .filter((k) => (o[k] || 0) > 0)
    .map((k) => `${o[k].toLocaleString('tr-TR')} ${ETIKET[k]}`);
}
