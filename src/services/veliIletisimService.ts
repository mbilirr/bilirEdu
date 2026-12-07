// ============================================================================
// Aşama 408: Veli iletişimi — aylık veli araması (sql/408). Okuma ve yazma yalnız bu dosyadan.
//  • Kim neyi görür veritabanında hesaplanır (yazan öğretmen / idare / yönlendirilmiş rehberlik); ekran ayrıca süzmez.
//  • Tabloya doğrudan yazma izni yoktur; kaydetme işlevi yetkiyi, 24 saat kuralını ve alanları kendisi denetler.
// ============================================================================
import { supabase } from '../lib/supabase';
import { callMail, callMailOnce, type MailResult } from '../lib/mailApi';
import type { GonderimOgrenci, Masa, RandevuTablosu, Toplanti, ToplantiDurum } from '../lib/veliRandevu';
import { notifyPush } from '../lib/push';
import type { RaporNot, RaporOzet } from '../lib/veliRapor';
import type { AramaKaydi, AramaListesi, AramaSonucu, OkulSinifi, SinifKaydiOgrenci, VeliOzet, Yonlendirilen, YonlendirmeHedefi } from '../lib/veliArama';

const KURULU_DEGIL = "Veli iletişimi için veritabanı kurulu değil. Supabase SQL Editor'de sql/408_veli_iletisim_aylik_arama.sql dosyasını çalıştırın.";
const kuruluDegil = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || e.code === '42P01' || e.code === 'PGRST205' || /veli_arama_|veli_gorusme|veli_ozet|veli_okul|veli_sinif_kay|veli_yonlendir|veli_toplanti|veli_randevu|veli_davet|veli_ogrenci_gor|veli_masa/.test(e.message || ''));
function hata(e: { code?: string; message?: string } | null, yedek: string): Error {
  if (kuruluDegil(e) && !/^[A-ZÇĞİÖŞÜ]/.test(e?.message || '')) return new Error(KURULU_DEGIL);
  return new Error(e?.message || yedek);
}

/** Aşama 621: ay verilirse o ayın listesi (geçmiş ay, okunur) */
export async function veliAramaListesi(ay?: string): Promise<AramaListesi> {
  const { data, error } = await supabase.rpc('veli_arama_listesi', ay ? { p_ay: ay } : {});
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
  /** Aşama 475 */
  konular?: string[];
  takip_tarihi?: string | null;
  numara_hatali?: boolean;
}

/** Tarih ve saat sunucudan yazılır; dönen satır ekranda doğrudan kullanılır */
export async function veliGorusmeKaydet(g: AramaKaydiGiris): Promise<AramaKaydi> {
  const { data, error } = await supabase.rpc('veli_gorusme_kaydet', { p: g });
  if (error) throw hata(error, 'Kayıt yapılamadı.');
  return data as AramaKaydi;
}

// ---------------------------------------------------------------------------- Aşama 409 (sql/409)
/** Ana sayfa ve sayfa başlığı özeti; bölüm kapalıysa null. 409 SQL kurulu değilse null (408 ekranı aynen çalışır). */
export async function veliOzet(): Promise<VeliOzet | null> {
  const { data, error } = await supabase.rpc('veli_ozet');
  if (error) {
    if (kuruluDegil(error)) return null;
    throw hata(error, 'Veli özeti okunamadı.');
  }
  return (data as VeliOzet) || null;
}

/** ay: 'YYYY-MM-01' (boşsa bu ay) */
export async function veliOkulTablosu(ay?: string): Promise<{ ay: string; bugun: string; siniflar: OkulSinifi[] }> {
  const { data, error } = await supabase.rpc('veli_okul_tablosu', ay ? { p_ay: ay } : {});
  if (error) throw hata(error, 'Okul geneli okunamadı.');
  return data as { ay: string; bugun: string; siniflar: OkulSinifi[] };
}

/** Aşama 414: ay ('YYYY-MM-01'; boşsa bu ay) */
export async function veliSinifKayitlari(classId: string, ay?: string): Promise<SinifKaydiOgrenci[]> {
  const { data, error } = await supabase.rpc('veli_sinif_kayitlari', ay ? { p_class: classId, p_ay: ay } : { p_class: classId });
  if (error) throw hata(error, 'Sınıf kayıtları okunamadı.');
  return (data || []) as SinifKaydiOgrenci[];
}

export async function veliYonlendirilenler(): Promise<Yonlendirilen[]> {
  const { data, error } = await supabase.rpc('veli_yonlendirilenler');
  if (error) throw hata(error, 'Yönlendirilen notlar okunamadı.');
  return (data || []) as Yonlendirilen[];
}

/** Dönüş: işaretlenen sayı (yalnız kişinin kendi hedefindeki, henüz görülmemiş notlar) */
export async function veliYonlendirmeGoruldu(ids: string[]): Promise<number> {
  const { data, error } = await supabase.rpc('veli_yonlendirme_goruldu', { p_ids: ids });
  if (error) throw hata(error, 'İşaretlenemedi.');
  return Number(data) || 0;
}

// ---------------------------------------------------------------------------- Aşama 410 (sql/410)
/** Kişinin görebildiği sınıfları olan toplantılar (idare hepsi); 410 SQL yoksa boş */
export async function veliToplantilar(): Promise<Toplanti[]> {
  const { data, error } = await supabase.rpc('veli_toplantilar');
  if (error) {
    if (kuruluDegil(error)) return [];
    throw hata(error, 'Toplantılar okunamadı.');
  }
  return (data || []) as Toplanti[];
}
export async function veliToplantiAc(g: { ad: string; tarih: string; siniflar: string[] }): Promise<string> {
  const { data, error } = await supabase.rpc('veli_toplanti_ac', { p: g });
  if (error) throw hata(error, 'Toplantı açılamadı.');
  return String(data);
}
export async function veliToplantiIptal(id: string): Promise<void> {
  const { error } = await supabase.rpc('veli_toplanti_iptal', { p_id: id });
  if (error) throw hata(error, 'Toplantı iptal edilemedi.');
}
export async function veliRandevuTablosu(toplantiId: string, classId: string): Promise<RandevuTablosu> {
  const { data, error } = await supabase.rpc('veli_randevu_tablosu', { p_toplanti: toplantiId, p_class: classId });
  if (error) throw hata(error, 'Randevular okunamadı.');
  return data as RandevuTablosu;
}
/** Seçilen öğrencilerin randevu bağlantıları (sunucu imzalar; yetkiyi veritabanı denetler) */
export async function veliRandevuLinkleri(toplantiId: string, ogrenciler: string[]): Promise<Array<{ student_id: string; davet_id: string; url: string }>> {
  const r = (await callMailOnce('veli-randevu-linkler', { toplanti: toplantiId, ogrenciler })) as { ok: boolean; error?: string; linkler?: Array<{ student_id: string; davet_id: string; url: string }> };
  if (!r.ok) throw new Error(r.error || 'Bağlantı hazırlanamadı.');
  return r.linkler || [];
}

// ---------------------------------------------------------------------------- Aşama 411 (sql/411)
/** Gönderebilen için: öğrenciler, veliler (telefon; e-posta yalnız var/yok), davet, saat, son gönderimler */
export async function veliGonderimListesi(toplantiId: string, classId: string): Promise<GonderimOgrenci[]> {
  const { data, error } = await supabase.rpc('veli_gonderim_listesi', { p_toplanti: toplantiId, p_class: classId });
  if (error) throw hata(error, 'Veli listesi okunamadı.');
  return (data || []) as GonderimOgrenci[];
}
/** Seçilen velilere e-posta ve / veya SMS ile davet / hatırlatma (sunucu; aynı sendId ile kalanlar tekrar gönderilmez) */
export interface RandevuGonderSonuc extends MailResult {
  epostasiz?: number;
  sms?: { live: boolean; alici: number; sent: number; dry: number; failed: number; skipped: number; limited: number; errors: string[]; telsiz: number } | null;
}
export async function veliRandevuGonder(g: {
  toplanti: string;
  tur: 'davet' | 'hatirlatma';
  sendId: string;
  kanallar: { eposta: boolean; sms: boolean };
  secim: Array<{ student_id: string; veliler: number[] }>;
}): Promise<RandevuGonderSonuc> {
  const r = await callMail('veli-randevu-gonder', g);
  if (!r.ok) throw new Error(r.error || 'Gönderilemedi.');
  return r as RandevuGonderSonuc;
}
/** WhatsApp'ta açılan mesajın kaydı; false: bu veliye bugün WhatsApp hatırlatması zaten gitmiş */
export async function veliWhatsappKaydet(davetId: string, veliSira: number, tur: 'davet' | 'hatirlatma'): Promise<boolean> {
  const { data, error } = await supabase.rpc('veli_whatsapp_kaydet', { p_davet: davetId, p_veli_sira: veliSira, p_tur: tur });
  if (error) throw hata(error, 'Kaydedilemedi.');
  return data === true;
}

// ---------------------------------------------------------------------------- Aşama 412 (sql/412)
export async function veliMasa(toplantiId: string): Promise<Masa> {
  const { data, error } = await supabase.rpc('veli_masa', { p_toplanti: toplantiId });
  if (error) throw hata(error, 'Masa okunamadı.');
  return data as Masa;
}
/** Dönüş: kaydın yeni hâli; geldi kaldırılıp not boşsa null (kayıt silindi) */
export async function veliMasaKaydet(g: {
  toplanti_id: string;
  student_id: string;
  geldi: boolean;
  gorusulen: string;
  notu: string;
  yonlendir: YonlendirmeHedefi[];
  /** Aşama 414: isteğe bağlı konular */
  memnun?: string[];
  sikayet?: string[];
}): Promise<AramaKaydi | null> {
  const { data, error } = await supabase.rpc('veli_masa_kaydet', { p: g });
  if (error) throw hata(error, 'Kaydedilemedi.');
  return (data as AramaKaydi) || null;
}
/** Masayı kapat: kayıt + idareye telefon bildirimi ve e-posta (sunucu; bir kez) */
export async function veliToplantiBitir(toplantiId: string): Promise<{ id: string; gelen: number; not_sayisi: number; aktarilan: number; created_at: string }> {
  const { data, error } = await supabase.rpc('veli_toplanti_bitir', { p_toplanti: toplantiId });
  if (error) throw hata(error, 'Kapatılamadı.');
  const b = data as { id: string; gelen: number; not_sayisi: number; aktarilan: number; created_at: string };
  notifyPush('veli-toplanti-bitti', { bittiId: b.id });
  void callMailOnce('veli-toplanti-bitti', { bittiId: b.id }).catch(() => undefined);
  return b;
}
export async function veliToplantiDurum(toplantiId: string): Promise<ToplantiDurum> {
  const { data, error } = await supabase.rpc('veli_toplanti_durum', { p_toplanti: toplantiId });
  if (error) throw hata(error, 'Toplantı durumu okunamadı.');
  return data as ToplantiDurum;
}

// ---------------------------------------------------------------------------- Aşama 413 (sql/413)
export async function veliToplantiRapor(toplantiId: string): Promise<{ ozet: RaporOzet; notlar: RaporNot[] }> {
  const [o, n] = await Promise.all([
    supabase.rpc('veli_toplanti_rapor_ozet', { p_toplanti: toplantiId }),
    supabase.rpc('veli_toplanti_rapor_notlar', { p_toplanti: toplantiId }),
  ]);
  if (o.error) throw hata(o.error, 'Rapor hazırlanamadı.');
  if (n.error) throw hata(n.error, 'Rapor notları okunamadı.');
  return { ozet: o.data as RaporOzet, notlar: (n.data || []) as RaporNot[] };
}
// ---------------------------------------------------------------------------- Aşama 621 (sql/621)
export interface DonemToplantisi {
  id: string;
  ad: string;
  tarih: string;
  durum: string;
  siniflar: Array<{ id: string; ad: string }> | null;
}
/** Dönem içindeki toplantılar (yeniden eskiye; iptal yok; kişinin görebildiği sınıflarıyla). 621 SQL yoksa boş. */
export async function veliToplantiDonem(bas: string, bit: string): Promise<DonemToplantisi[]> {
  const { data, error } = await supabase.rpc('veli_toplanti_donem', { p_bas: bas, p_bit: bit });
  if (error) throw hata(error, 'Toplantılar okunamadı.');
  return (data || []) as DonemToplantisi[];
}
export interface VeliGorusmesi {
  kaynak: 'arama' | 'toplanti';
  durum: 'gorusuldu' | 'gorusulemedi' | 'geldi';
  gorusulen: string;
  notu: string;
  ogretmen: string;
  zaman: string;
  tekrar_tarihi: string | null;
  aktarilan: Array<'idare' | 'rehberlik'>;
}
/** 360° karne: öğrencinin veli görüşmeleri (kişinin görebildikleri); 413 SQL yoksa boş */
export async function veliOgrenciGorusmeleri(studentId: string, bas: string, bit: string): Promise<VeliGorusmesi[]> {
  const { data, error } = await supabase.rpc('veli_ogrenci_gorusmeleri', { p_student: studentId, p_bas: bas, p_bit: bit });
  if (error) {
    if (kuruluDegil(error)) return [];
    throw hata(error, 'Veli görüşmeleri okunamadı.');
  }
  return (data || []) as VeliGorusmesi[];
}

// ---------------------------------------------------------------------------- Aşama 452: paylaşılan sınıflar
/** Kurum: kendisine açılmış (paylaşılan) sınıflardan veli iletişimi İZNİ OLMAYANLAR. 452 SQL'i yoksa hepsi izinsiz. */
export async function veliIzinsizPaylasilanSiniflar(): Promise<Set<string>> {
  const r = await supabase.from('kurum_class_grants').select('class_id,veli_iletisim');
  if (r.error) {
    const d = await supabase.from('kurum_class_grants').select('class_id');
    return new Set((d.data || []).map((x: { class_id: string }) => String(x.class_id)));
  }
  return new Set((r.data || []).filter((x: { veli_iletisim: boolean }) => !x.veli_iletisim).map((x: { class_id: string }) => String(x.class_id)));
}

/** Sistem sahibi: kurum → veli iletişimi izinli sınıflar. null: 452 SQL'i yok. */
export async function veliPaylasimIzinleri(): Promise<Record<string, string[]> | null> {
  const { data, error } = await supabase.from('kurum_class_grants').select('kurum_id,class_id').eq('veli_iletisim', true);
  if (error) return error.code === '42703' ? null : {};
  const m: Record<string, string[]> = {};
  for (const r of (data || []) as Array<{ kurum_id: string; class_id: string }>) (m[r.kurum_id] ||= []).push(String(r.class_id));
  return m;
}

export async function veliPaylasimIzinKaydet(kurumId: string, siniflar: string[]): Promise<number> {
  const { data, error } = await supabase.rpc('veli_paylasim_izin_kaydet', { p_kurum: kurumId, p_siniflar: siniflar });
  if (error) throw hata(error, 'Veli iletişimi izni kaydedilemedi.');
  return Number(data) || 0;
}

export interface VeliPaylasimSatiri {
  kurum_id: string;
  class_id: string;
  izin: boolean;
  ogrenci: number;
  gorusulen: number;
  toplanti: { tarih: string; randevu: number; gelen: number } | null;
}
/** Sistem sahibi: paylaşılan sınıflarda yalnız sayılar (not, ad, telefon yok) */
export async function veliPaylasimOzet(): Promise<VeliPaylasimSatiri[]> {
  const { data, error } = await supabase.rpc('veli_paylasim_ozet');
  if (error) return [];
  return (data || []) as VeliPaylasimSatiri[];
}

/** Aşama 474: toplantıdan bir gün önce velilere otomatik hatırlatma seçimi (yalnız idare) */
export async function veliToplantiHatirlatmaAyar(id: string, tur: import('../lib/veliRandevu').OtoHatirlatma): Promise<void> {
  const { error } = await supabase.rpc('veli_toplanti_hatirlatma_ayar', { p_id: id, p_tur: tur });
  if (error) throw hata(error, 'Hatırlatma ayarı kaydedilemedi.');
}

// ---------------------------------------------------------------------------- Aşama 475
export async function veliOgrenciKisa(studentId: string): Promise<import('../lib/veliArama').OgrenciKisa | null> {
  const { data, error } = await supabase.rpc('veli_ogrenci_kisa', { p_student: studentId });
  if (error) return null; // 475 yoksa ya da yetki yoksa satır çizilmez
  return (data || {}) as import('../lib/veliArama').OgrenciKisa;
}
export async function veliKonuOzet(ay?: string): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('veli_konu_ozet', ay ? { p_ay: ay } : {});
  if (error) return {};
  return (data || {}) as Record<string, number>;
}
export interface NumaraHatali {
  student_id: string;
  ogrenci: string;
  sinif: string;
  no: string;
  yakinlik: string;
  ogretmen: string;
  at: string;
}
export async function veliNumaraListesi(): Promise<NumaraHatali[]> {
  const { data, error } = await supabase.rpc('veli_numara_listesi');
  if (error) return [];
  return (data || []) as NumaraHatali[];
}
export async function veliYonlendirmeYanitla(id: string, yanit: string): Promise<{ yanit: string; yanit_at: string; yanitlayan: string }> {
  const { data, error } = await supabase.rpc('veli_yonlendirme_yanitla', { p_id: id, p_yanit: yanit });
  if (error) throw hata(error, 'Yanıt kaydedilemedi.');
  return data as { yanit: string; yanit_at: string; yanitlayan: string };
}

/** Aşama 477: toplantının öğle arası (saat; null = yok). O saatte randevu varsa sunucu reddeder. */
export async function veliToplantiMolaAyar(id: string, mola: number | null): Promise<void> {
  const { error } = await supabase.rpc('veli_toplanti_mola_ayar', { p_id: id, p_mola: mola });
  if (error) throw hata(error, 'Öğle arası kaydedilemedi.');
}


// ---------------------------------------------------------------------------- Aşama 621b (sql/621b)
export type VeliEpostaTuru = 'tekrar' | 'ay_sonu' | 'toplanti_hatirlat' | 'masa_bitti';
export type VeliEpostaAyar = Record<VeliEpostaTuru, boolean>;
/** Okulun veli iletişimi e-postaları (idare). 621b SQL yoksa null (kart çizilmez). */
export async function veliEpostaAyar(): Promise<VeliEpostaAyar | null> {
  const { data, error } = await supabase.rpc('veli_eposta_ayar');
  if (error) return null;
  return data as VeliEpostaAyar;
}
export async function veliEpostaAyarKaydet(tur: VeliEpostaTuru, acik: boolean): Promise<VeliEpostaAyar> {
  const { data, error } = await supabase.rpc('veli_eposta_ayar_kaydet', { p_tur: tur, p_acik: acik });
  if (error) throw hata(error, 'Ayar kaydedilemedi.');
  return data as VeliEpostaAyar;
}
