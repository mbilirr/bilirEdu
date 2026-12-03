// ============================================================================
// Aşama 456: Talepler — okuma ve yazma yalnız bu dosyadan (sql/456).
//  • Kim neyi görür veritabanında hesaplanır (yazan, seçilen alıcı, müdür, kurum yöneticisi); ekran ayrıca süzmez.
//  • Tabloya doğrudan yazma yoktur; işlevler yetkiyi ve alanları kendisi denetler.
//  • Bildirim (e-posta / SMS) sunucudan gider (api/mail.js, action "talep"); kayıt başarılıysa bildirim hatası talebi bozmaz.
// ============================================================================
import { supabase } from '../lib/supabase';
import { callMailOnce, type MailResult } from '../lib/mailApi';
import type { Talep, TalepAlici, TalepAyar, TalepOzet, TalepTur } from '../lib/talep';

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

export interface TalepGiris {
  tur: TalepTur;
  baslik: string;
  aciklama: string;
  yer: string;
  tarih: string;
  urunler: Array<{ ad: string; adet: number; not: string }>;
  alici: string;
}

export interface BildirimSonucu {
  /** gönderim çağrısı hata verdiyse metin (kayıt yine de yapılmıştır) */
  uyari: string | null;
  /** satın alma birimi durumu: gitti | hata | elle | ayar_yok | yok */
  birim?: string;
}

/** Sunucuya "ne oldu" bildirilir; alıcıları ve metni sunucu veritabanından bulur */
async function bildir(op: 'yeni' | 'karar' | 'tamamla' | 'birim', id: string): Promise<BildirimSonucu> {
  let r: MailResult;
  try {
    r = await callMailOnce('talep', { op, id });
  } catch {
    return { uyari: 'Bildirim gönderilemedi (bağlantı).' };
  }
  if (!r.ok) return { uyari: r.error || 'Bildirim gönderilemedi.' };
  return { uyari: null, birim: typeof r.birim === 'string' ? r.birim : undefined };
}

export async function talepOlustur(g: TalepGiris): Promise<{ talep: Talep; bildirim: BildirimSonucu }> {
  const { data, error } = await supabase.rpc('talep_olustur', { p: g });
  if (error) throw hata(error, 'Talep gönderilemedi.');
  const talep = data as Talep;
  return { talep, bildirim: await bildir('yeni', talep.id) };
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
