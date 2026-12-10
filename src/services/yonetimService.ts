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

// ============================================================================
// Aşama 663: "Bu kişi ne görür?" — kişinin KAYITLI yetkileriyle veritabanının kendi kuralları (sql/663 yetki_onizle)
// İşlev kurulu değilse ya da okunamazsa hata metni döner; pencere sekmesi bunu yazar.
// ============================================================================
export type YetkiOnizleme = {
  giris: boolean;
  durum: string;
  rollerAcik: boolean;
  idare: boolean;
  roller: string[];
  bolumler: Record<string, boolean>;
  kurumKapali: string[];
  izinler: Record<string, 'allow' | 'deny' | null>;
};

export async function yetkiOnizle(teacherId: string): Promise<YetkiOnizleme | string> {
  const { data, error } = await supabase.rpc('yetki_onizle', { p_teacher_id: teacherId });
  if (error) {
    if (error.code === 'PGRST202' || /yetki_onizle/.test(error.message || '')) return 'Önizleme kurulu değil (sql/663).';
    return error.message || 'Önizleme okunamadı.';
  }
  const d = (data || {}) as Record<string, any>;
  return {
    giris: !!d.giris,
    durum: String(d.durum || ''),
    rollerAcik: !!d.roller_acik,
    idare: !!d.idare,
    roller: Array.isArray(d.roller) ? d.roller : [],
    bolumler: d.bolumler && typeof d.bolumler === 'object' ? d.bolumler : {},
    kurumKapali: Array.isArray(d.kurum_kapali) ? d.kurum_kapali : [],
    izinler: d.izinler && typeof d.izinler === 'object' ? d.izinler : {},
  };
}
