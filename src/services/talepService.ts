// ============================================================================
// Aşama 456: Talepler — okuma ve yazma yalnız bu dosyadan (sql/456).
//  • Kim neyi görür veritabanında hesaplanır (yazan, seçilen alıcı, müdür, kurum yöneticisi); ekran ayrıca süzmez.
//  • Tabloya doğrudan yazma yoktur; işlevler yetkiyi ve alanları kendisi denetler.
//  • Bildirim (e-posta / SMS) sunucudan gider (api/mail.js, action "talep"); kayıt başarılıysa bildirim hatası talebi bozmaz.
// ============================================================================
import { supabase } from '../lib/supabase';
import { callMailOnce, type MailResult } from '../lib/mailApi';
import type { TalepRapor } from '../lib/talepRapor';
import type { Talep, TalepAlici, TalepAyar, TalepEk, TalepOncelik, TalepOzet, TalepTur } from '../lib/talep';
import { ekDepoAdi, ekHazirla } from '../lib/talepEk';
import { dataService } from './dataService';

const KURULU_DEGIL = "Talepler için veritabanı kurulu değil. Supabase SQL Editor'de sql/456_talepler.sql dosyasını çalıştırın.";
const kuruluDegil = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || e.code === '42P01' || e.code === 'PGRST205' || /talep_/.test(e.message || '') && /does not exist|could not find/i.test(e.message || ''));
function hata(e: { code?: string; message?: string } | null, yedek: string): Error {
  if (kuruluDegil(e) && !/^[A-ZÇĞİÖŞÜ]/.test(e?.message || '')) return new Error(KURULU_DEGIL);
  return new Error(e?.message || yedek);
}

/** Ana sayfa kartı ve menü özeti; bölüm kapalıysa ya da SQL kurulu değilse null */
export async function talepOzet(): Promise<TalepOzet | null> {
  const { data, error } = await supabase.rpc('talep_ozet');
  if (error) {
    if (kuruluDegil(error)) return null;
    throw hata(error, 'Talep özeti okunamadı.');
  }
  return (data as TalepOzet) || null;
}

export async function talepAlicilari(): Promise<TalepAlici[]> {
  const { data, error } = await supabase.rpc('talep_alicilari');
  if (error) throw hata(error, 'Yöneticiler okunamadı.');
  return (data || []) as TalepAlici[];
}

export async function taleplerim(): Promise<Talep[]> {
  const { data, error } = await supabase.rpc('talep_listem');
  if (error) throw hata(error, 'Talepleriniz okunamadı.');
  return (data || []) as Talep[];
}

export async function gelenTalepler(): Promise<Talep[]> {
  const { data, error } = await supabase.rpc('talep_gelen');
  if (error) throw hata(error, 'Gelen talepler okunamadı.');
  return (data || []) as Talep[];
}

/** Aşama 749: verilen talepten daha eski 300 sonuçlanan talep (Gelen talepler › Sonuçlanan / Tümü) */
export async function gelenTaleplerEski(son: Pick<Talep, 'id' | 'created_at'>): Promise<Talep[]> {
  const { data, error } = await supabase.rpc('talep_gelen_eski', { p_tarih: son.created_at, p_id: son.id });
  if (error) throw hata(error, 'Daha eski talepler okunamadı.');
  return (data || []) as Talep[];
}

export interface TalepGiris {
  tur: TalepTur;
  baslik: string;
  aciklama: string;
  yer: string;
  tarih: string;
  urunler: Array<{ ad: string; adet: number; not: string }>;
  alici: string;
  oncelik: TalepOncelik; // Aşama 487
}

export interface BildirimSonucu {
  /** gönderim çağrısı hata verdiyse metin (kayıt yine de yapılmıştır) */
  uyari: string | null;
  /** satın alma birimi durumu: gitti | hata | elle | ayar_yok | yok */
  birim?: string;
}

/** Sunucuya "ne oldu" bildirilir; alıcıları ve metni sunucu veritabanından bulur */
async function bildir(op: 'yeni' | 'karar' | 'tamamla' | 'birim' | 'not', id: string): Promise<BildirimSonucu> {
  let r: MailResult;
  try {
    r = await callMailOnce('talep', { op, id });
  } catch {
    return { uyari: 'Bildirim gönderilemedi (bağlantı).' };
  }
  if (!r.ok) return { uyari: r.error || 'Bildirim gönderilemedi.' };
  return { uyari: null, birim: typeof r.birim === 'string' ? r.birim : undefined };
}

const EK_DEPO = 'talep-ekleri';

/** Aşama 487: talep kaydedilir → dosyalar küçültülüp yüklenir → talebe bağlanır → bildirim gider. Yükleme hatasında talep yine kayıtlıdır. */
export async function talepOlustur(g: TalepGiris, dosyalar: File[] = []): Promise<{ talep: Talep; bildirim: BildirimSonucu; ekUyari: string | null }> {
  const { data, error } = await supabase.rpc('talep_olustur', { p: g });
  if (error) throw hata(error, 'Talep gönderilemedi.');
  let talep = data as Talep;
  let ekUyari: string | null = null;
  if (dosyalar.length) {
    try {
      const kurum = dataService.getMyKurumId();
      if (!kurum) throw new Error('Kurum bulunamadı.');
      const ekler: TalepEk[] = [];
      for (const d of dosyalar.slice(0, 3)) {
        const h = await ekHazirla(d);
        const yol = `${kurum}/${talep.id}/${Math.random().toString(36).slice(2, 8)}-${ekDepoAdi(h.ad, h.tip)}`;
        const { error: yerr } = await supabase.storage.from(EK_DEPO).upload(yol, h.blob, { contentType: h.tip, upsert: false });
        if (yerr) throw new Error(yerr.message || 'Dosya yüklenemedi.');
        ekler.push({ yol, ad: h.ad.slice(0, 120), tip: h.tip, boyut: h.blob.size });
      }
      const { data: ekli, error: eerr } = await supabase.rpc('talep_ek_yaz', { p_id: talep.id, p_ekler: ekler });
      if (eerr) throw hata(eerr, 'Dosyalar talebe bağlanamadı.');
      talep = ekli as Talep;
    } catch (e) {
      ekUyari = e instanceof Error ? e.message : 'Dosyalar yüklenemedi.';
    }
  }
  return { talep, bildirim: await bildir('yeni', talep.id), ekUyari };
}

/** Aşama 487: ek dosyayı kısa süreli imzalı bağlantıyla yeni sekmede açar */
export async function talepEkAc(yol: string): Promise<void> {
  const sekme = window.open('about:blank', '_blank'); // tıklama anında açılır (açılır pencere engelleyiciye takılmasın)
  const { data, error } = await supabase.storage.from(EK_DEPO).createSignedUrl(yol, 120);
  if (error || !data?.signedUrl) {
    sekme?.close();
    throw new Error('Dosya açılamadı.');
  }
  if (sekme) {
    sekme.opener = null;
    sekme.location.href = data.signedUrl;
  }
}

/** Aşama 487: aynı yer için açık arıza sayısı (başlık ve yazan gösterilmez) */
export async function talepBenzerSay(tur: TalepTur, yer: string): Promise<{ sayi: number; gun: number }> {
  const { data, error } = await supabase.rpc('talep_benzer_say', { p_tur: tur, p_yer: yer });
  if (error) return { sayi: 0, gun: 0 }; // uyarı yardımcıdır; hata formu engellemez
  const d = data as { sayi?: number; gun?: number } | null;
  return { sayi: Number(d?.sayi) || 0, gun: Number(d?.gun) || 0 };
}

export async function talepKarar(id: string, karar: 'onay' | 'red', not: string): Promise<{ talep: Talep; bildirim: BildirimSonucu }> {
  const { data, error } = await supabase.rpc('talep_karar', { p_id: id, p_karar: karar, p_not: not });
  if (error) throw hata(error, 'Karar kaydedilemedi.');
  return { talep: data as Talep, bildirim: await bildir('karar', id) };
}

export async function talepTamamla(id: string): Promise<{ talep: Talep; bildirim: BildirimSonucu }> {
  const { data, error } = await supabase.rpc('talep_tamamla', { p_id: id });
  if (error) throw hata(error, 'Talep tamamlanamadı.');
  return { talep: data as Talep, bildirim: await bildir('tamamla', id) };
}

/** Aşama 486: karar bekleyen talebi başka müdür yardımcısı / müdüre devreder (yeni alıcıya bildirim sunucu taramasıyla gider) */
export async function talepDevret(id: string, alici: string): Promise<Talep> {
  const { data, error } = await supabase.rpc('talep_devret', { p_id: id, p_alici: alici });
  if (error) throw hata(error, 'Talep devredilemedi.');
  return data as Talep;
}

/** Aşama 485: yazan, karar verilmemiş talebini geri çeker (durum 'iptal'; bildirim gitmez) */
export async function talepGeriCek(id: string): Promise<Talep> {
  const { data, error } = await supabase.rpc('talep_geri_cek', { p_id: id });
  if (error) throw hata(error, 'Talep geri çekilemedi.');
  return data as Talep;
}

/** Aşama 488: idare bilgi sorar / yazan yanıtlar (karar bekleyen talepte); karşı tarafa bildirim gider */
export async function talepNotEkle(id: string, metin: string): Promise<{ talep: Talep; bildirim: BildirimSonucu }> {
  const { data, error } = await supabase.rpc('talep_not_ekle', { p_id: id, p_metin: metin });
  if (error) throw hata(error, 'Not kaydedilemedi.');
  return { talep: data as Talep, bildirim: await bildir('not', id) };
}

/** Aşama 488: tamamlanan satın alma / arızayı yazan teslim aldığını bildirir */
export async function talepTeslimAl(id: string): Promise<Talep> {
  const { data, error } = await supabase.rpc('talep_teslim_al', { p_id: id });
  if (error) throw hata(error, 'Teslim kaydedilemedi.');
  return data as Talep;
}

/** Aşama 488: giderildi denen arıza sürüyorsa yazan gerekçesiyle yeniden açar; alıcıya bildirim gider */
export async function talepYenidenAc(id: string, metin: string): Promise<{ talep: Talep; bildirim: BildirimSonucu }> {
  const { data, error } = await supabase.rpc('talep_yeniden_ac', { p_id: id, p_metin: metin });
  if (error) throw hata(error, 'Arıza yeniden açılamadı.');
  return { talep: data as Talep, bildirim: await bildir('not', id) };
}

/** Aşama 489: tarih aralığı raporu (yönetici kurumun hepsini, müdür yardımcısı kendisine gelenleri görür) */
export async function talepRaporu(bas: string, son: string): Promise<TalepRapor> {
  const { data, error } = await supabase.rpc('talep_rapor', { p_bas: bas, p_son: son });
  if (error) throw hata(error, 'Rapor hazırlanamadı.');
  return data as TalepRapor;
}

/** Aşama 489: tür → varsayılan alıcı (yeni talep formunda önceden seçilir); hata formu engellemez */
export async function talepVarsayilanOku(): Promise<Partial<Record<TalepTur, string>>> {
  const { data, error } = await supabase.rpc('talep_varsayilan_oku');
  if (error) return {};
  return (data || {}) as Partial<Record<TalepTur, string>>;
}

/** Aşama 747: Ayarlar penceresi için (kişinin kendisi elenmez; okunamazsa hata verir, kayıt varsayılanları silmesin) */
export async function talepVarsayilanAyarOku(): Promise<Partial<Record<TalepTur, string>>> {
  const { data, error } = await supabase.rpc('talep_varsayilan_ayar_oku');
  if (error) throw hata(error, 'Varsayılan alıcılar okunamadı.');
  return (data || {}) as Partial<Record<TalepTur, string>>;
}

export async function talepVarsayilanYaz(m: Partial<Record<TalepTur, string>>): Promise<Partial<Record<TalepTur, string>>> {
  const { data, error } = await supabase.rpc('talep_varsayilan_yaz', { p: m });
  if (error) throw hata(error, 'Varsayılan alıcılar kaydedilemedi.');
  return (data || {}) as Partial<Record<TalepTur, string>>;
}

/** Aşama 489: ayar penceresi için aday listesi (kişinin kendisi de dahil) */
export async function talepAliciAdaylari(): Promise<TalepAlici[]> {
  const { data, error } = await supabase.rpc('talep_alici_adaylari');
  if (error) throw hata(error, 'Yöneticiler okunamadı.');
  return (data || []) as TalepAlici[];
}

/** Aşama 498: kurumun yer / derslik listesi (boşsa arıza formunda serbest yazı kalır); hata formu engellemez */
export async function talepYerler(): Promise<string[]> {
  const { data, error } = await supabase.rpc('talep_yerler');
  if (error) return [];
  return Array.isArray(data) ? (data as string[]) : [];
}

/** Aşama 498: listeyi bütünüyle değiştirir (idare) */
export async function talepYerYaz(adlar: string[]): Promise<string[]> {
  const { data, error } = await supabase.rpc('talep_yer_yaz', { p_adlar: adlar });
  if (error) throw hata(error, 'Yer listesi kaydedilemedi.');
  return Array.isArray(data) ? (data as string[]) : [];
}

/** WhatsApp ile gönderildi işareti (tek tık WhatsApp açıldıktan sonra) */
export async function talepBirimIsaretle(id: string, kanal: 'whatsapp' | 'eposta'): Promise<Talep> {
  const { data, error } = await supabase.rpc('talep_birim_isaretle', { p_id: id, p_kanal: kanal });
  if (error) throw hata(error, 'İşaretlenemedi.');
  return data as Talep;
}

export async function talepAyarOku(): Promise<TalepAyar> {
  const { data, error } = await supabase.rpc('talep_ayar_oku');
  if (error) throw hata(error, 'Satın alma birimi okunamadı.');
  return data as TalepAyar;
}

export async function talepAyarYaz(a: TalepAyar): Promise<TalepAyar> {
  const { data, error } = await supabase.rpc('talep_ayar_yaz', { p: a });
  if (error) throw hata(error, 'Satın alma birimi kaydedilemedi.');
  return data as TalepAyar;
}

/** Onaylı satın alma / arıza talebini satın alma birimine e-postayla gönderir (ayar sonradan girildiyse ya da otomatik kapalıysa) */
export async function talepBirimeGonder(id: string): Promise<BildirimSonucu> {
  return bildir('birim', id);
}
