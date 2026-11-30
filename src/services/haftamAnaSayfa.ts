// ============================================================================
// Aşama 431: Haftam › öğretmen ana sayfası için küçük okuma (haftam_bu_hafta) ve ana sayfadan plana gitme.
// Ayrı dosyadır: ana sayfa yalnız bunu yükler (plan okuyucu ve deneme hesabı ana sayfaya inmez).
// ============================================================================
import { supabase } from '../lib/supabase';

export interface HaftamBuHaftaSatir {
  id: string;
  ders: string;
  duzey: number;
  bas: string;
  bit: string;
  kisa: string;
  kaynak: 'idare' | 'kisisel';
}
/** Ana sayfa "Bu hafta": yalnız kendi dersleri (431 kurulmadıysa boş) */
export async function haftamBuHafta(): Promise<HaftamBuHaftaSatir[]> {
  const { data, error } = await supabase.rpc('haftam_bu_hafta');
  if (error) return [];
  return (data as HaftamBuHaftaSatir[] | null) || [];
}
/** Ana sayfadan bir plana gitme: Haftam açılınca bu plan açılır (tek seferlik, yalnız bu sekmede) */
const AC_ANAHTAR = 'haftam-ac';
export const haftamAcilacak = (id: string | null) => {
  try {
    if (id) sessionStorage.setItem(AC_ANAHTAR, id);
    else sessionStorage.removeItem(AC_ANAHTAR);
  } catch {
    /* depolama kapalı */
  }
};
export const haftamAcilacakOku = (): string | null => {
  try {
    const v = sessionStorage.getItem(AC_ANAHTAR);
    sessionStorage.removeItem(AC_ANAHTAR);
    return v;
  } catch {
    return null;
  }
};

