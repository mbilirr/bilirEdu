// Aşama 672: eski gönderim ve iz kayıtlarının temizliği (yalnız sistem sahibi; Yönetim › Yedek ve bakım)
// Veritabanı işlevi bakim672_log_temizle: önizleme sayar, onayla aynı kuralı hemen çalıştırır. Gece de kendiliğinden çalışır.
import { supabase } from './supabase';

export const ESKI_KAYIT_ADLARI: Record<string, string> = {
  mail_log: 'E-posta gönderim kayıtları',
  sms_log: 'SMS gönderim kayıtları',
  push_log: 'Anlık bildirim kayıtları',
  kullanici_gozu_islemleri: '“Gözüyle bak” işlemleri',
  kullanici_gozu_oturumlari: '“Gözüyle bak” oturumları',
  teacher_role_log: 'Rol değişikliği kayıtları',
  ders_yoklama_gecmis: 'Ders yoklaması değişiklik geçmişi',
  islem_gecmisi: 'İşlem geçmişi',
};

export interface EskiKayitSonucu {
  onizleme: boolean;
  kisaGun: number;
  uzunGun: number;
  satirlar: { tablo: string; ad: string; sayi: number }[];
  toplam: number;
}

/** İşlevin döndürdüğü jsonb'yi ekran satırlarına çevirir (bilinmeyen tablo adı olduğu gibi gösterilir). */
export function eskiKayitOzeti(veri: any): EskiKayitSonucu {
  const t = (veri && typeof veri.tablolar === 'object' && veri.tablolar) || {};
  const satirlar = Object.keys(ESKI_KAYIT_ADLARI)
    .concat(Object.keys(t).filter((k) => !(k in ESKI_KAYIT_ADLARI)))
    .filter((k) => k in t)
    .map((tablo) => ({ tablo, ad: ESKI_KAYIT_ADLARI[tablo] || tablo, sayi: Math.max(0, Number(t[tablo]) || 0) }));
  return {
    onizleme: veri?.onizleme !== false,
    kisaGun: Number(veri?.kisa_gun) || 365,
    uzunGun: Number(veri?.uzun_gun) || 730,
    satirlar,
    toplam: satirlar.reduce((a, s) => a + s.sayi, 0),
  };
}

export async function eskiKayitlariSay(): Promise<EskiKayitSonucu> {
  return eskiKayitCagir(true);
}

export async function eskiKayitlariTemizle(): Promise<EskiKayitSonucu> {
  return eskiKayitCagir(false);
}

async function eskiKayitCagir(onizle: boolean): Promise<EskiKayitSonucu> {
  const { data, error } = await supabase.rpc('bakim672_log_temizle', { p_onizle: onizle });
  if (error) {
    if (/PGRST202|42883|bakim672/i.test(`${error.code || ''} ${error.message || ''}`) && /not find|does not exist|bulunamad/i.test(error.message || ''))
      throw new Error('Bu özellik için 672 SQL dosyası henüz çalıştırılmamış.');
    throw new Error(error.message || 'Eski kayıtlar okunamadı.');
  }
  return eskiKayitOzeti(data);
}
