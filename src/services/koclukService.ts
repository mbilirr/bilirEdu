// ============================================================================
// Aşama 490: Koçluk grupları — okuma ve yazma yalnız bu dosyadan (sql/490).
//  • Kim hangi grubu görür veritabanında hesaplanır (koç kendi grubunu; müdür/kurum yön./rehberlik hepsini); ekran ayrıca süzmez.
//  • Tablolara doğrudan yazma izni yoktur; işlevler yetkiyi, bölüm açıklığını ve sınırları kendisi denetler.
//  • Öğrenci iletişim bilgisi (e-posta, telefon, veli) bu hizmetten hiç gelmez.
// ============================================================================
import { supabase } from '../lib/supabase';
import { notifyPush } from '../lib/push';
import type { StudentQuestionLog } from '../types';
import { questionLogFromRow } from './satirDonusumleri';
import type {
  KoclukAday, KoclukAyrinti, KoclukDosya, KoclukGorusAdayi, KoclukGorusIstegi, KoclukGorusYaniti, KoclukGorusmeGirdisi, KoclukGrup, KoclukGrupEki, KoclukHaftalikOzet, KoclukOgrenciEki, KoclukOzdegDurum, KoclukOzet, KoclukUye,
} from '../lib/kocluk';

const KURULU_DEGIL = "Koçluk grupları için veritabanı kurulu değil. Supabase SQL Editor'de sql/490_kocluk_gruplari.sql dosyasını çalıştırın.";
const kuruluDegil = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || e.code === '42P01' || e.code === 'PGRST205' || /kocluk_/.test(e.message || '') && /does not exist|schema cache/.test(e.message || ''));
function hata(e: { code?: string; message?: string } | null, yedek: string): Error {
  if (kuruluDegil(e)) return new Error(KURULU_DEGIL);
  return new Error(e?.message || yedek);
}

/** Görebildiğim bütün gruplar (açık ve arşiv); ayırma ekranda */
export async function koclukGruplari(arsiv: boolean | null = null): Promise<KoclukGrup[]> {
  // Aşama 492: ana sayfa yalnız açık grupları ister (arsiv = false); sayfa hepsini (null)
  const { data, error } = await supabase.rpc('kocluk_grup_listesi', { p_arsiv: arsiv });
  if (error) throw hata(error, 'Koçluk grupları okunamadı.');
  return (data || []) as KoclukGrup[];
}

export interface KoclukGrupGiris {
  id?: string;
  ad: string;
  /** yalnız hepsini okuyan kişi başka koç adına kurabilir; boş = kendisi */
  koc_id?: string | null;
  arsiv?: boolean;
  /** Aşama 515: kapak deseni 0–5; null = otomatik; anahtar yoksa mevcut kapak korunur */
  kapak?: number | null;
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

// ---------------------------------------------------------------------------- Aşama 491 (sql/491)
const KURULU_DEGIL_491 = "Koçluk grubu sayfası için veritabanı güncel değil. Supabase SQL Editor'de sql/491_kocluk_grup_sayfasi.sql dosyasını çalıştırın.";
function hata491(e: { code?: string; message?: string } | null, yedek: string): Error {
  if (e && (e.code === 'PGRST202' || e.code === '42883')) return new Error(KURULU_DEGIL_491);
  return hata(e, yedek);
}

/** Grup sayfasının tek okuması: düzey bazında deneme ortalamaları, öğrenci satırları, uyarılar, zayıf kazanımlar */
export async function koclukGrupOzeti(grup: string): Promise<KoclukOzet> {
  const { data, error } = await supabase.rpc('kocluk_grup_ozet', { p_grup: grup });
  if (error) throw hata491(error, 'Grup özeti okunamadı.');
  const d = (data || {}) as Partial<KoclukOzet>;
  return { deneme_acik: d.deneme_acik !== false, soru_acik: d.soru_acik === true, duzeyler: d.duzeyler || [], ogrenciler: d.ogrenciler || [], zayif: d.zayif || [] };
}

/** Bir üyenin son denemeleri, hedef puanı, soru çözümü ve uyarıları (satıra tıklayınca) */
export async function koclukOgrenciAyrinti(grup: string, ogrenci: string): Promise<KoclukAyrinti> {
  const { data, error } = await supabase.rpc('kocluk_ogrenci_ayrinti', { p_grup: grup, p_ogrenci: ogrenci });
  if (error) throw hata491(error, 'Öğrenci bilgisi okunamadı.');
  return data as KoclukAyrinti;
}

/** Grup üyesinin hedef puanı (boş = hedefi sil); öğrenci başka sınıfta olsa da koç yazabilir */
export async function koclukHedefKaydet(grup: string, ogrenci: string, puan: number | null): Promise<number | null> {
  const { data, error } = await supabase.rpc('kocluk_hedef_kaydet', { p_grup: grup, p_ogrenci: ogrenci, p_puan: puan });
  if (error) throw hata491(error, 'Hedef kaydedilemedi.');
  const h = (data as { hedef?: number | string | null } | null)?.hedef;
  return h == null ? null : Number(h);
}

// ---------------------------------------------------------------------------- Aşama 499 (sql/499)
const KURULU_DEGIL_499 = "Koçluk soru hedefi için veritabanı güncel değil. Supabase SQL Editor'de sql/499_kocluk_hedef_plan.sql dosyasını çalıştırın.";

/** Grup üyesinin tarih aralığındaki soru kayıtları (yalnız sayılar ve dersler); hedef ilerlemesi öğrencinin ekranındaki hesapla aynı */
export async function koclukSoruKayitlari(grup: string, ogrenci: string, bas: string, bit: string): Promise<StudentQuestionLog[]> {
  const { data, error } = await supabase.rpc('kocluk_soru_kayitlari', { p_grup: grup, p_ogrenci: ogrenci, p_bas: bas, p_bit: bit });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new Error(KURULU_DEGIL_499);
    throw hata(error, 'Soru kayıtları okunamadı.');
  }
  return ((data || []) as unknown[]).map(questionLogFromRow);
}

// ---------------------------------------------------------------------------- Aşama 504 (sql/504)
// Öğretmenden görüş, haftalık öz değerlendirme, plan uyumu. Tablolara doğrudan erişim yok; yetki işlevlerde.
const KURULU_DEGIL_504 = "Koçluk görüş ve öz değerlendirme için veritabanı güncel değil. Supabase SQL Editor'de sql/504_kocluk_gorus_ozdeg_plan.sql dosyasını çalıştırın.";
function hata504(e: { code?: string; message?: string } | null, yedek: string): Error {
  if (e && (e.code === 'PGRST202' || e.code === '42883')) return new Error(KURULU_DEGIL_504);
  return hata(e, yedek);
}
const kurulu504Degil = (e: { code?: string } | null) => !!e && (e.code === 'PGRST202' || e.code === '42883');

/** Grup sayfası eki: öğrenci başına plan uyumu, öz değerlendirme, bekleyen görüş. 504 kurulu değilse null (sayfa eskisi gibi). */
export async function koclukGrupEki(grup: string): Promise<KoclukGrupEki | null> {
  const { data, error } = await supabase.rpc('kocluk_grup_ek', { p_grup: grup });
  if (error) {
    if (kurulu504Degil(error)) return null;
    throw hata504(error, 'Haftalık bilgiler okunamadı.');
  }
  const d = (data || {}) as Partial<KoclukGrupEki>;
  return { plan_acik: d.plan_acik === true, hafta: String(d.hafta || ''), ogrenciler: d.ogrenciler || [] };
}

/** Öğrenci penceresi eki: son 6 haftanın öz değerlendirmesi ve öğretmen görüşleri. 504 kurulu değilse null. */
export async function koclukOgrenciEki(grup: string, ogrenci: string): Promise<KoclukOgrenciEki | null> {
  const { data, error } = await supabase.rpc('kocluk_ogrenci_ek', { p_grup: grup, p_ogrenci: ogrenci });
  if (error) {
    if (kurulu504Degil(error)) return null;
    throw hata504(error, 'Öz değerlendirme ve görüşler okunamadı.');
  }
  const d = (data || {}) as Partial<KoclukOgrenciEki>;
  return {
    gorus_isteyebilir: d.gorus_isteyebilir === true,
    ozdeg: d.ozdeg || [],
    gorusler: d.gorusler || [],
    // Aşama 505: alanlar yoksa (sql/505 kurulu değil) görüşme bölümü çizilmez
    ek505: Array.isArray(d.gorusmeler),
    gorusme_yazabilir: d.gorusme_yazabilir === true,
    kapatabilir: d.kapatabilir === true,
    gorusmeler: d.gorusmeler || [],
    kapanislar: d.kapanislar || [],
    // Aşama 506
    not_yazabilir: d.not_yazabilir === true,
    notlar: d.notlar || [],
    ogrenci_mesajlari: d.ogrenci_mesajlari || [], // Aşama 509
  };
}

/** Görüş istenebilecek öğretmenler (sınıfın ders öğretmenleri; ders yazılmamışsa sınıfı görenler; koç hariç) */
export async function koclukGorusAdaylari(grup: string, ogrenci: string): Promise<KoclukGorusAdayi[]> {
  const { data, error } = await supabase.rpc('kocluk_gorus_adaylari', { p_grup: grup, p_ogrenci: ogrenci });
  if (error) throw hata504(error, 'Öğretmenler okunamadı.');
  return ((data || []) as Array<Record<string, unknown>>).map((r) => ({
    ogretmen_id: String(r.ogretmen_id || ''),
    ad: String(r.ad || ''),
    ders: String(r.ders || ''),
    son_istek: (r.son_istek as string | null) || null,
  }));
}

/** Seçilen öğretmenlerden görüş ister (7 gün içinde sorulmuş olana yeniden sorulmaz) */
export async function koclukGorusIste(grup: string, ogrenci: string, ogretmenler: string[]): Promise<{ gonderilen: number; atlanan: number }> {
  const { data, error } = await supabase.rpc('kocluk_gorus_iste', { p_grup: grup, p_ogrenci: ogrenci, p_ogretmenler: ogretmenler });
  if (error) throw hata504(error, 'Görüş isteği gönderilemedi.');
  const d = (data || {}) as { gonderilen?: number; atlanan?: number };
  return { gonderilen: Number(d.gonderilen) || 0, atlanan: Number(d.atlanan) || 0 };
}

/** Öğretmen: bana gelen, bekleyen görüş istekleri (son 21 gün). 504 kurulu değilse boş. */
export async function koclukGorusBekleyen(): Promise<KoclukGorusIstegi[]> {
  const { data, error } = await supabase.rpc('kocluk_gorus_bekleyen');
  if (error) {
    if (kurulu504Degil(error)) return [];
    throw hata504(error, 'Görüş istekleri okunamadı.');
  }
  return (data || []) as KoclukGorusIstegi[];
}

export async function koclukGorusYanitla(id: string, yanit: KoclukGorusYaniti, not: string): Promise<void> {
  const { error } = await supabase.rpc('kocluk_gorus_yanitla', { p_id: id, p_yanit: yanit, p_not: not.trim() || null });
  if (error) throw hata504(error, 'Yanıt kaydedilemedi.');
}

/** Öğrenci: bu haftanın öz değerlendirme durumu (grupta değilse acik:false). 504 kurulu değilse null. */
export async function koclukOzdegDurum(): Promise<KoclukOzdegDurum | null> {
  const { data, error } = await supabase.rpc('kocluk_ozdeg_durum');
  if (error) {
    if (kurulu504Degil(error)) return null;
    throw hata504(error, 'Öz değerlendirme okunamadı.');
  }
  const d = (data || {}) as Partial<KoclukOzdegDurum>;
  return { acik: d.acik === true, hafta: String(d.hafta || ''), koclar: d.koclar || [], kayit: d.kayit || null, dersler: d.dersler || [], gorusme: d.gorusme || null, yazabilir: d.yazabilir === true, yazdiklarim: d.yazdiklarim || [] };
}

export async function koclukOzdegKaydet(puan: number, ders: string, not: string): Promise<void> {
  const { error } = await supabase.rpc('kocluk_ozdeg_kaydet', { p_puan: puan, p_ders: ders.trim() || null, p_not: not.trim() || null });
  if (error) throw hata504(error, 'Öz değerlendirme kaydedilemedi.');
}

// ============================================================================
// Aşama 505: görüşme kayıtları ve uyarıyı kapatma (sql/505)
// ============================================================================
const KURULU_DEGIL_505 = "Görüşme kayıtları için veritabanı güncel değil. Supabase SQL Editor'de sql/505_kocluk_gorusme_uyari_kapat.sql dosyasını çalıştırın.";
function hata505(e: { code?: string; message?: string } | null, yedek: string): Error {
  if (e && (e.code === 'PGRST202' || e.code === '42883')) return new Error(KURULU_DEGIL_505);
  return hata(e, yedek);
}
/** Görüşme yazar ya da düzeltir (yalnız grubun koçu; açık grupta) */
export async function koclukGorusmeKaydet(grup: string, ogrenci: string, g: KoclukGorusmeGirdisi): Promise<string> {
  const p = { id: g.id || null, tarih: g.tarih, tur: g.tur, not: g.not.trim() || null, karar: g.karar.trim() || null, sonraki: g.sonraki || null };
  const { data, error } = await supabase.rpc('kocluk_gorusme_kaydet', { p_grup: grup, p_ogrenci: ogrenci, p });
  if (error) throw hata505(error, 'Görüşme kaydedilemedi.');
  return String((data as { id?: string } | null)?.id || '');
}
/** Görüşmeyi siler (yalnız yazan koç) */
export async function koclukGorusmeSil(id: string): Promise<void> {
  const { error } = await supabase.rpc('kocluk_gorusme_sil', { p_id: id });
  if (error) throw hata505(error, 'Görüşme silinemedi.');
}
/** Uyarıya "İlgilendim": kısa sonuç notuyla kapatır (durum değişince uyarı yeniden açılır) */
export async function koclukUyariKapat(grup: string, ogrenci: string, kod: string, imza: string, sonuc: string): Promise<void> {
  const { error } = await supabase.rpc('kocluk_uyari_kapat', { p_grup: grup, p_ogrenci: ogrenci, p_kod: kod, p_imza: imza, p_sonuc: sonuc.trim() });
  if (error) throw hata505(error, 'Uyarı kapatılamadı.');
}
/** Kapatmayı geri alır (yalnız kapatan) */
export async function koclukUyariGeriAl(id: string): Promise<void> {
  const { error } = await supabase.rpc('kocluk_uyari_geri_al', { p_id: id });
  if (error) throw hata505(error, 'Geri alınamadı.');
}

// ============================================================================
// Aşama 506: koçtan öğrenciye not / toplu çağrı (sql/506). Öğrenci Duyurular'da görür, telefona bildirim gider.
// ============================================================================
const KURULU_DEGIL_506 = "Koç notu için veritabanı güncel değil. Supabase SQL Editor'de sql/506_kocluk_kocum_mesaj.sql dosyasını çalıştırın.";
/** Seçilen grup üyelerine not gönderir (yalnız grubun koçu; açık grupta, aktif üyelere) */
export async function koclukNotGonder(grup: string, ogrenciler: string[], baslik: string, metin: string): Promise<number> {
  const { data, error } = await supabase.rpc('kocluk_not_gonder', { p_grup: grup, p_ogrenciler: ogrenciler, p_baslik: baslik.trim(), p_metin: metin.trim() });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new Error(KURULU_DEGIL_506);
    throw hata(error, 'Not gönderilemedi.');
  }
  const d = (data || {}) as { group_id?: string; gonderilen?: number };
  if (d.group_id) notifyPush('announcement', { groupId: d.group_id });
  return Number(d.gonderilen) || 0;
}

// ============================================================================
// Aşama 509: öğrenci koçuna yazar (sql/509). Koç öğrenci penceresinde okur; telefonuna bildirim gider.
// ============================================================================
const KURULU_DEGIL_509 = "Koça mesaj için veritabanı güncel değil. Supabase SQL Editor'de sql/509_kocluk_koca_yaz_onceki.sql dosyasını çalıştırın.";
export async function koclukKocaYaz(metin: string): Promise<number> {
  const { data, error } = await supabase.rpc('kocluk_koca_yaz', { p_metin: metin.trim() });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new Error(KURULU_DEGIL_509);
    throw hata(error, 'Mesaj gönderilemedi.');
  }
  const d = (data || {}) as { paket?: string; gonderilen?: number };
  if (d.paket) notifyPush('kocluk-yanit', { paket: d.paket });
  return Number(d.gonderilen) || 0;
}
/** Koç öğrencinin mesajlarını okudu (penceresi açılınca). sql/509 yoksa sessizce 0. */
export async function koclukOgrenciMesajOkundu(grup: string, ogrenci: string): Promise<number> {
  const { data, error } = await supabase.rpc('kocluk_ogrenci_mesaj_okundu', { p_grup: grup, p_ogrenci: ogrenci });
  if (error) return 0;
  return Number(data) || 0;
}

// ============================================================================
// Aşama 512: koçun haftalık özeti (öğretmen ana sayfası). sql/512 yoksa ya da yetki yoksa sessizce null.
// ============================================================================
export async function koclukHaftalikOzet(): Promise<KoclukHaftalikOzet | null> {
  const { data, error } = await supabase.rpc('kocluk_haftalik_ozet');
  if (error || !data) return null;
  return data as KoclukHaftalikOzet;
}

/**
 * Aşama 522: grubun "plan ve hedefi yalnız koç verir" ayarı. acik verilmezse yalnız okunur.
 * SQL 522 kurulu değilse null döner (ayar gösterilmez).
 */
export async function koclukPlanKurali(grup: string, acik?: boolean): Promise<boolean | null> {
  const { data, error } = await supabase.rpc('kocluk_grup_plan_kurali', { p_grup: grup, p_acik: acik ?? null });
  if (error) {
    if (acik === undefined) return null;
    throw new Error(error.message || 'Ayar kaydedilemedi.');
  }
  return !!data;
}

// ---------------------------------------------------------------------------- Aşama 526 (sql/526)
const KURULU_DEGIL_526 = "Öğrenci dosyası için veritabanı güncel değil. Supabase SQL Editor'de sql/526_kocluk_ogrenci_dosyasi.sql dosyasını çalıştırın.";
/** Öğrencinin bütün dosyası (plan haftası `bas`tan 7 gün; verilmezse bugünü kapsayan plan). Yalnız grubun açık üyesi. */
export async function koclukOgrenciDosya(grup: string, ogrenci: string, bas: string | null = null): Promise<KoclukDosya> {
  const { data, error } = await supabase.rpc('kocluk_ogrenci_dosya', { p_grup: grup, p_ogrenci: ogrenci, p_bas: bas });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new Error(KURULU_DEGIL_526);
    throw hata(error, 'Öğrenci dosyası okunamadı.');
  }
  const d = (data || {}) as KoclukDosya;
  return {
    ...d,
    plan: d.plan || [], hedefler: d.hedefler || [], denemeler: d.denemeler || [], odevler: d.odevler || [], etutler: d.etutler || [],
    soru: d.soru ? { gunler: d.soru.gunler || [], dersler: d.soru.dersler || [] } : null,
  };
}

// ---------------------------------------------------------------------------- Aşama 535 (sql/535)
const KURULU_DEGIL_535 = "Kazanımlar için veritabanı güncel değil. Supabase SQL Editor'de sql/535_kocluk_ogrenci_kazanimlari.sql dosyasını çalıştırın.";
/** Öğrencinin son denemeleri (sorular, anahtar, kazanım) ve YALNIZ kendi cevapları; ham satırlar (denemeService dönüştürür). */
export async function koclukOgrenciKazanim(grup: string, ogrenci: string, son = 6): Promise<{ acik: boolean; sinavlar: any[]; sonuclar: any[] }> {
  const { data, error } = await supabase.rpc('kocluk_ogrenci_kazanim', { p_grup: grup, p_ogrenci: ogrenci, p_son: son });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new Error(KURULU_DEGIL_535);
    throw hata(error, 'Kazanımlar okunamadı.');
  }
  const d = (data || {}) as { acik?: boolean; sinavlar?: any[]; sonuclar?: any[] };
  return { acik: d.acik !== false, sinavlar: Array.isArray(d.sinavlar) ? d.sinavlar : [], sonuclar: Array.isArray(d.sonuclar) ? d.sonuclar : [] };
}

// ---------------------------------------------------------------------------- Aşama 541 (sql/541)
/** Arşivdeki grubu kalıcı siler (koç ya da bütün grupları okuyan). Öğrencinin deneme, plan ve soru kayıtlarına dokunmaz. */
export async function koclukGrupSil(grup: string): Promise<number> {
  const { data, error } = await supabase.rpc('kocluk_grup_sil', { p_grup: grup });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new Error("Silme için veritabanı güncel değil. Supabase SQL Editor'de sql/541_kocluk_grup_sil.sql dosyasını çalıştırın.");
    throw hata(error, 'Grup silinemedi.');
  }
  return Number((data as any)?.uye) || 0;
}
