// ============================================================================
// Aşama 408: Veli iletişimi — aylık veli araması (sql/408). Okuma ve yazma yalnız bu dosyadan.
//  • Kim neyi görür veritabanında hesaplanır (yazan öğretmen / idare / yönlendirilmiş rehberlik); ekran ayrıca süzmez.
//  • Tabloya doğrudan yazma izni yoktur; kaydetme işlevi yetkiyi, 24 saat kuralını ve alanları kendisi denetler.
// ============================================================================
import { supabase } from '../lib/supabase';
import type { AramaKaydi, AramaListesi, AramaSonucu, YonlendirmeHedefi } from '../lib/veliArama';

const KURULU_DEGIL = "Veli iletişimi için veritabanı kurulu değil. Supabase SQL Editor'de sql/408_veli_iletisim_aylik_arama.sql dosyasını çalıştırın.";
const kuruluDegil = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || e.code === '42P01' || e.code === 'PGRST205' || /veli_arama_|veli_gorusme/.test(e.message || ''));
function hata(e: { code?: string; message?: string } | null, yedek: string): Error {
  if (kuruluDegil(e) && !/^[A-ZÇĞİÖŞÜ]/.test(e?.message || '')) return new Error(KURULU_DEGIL);
  return new Error(e?.message || yedek);
}

export async function veliAramaListesi(): Promise<AramaListesi> {
  const { data, error } = await supabase.rpc('veli_arama_listesi');
  if (error) throw hata(error, 'Veli listesi okunamadı.');
  return data as AramaListesi;
}

/** Bir öğrencinin bu öğretmence girilmiş geçmiş kayıtları (yeniden eskiye, son 24 ay) */
export async function veliAramaGecmis(studentId: string): Promise<AramaKaydi[]> {
  const { data, error } = await supabase.rpc('veli_arama_gecmis', { p_student: studentId });
  if (error) throw hata(error, 'Geçmiş okunamadı.');
  return (data || []) as AramaKaydi[];
}

export interface AramaKaydiGiris {
  /** dolu: 24 saat içindeki kaydı düzelt */
  id?: string;
  student_id: string;
  durum: AramaSonucu;
  gorusulen: string;
  veli_sira: number | null;
  notu: string;
  tekrar_tarihi: string | null;
  yonlendir: YonlendirmeHedefi[];
}

/** Tarih ve saat sunucudan yazılır; dönen satır ekranda doğrudan kullanılır */
export async function veliGorusmeKaydet(g: AramaKaydiGiris): Promise<AramaKaydi> {
  const { data, error } = await supabase.rpc('veli_gorusme_kaydet', { p: g });
  if (error) throw hata(error, 'Kayıt yapılamadı.');
  return data as AramaKaydi;
}
