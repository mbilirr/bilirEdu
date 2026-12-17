// ============================================================================
// Aşama 753: BURSLULUK — okuma ve yazma yalnız bu dosyadan (sql/753 burs_* işlevleri).
//  Tablolara doğrudan erişim yoktur; yetki, kurum ayrımı ve alan denetimi veritabanı işlevlerindedir.
//  Öğrenci verisi hiçbir dış hizmete gönderilmez.
// ============================================================================
import { supabase } from '../lib/supabase';
import type { BursAday, BursDurum, BursIokbsSatiri, BursKayitOgrenci, BursKayitSatiri, BursKurumOgrencisi, BursRapor, BursSalon, BursSinav, BursSonucSatiri, IokbsAdim, KayitDurum } from '../lib/bursluluk/tipler';

const KURULU_DEGIL = "Bursluluk için veritabanı kurulu değil. Supabase SQL Editor'de sql/753_bursluluk_temel.sql (ve sonraki bursluluk SQL'lerini) çalıştırın.";
type PgHata = { code?: string; message?: string } | null;
export const kuruluDegil = (e: PgHata) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || e.code === '42P01' || e.code === 'PGRST205' || (/burs_/.test(e.message || '') && /does not exist|could not find/i.test(e.message || '')));
function hata(e: PgHata, yedek: string): Error {
  if (kuruluDegil(e)) return new Error(KURULU_DEGIL);
  if (e?.code === '42501') return new Error('Bursluluk bölümünü kullanma yetkiniz yok.');
  return new Error(e?.message || yedek);
}
async function cagir<T>(ad: string, args: Record<string, unknown> | undefined, yedek: string): Promise<T> {
  const { data, error } = await supabase.rpc(ad, args);
  if (error) throw hata(error, yedek);
  return data as T;
}

// --- Sınavlar
export const bursSinavlar = async () => ((await cagir<BursSinav[] | null>('burs_sinavlar', undefined, 'Sınavlar okunamadı.')) || []);
export type SinavGiris = Partial<Omit<BursSinav, 'sayi' | 'created_at' | 'updated_at'>>;
export const bursSinavKaydet = (p: SinavGiris) => cagir<string>('burs_sinav_kaydet', { p }, 'Sınav kaydedilemedi.');
export const bursSinavDurum = (id: string, durum: BursDurum) => cagir<void>('burs_sinav_durum', { p_id: id, p_durum: durum }, 'Durum değiştirilemedi.');
export const bursSinavSil = (id: string) => cagir<void>('burs_sinav_sil', { p_id: id }, 'Sınav silinemedi.');

// --- Adaylar
export const bursAdaylar = async (sinav: string) => ((await cagir<BursAday[] | null>('burs_adaylar', { p_sinav: sinav }, 'Adaylar okunamadı.')) || []);
export const bursKurumOgrencileri = async (sinav: string) =>
  (await cagir<BursKurumOgrencisi[] | null>('burs_kurum_ogrencileri', { p_sinav: sinav }, 'Öğrenciler okunamadı.')) || [];
export const bursOgrenciEkle = (sinav: string, ids: string[]) => cagir<number>('burs_ogrenci_ekle', { p_sinav: sinav, p_ids: ids }, 'Öğrenciler eklenemedi.');
export interface AdayGiris {
  id?: string;
  sinav_id: string;
  ad_soyad: string;
  okul: string;
  duzey: number;
  veli_ad: string;
  veli_tel: string;
  veli_eposta: string;
  kvkk: boolean;
  kvkk_surum?: string;
}
export const bursAdayKaydet = (p: AdayGiris) => cagir<{ id: string; aday_no: string }>('burs_aday_kaydet', { p }, 'Aday kaydedilemedi.');
export interface TopluSonuc {
  eklenen: number;
  hatalar: Array<{ satir: number; hata: string }>;
}
export const bursAdayToplu = (sinav: string, satirlar: Array<Omit<AdayGiris, 'sinav_id' | 'kvkk'> & { satir: number }>, kvkk: boolean) =>
  cagir<TopluSonuc>('burs_aday_toplu', { p_sinav: sinav, p_satirlar: satirlar, p_kvkk: kvkk }, 'Adaylar yüklenemedi.');
export const bursAdaySil = (ids: string[]) => cagir<number>('burs_aday_sil', { p_ids: ids }, 'Aday silinemedi.');

// --- Salonlar
export const bursSalonlar = async (sinav: string) => ((await cagir<BursSalon[] | null>('burs_salonlar', { p_sinav: sinav }, 'Salonlar okunamadı.')) || []);
export interface SalonGiris {
  id?: string;
  sinav_id: string;
  ad: string;
  kapasite: number;
  duzey: number | null;
  gozetmen: string;
}
export const bursSalonKaydet = (p: SalonGiris) => cagir<string>('burs_salon_kaydet', { p }, 'Salon kaydedilemedi.');
export const bursSalonSil = (id: string) => cagir<void>('burs_salon_sil', { p_id: id }, 'Salon silinemedi.');
export const bursYerlestir = (sinav: string, karisik: boolean) =>
  cagir<{ yerlesen: number; yer_yok: number }>('burs_yerlestir', { p_sinav: sinav, p_karisik: karisik }, 'Yerleşim yapılamadı.');

// --- Aşama 754: sınav günü yoklaması
export const bursYoklama = (ids: string[], geldi: boolean) => cagir<number>('burs_yoklama', { p_ids: ids, p_geldi: geldi }, 'Yoklama kaydedilemedi.');
export interface YoklamaSonucu {
  id: string;
  aday_no: string;
  ad_soyad: string;
  duzey: number;
  salon: string | null;
  sira: number | null;
  zaten: boolean;
}
export const bursYoklamaNo = (sinav: string, metin: string) => cagir<YoklamaSonucu>('burs_yoklama_no', { p_sinav: sinav, p_metin: metin }, 'Yoklama kaydedilemedi.');

// --- Aşama 758: puan, sıralama, karar, sonuç
export interface PuanKayitSonucu {
  kaydedilen: number;
  hatalar: Array<{ satir: number; aday_no: string; hata: string }>;
}
export const bursPuanKaydet = (sinav: string, satirlar: Array<{ aday_no: string; d: number | null; y: number; b: number; acik: number | null }>) =>
  cagir<PuanKayitSonucu>('burs_puan_kaydet', { p_sinav: sinav, p_satirlar: satirlar }, 'Puanlar kaydedilemedi.');
export const bursSirala = (sinav: string) => cagir<{ siralanan: number; esit: number }>('burs_sirala', { p_sinav: sinav }, 'Sıralama yapılamadı.');
export const bursSonuclar = async (sinav: string) => ((await cagir<BursSonucSatiri[] | null>('burs_sonuclar', { p_sinav: sinav }, 'Sonuçlar okunamadı.')) || []);
export const bursKarar = (ids: string[], oran: number | null, oneriden = false) =>
  cagir<{ degisen: number; atlanan: number }>('burs_karar', { p_ids: ids, p_oran: oran, p_oneriden: oneriden }, 'Karar kaydedilemedi.');
export const bursSonucGeriCek = (ids: string[]) => cagir<number>('burs_sonuc_geri_cek', { p_ids: ids }, 'Sonuç geri çekilemedi.');

// --- Aşama 759: İOKBS takibi ve rapor
export const bursIokbsListe = async (sinav: string) => ((await cagir<BursIokbsSatiri[] | null>('burs_iokbs_liste', { p_sinav: sinav }, 'İOKBS listesi okunamadı.')) || []);
export const bursIokbsAdaylari = async (sinav: string) =>
  (await cagir<BursKurumOgrencisi[] | null>('burs_iokbs_adaylari', { p_sinav: sinav }, 'Öğrenciler okunamadı.')) || [];
export const bursIokbsEkle = (sinav: string, ids: string[]) => cagir<number>('burs_iokbs_ekle', { p_sinav: sinav, p_ids: ids }, 'Öğrenciler eklenemedi.');
export const bursIokbsKaydet = (p: { id: string; adim: IokbsAdim; puan: number | null; burs: boolean | null; notu: string }) =>
  cagir<void>('burs_iokbs_kaydet', { p }, 'Kaydedilemedi.');
export const bursIokbsSil = (ids: string[]) => cagir<number>('burs_iokbs_sil', { p_ids: ids }, 'Silinemedi.');
export const bursRapor = (sinav: string) => cagir<BursRapor | null>('burs_rapor', { p_sinav: sinav }, 'Rapor okunamadı.');

// --- Aşama 761: kayda dönüşüm takibi (sınav kapandıktan sonra da yazılır)
export const bursKayitListe = async (sinav: string) => ((await cagir<BursKayitSatiri[] | null>('burs_kayit_liste', { p_sinav: sinav }, 'Kayıt takibi okunamadı.')) || []);
export const bursKayitKaydet = (ids: string[], durum: KayitDurum | null, not: string | null = null) =>
  cagir<number>('burs_kayit_kaydet', { p_ids: ids, p_durum: durum || '', p_not: not }, 'Kayıt durumu kaydedilemedi.');
export const bursKayitOgrenciAra = async (aday: string, q: string) =>
  ((await cagir<BursKayitOgrenci[] | null>('burs_kayit_ogrenci_ara', { p_id: aday, p_q: q }, 'Öğrenciler aranamadı.')) || []);
export const bursKayitEslestir = (aday: string, ogrenci: string | null) => cagir<void>('burs_kayit_eslestir', { p_id: aday, p_student: ogrenci || '' }, 'Eşleştirilemedi.');
