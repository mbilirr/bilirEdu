// ============================================================================
// Aşama 665: ÖĞRETMEN DEVRET VE "AYRILDI" (sql/665)
// Devret: sınıf öğretmenliği, sınıf-ders eşleşmesi, koçluk grupları. Ders programı saatleri Program kurulumu'ndan taşınır.
// Ayrıldı: program bugünden kapanır (geçmiş satırlar kalır) + hesap askıya alınır (mevcut askıya alma işlemi).
// ============================================================================
import { supabase } from '../lib/supabase';

export type GorevOzeti = { ders_saati: number; sinif_ogretmenligi: number; sinif_dersi: number; kocluk: number };
export type DevirSonucu = { sinif_ogretmenligi: number; sinif_dersi: number; kocluk: number; kocluk_atlanan: number };
export const DEVIR_KURULU_DEGIL = "Devret için veritabanı kurulu değil. Supabase SQL Editor'de sql/665_ogretmen_devret.sql dosyasını çalıştırın.";
const kuruluDegil = (e: { code?: string; message?: string }) => e.code === 'PGRST202' || /ogretmen_(devret|ayrildi|gorev_ozeti)|schema cache/i.test(e.message || '');
const hata = (e: { code?: string; message?: string }) => new Error(kuruluDegil(e) ? DEVIR_KURULU_DEGIL : e.message || 'İşlem yapılamadı.');
const sayi = (o: any, k: string) => Number(o?.[k]) || 0;

/** null: kurulu değil ya da okunamadı (kutu görünmez, silme eskisi gibi) */
export async function gorevOzetiOku(teacherId: string): Promise<GorevOzeti | null> {
  const { data, error } = await supabase.rpc('ogretmen_gorev_ozeti', { p_teacher_id: teacherId });
  if (error || !data) return null;
  return { ders_saati: sayi(data, 'ders_saati'), sinif_ogretmenligi: sayi(data, 'sinif_ogretmenligi'), sinif_dersi: sayi(data, 'sinif_dersi'), kocluk: sayi(data, 'kocluk') };
}

export async function ogretmenDevret(from: string, to: string): Promise<DevirSonucu> {
  const { data, error } = await supabase.rpc('ogretmen_devret', { p_from: from, p_to: to });
  if (error) throw hata(error);
  return { sinif_ogretmenligi: sayi(data, 'sinif_ogretmenligi'), sinif_dersi: sayi(data, 'sinif_dersi'), kocluk: sayi(data, 'kocluk'), kocluk_atlanan: sayi(data, 'kocluk_atlanan') };
}

export async function ogretmenAyrildi(teacherId: string): Promise<number> {
  const { data, error } = await supabase.rpc('ogretmen_ayrildi', { p_teacher_id: teacherId });
  if (error) throw hata(error);
  return sayi(data, 'kapanan_saat');
}

/** "1 sınıf öğretmenliği, 2 sınıf-ders" — sıfırlar yazılmaz */
export function gorevSatirlari(o: Partial<GorevOzeti & DevirSonucu> | null): string[] {
  if (!o) return [];
  const E: Array<[keyof (GorevOzeti & DevirSonucu), string]> = [
    ['ders_saati', 'ders programı saati'],
    ['sinif_ogretmenligi', 'sınıf öğretmenliği'],
    ['sinif_dersi', 'sınıf-ders eşleşmesi'],
    ['kocluk', 'koçluk grubu'],
  ];
  return E.filter(([k]) => (o[k] || 0) > 0).map(([k, ad]) => `${o[k]} ${ad}`);
}
