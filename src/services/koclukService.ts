// ============================================================================
// Aşama 490: Koçluk grupları — okuma ve yazma yalnız bu dosyadan (sql/490).
//  • Kim hangi grubu görür veritabanında hesaplanır (koç kendi grubunu; müdür/kurum yön./rehberlik hepsini); ekran ayrıca süzmez.
//  • Tablolara doğrudan yazma izni yoktur; işlevler yetkiyi, bölüm açıklığını ve sınırları kendisi denetler.
//  • Öğrenci iletişim bilgisi (e-posta, telefon, veli) bu hizmetten hiç gelmez.
// ============================================================================
import { supabase } from '../lib/supabase';
import type { KoclukAday, KoclukGrup, KoclukUye } from '../lib/kocluk';

const KURULU_DEGIL = "Koçluk grupları için veritabanı kurulu değil. Supabase SQL Editor'de sql/490_kocluk_gruplari.sql dosyasını çalıştırın.";
const kuruluDegil = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || e.code === '42P01' || e.code === 'PGRST205' || /kocluk_/.test(e.message || '') && /does not exist|schema cache/.test(e.message || ''));
function hata(e: { code?: string; message?: string } | null, yedek: string): Error {
  if (kuruluDegil(e)) return new Error(KURULU_DEGIL);
  return new Error(e?.message || yedek);
}

/** Görebildiğim bütün gruplar (açık ve arşiv); ayırma ekranda */
export async function koclukGruplari(): Promise<KoclukGrup[]> {
  const { data, error } = await supabase.rpc('kocluk_grup_listesi', { p_arsiv: null });
  if (error) throw hata(error, 'Koçluk grupları okunamadı.');
  return (data || []) as KoclukGrup[];
}

export interface KoclukGrupGiris {
  id?: string;
  ad: string;
  /** yalnız hepsini okuyan kişi başka koç adına kurabilir; boş = kendisi */
  koc_id?: string | null;
  arsiv?: boolean;
}

/** Kurar, adı / koçu değiştirir ya da arşivler; dönen grup kimliği */
export async function koclukGrupKaydet(g: KoclukGrupGiris): Promise<string> {
  const { data, error } = await supabase.rpc('kocluk_grup_kaydet', { p: g });
  if (error) throw hata(error, 'Grup kaydedilemedi.');
  return String((data as { id?: string } | null)?.id || '');
}

export interface KoclukAdayAramasi {
  toplam: number;
  liste: KoclukAday[];
}

/** Gruba eklenebilecek öğrenciler (ad / okul no / sınıf araması, düzey süzgeci); yalnız yetkili olduğum öğrenciler */
export async function koclukOgrenciAra(grup: string, q: string, duzey: number | null, limit = 60): Promise<KoclukAdayAramasi> {
  const { data, error } = await supabase.rpc('kocluk_ogrenci_ara', { p_grup: grup, p_q: q, p_duzey: duzey, p_limit: limit });
  if (error) throw hata(error, 'Öğrenciler okunamadı.');
  const d = (data || { toplam: 0, liste: [] }) as KoclukAdayAramasi;
  return { toplam: Number(d.toplam) || 0, liste: d.liste || [] };
}

export async function koclukUyeEkle(grup: string, ogrenciler: string[]): Promise<{ eklenen: number; zaten: number }> {
  const { data, error } = await supabase.rpc('kocluk_uye_ekle', { p_grup: grup, p_ogrenciler: ogrenciler });
  if (error) throw hata(error, 'Öğrenciler eklenemedi.');
  const d = (data || {}) as { eklenen?: number; zaten?: number };
  return { eklenen: Number(d.eklenen) || 0, zaten: Number(d.zaten) || 0 };
}

export async function koclukUyeCikar(grup: string, ogrenci: string): Promise<void> {
  const { error } = await supabase.rpc('kocluk_uye_cikar', { p_grup: grup, p_ogrenci: ogrenci });
  if (error) throw hata(error, 'Öğrenci çıkarılamadı.');
}

export async function koclukUyeListesi(grup: string): Promise<KoclukUye[]> {
  const { data, error } = await supabase.rpc('kocluk_uye_listesi', { p_grup: grup });
  if (error) throw hata(error, 'Üyeler okunamadı.');
  return (data || []) as KoclukUye[];
}
