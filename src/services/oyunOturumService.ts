// ============================================================================
// Aşama 381: OYUN OTURUMLARI — öğretmenin hazırladığı oyunlar, bağlantılar ve sonuçlar
// Oyun oluşturma / bağlantı üretme / kapatma sunucuda (api/mail.js action 'oyun') yapılır: bağlantı imzası ve
// oyunun soru kopyası orada kurulur. Liste ve sonuçlar RLS ile okunur: kendi oyunun; kurum yöneticisi / Müdür /
// Müdür Yrd. hepsini görür. Öğrenci bu tabloları okuyamaz.
// ============================================================================
import { supabase } from '../lib/supabase';
import { callMailOnce } from '../lib/mailApi';
import { notifyPush } from '../lib/push'; // Aşama 385
import { cevapOzeti, type CevapOzeti, type CevapSatiri, type KatilimSatiri, type SoruMetni } from '../lib/oyunOzet'; // Aşama 642
export type { CevapOzeti, KatilimSatiri, SoruMetni } from '../lib/oyunOzet';

// Aşama 740 (B2-01): tür adları tek yerden (lib/oyunTurleri); bu servisten içe aktaranlar değişmeden çalışır
import { MOD_AD, type OyunMod } from '../lib/oyunTurleri';
export { MOD_AD, PEKISTIRME_MODLARI, PEKISTIRME_NOTU, pekistirmeMi, type OyunMod } from '../lib/oyunTurleri';
export type OyunKapsam = 'sinif' | 'kisisel';
export type OyunDurum = 'acik' | 'kapali' | 'doldu';

/** Aşama 398: türün soru tipi (tek yerden) */
export const MOD_TUR: Record<OyunMod, 'coktan' | 'kelime'> = { quiz: 'coktan', cark: 'kelime', bulmaca: 'kelime', hafiza: 'kelime', savunma: 'coktan' };
/** Aşama 386: canlı sinyal tabloları (sql/386; useTabloSurumu ile dinlenir).
 *  Aşama 387 (HIZ): liste yalnız oyun değişimini, ayrıntı yalnız sonuç değişimini dinler (sınıf oynarken liste boşuna okunmaz). */
export const OYUN_LISTE_TABLOSU = ['oyun_oyunlari'] as const;
export const OYUN_SONUC_TABLOSU = ['oyun_denemeleri'] as const;
/** soru yarışında "soru", kelime oyunlarında "kelime" */
export const birimAd = (mod: OyunMod) => (MOD_TUR[mod] === 'kelime' ? 'kelime' : 'soru');
/** "10 sorudan" / "6 kelimeden" */
export const birimDan = (mod: OyunMod) => (MOD_TUR[mod] === 'kelime' ? 'kelimeden' : 'sorudan');
export const KAPSAM_AD: Record<OyunKapsam, string> = { sinif: 'Sınıf bağlantısı (QR)', kisisel: 'Kişisel bağlantılar' };
export const DURUM_AD: Record<OyunDurum, string> = { acik: 'Açık', kapali: 'Kapalı', doldu: 'Süresi doldu' };
export const GUN_SECENEKLERI = [
  { value: 1, label: '1 gün' },
  { value: 3, label: '3 gün' },
  { value: 7, label: '1 hafta' },
  { value: 14, label: '2 hafta' },
  { value: 30, label: '1 ay' },
];
/** Sunucudaki sınırlarla aynı (api/_oyun.js) */
export const QUIZ_SORU = { en_az: 3, en_cok: 30 };
export const CARK_KELIME = { en_az: 1, en_cok: 10 };
export const BULMACA_KELIME = { en_az: 2, en_cok: 12 };
export const HAFIZA_CIFT = { en_az: 3, en_cok: 8 }; // Aşama 398 (sunucuyla aynı)
/** türün seçilebilir soru sayısı */
export const MOD_LIM: Record<OyunMod, { en_az: number; en_cok: number }> = { quiz: QUIZ_SORU, cark: CARK_KELIME, bulmaca: BULMACA_KELIME, hafiza: HAFIZA_CIFT, savunma: QUIZ_SORU };
export const SORU_SN = { en_az: 5, en_cok: 120, varsayilan: 20 };

export interface OyunKaydi {
  id: string;
  ad: string;
  mod: OyunMod;
  kapsam: OyunKapsam;
  classId: string;
  classAd: string;
  olusturan: string;
  olusturanAd: string;
  soruSn: number;
  soruSayisi: number;
  bitis: string;
  kapaliAt: string | null;
  createdAt: string;
  durum: OyunDurum;
}
export interface DenemeKaydi {
  studentId: string;
  ad: string;
  durum: 'suruyor' | 'bitti';
  puan: number;
  dogru: number;
  toplam: number;
  /** Aşama 735: sorulan soru (735 SQL'i yoksa null) */
  sorulan: number | null;
  baslangic: string;
  bitisAt: string | null;
}
export interface KazanimSonucu {
  kod: string;
  dogru: number;
  toplam: number;
}
export interface OyunBaglantilari {
  sinif?: string;
  kisisel?: Array<{ id: string; ad: string; url: string }>;
}
export interface OyunGirdi {
  mod: OyunMod;
  kapsam: OyunKapsam;
  ad: string;
  classId: string;
  soruIds: string[];
  sureSn: number;
  gun: number;
  /** Aşama 385: öğrencilere "Yeni oyun" bildirimi (uygulama içi + telefon) */
  bildir: boolean;
  /** Aşama 739: süreli oyunda öğrenciye özel ek süre { öğrenciId: 1.5 | 2 } */
  ekSure?: EkSureListesi;
}

// Aşama 739 (B18-02): öğrenciye özel ek süre (Soru yarışı, Savunma). Oyunun ayar.ekSure alanında tutulur; süre
// sunucuda o öğrencinin süresiyle hesaplanır. Yeni oyun, sınıfın son süreli oyunundaki işaretleri devralır.
export type EkSureCarpani = 1.5 | 2;
export type EkSureListesi = Record<string, EkSureCarpani>;
export const EK_SURE_SECENEKLERI: Array<{ value: '1' | '1.5' | '2'; label: string }> = [
  { value: '1', label: 'Yok' },
  { value: '1.5', label: '×1,5' },
  { value: '2', label: '×2' },
];
export const SURELI_MOD = (m: OyunMod) => m === 'quiz' || m === 'savunma';
export function ekSureOku(v: unknown): EkSureListesi {
  const out: EkSureListesi = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    const c = Number(x);
    if (c === 1.5 || c === 2) out[k] = c;
  }
  return out;
}

const SQL_EKSIK = "Oyun oturumları veritabanında henüz kurulu değil. Supabase SQL Editor'de 381 numaralı SQL dosyasını çalıştırın.";
function hata(e: { message?: string; code?: string } | null | undefined): Error {
  const m = e?.message || 'İşlem yapılamadı.';
  if (/soru_sayisi/.test(m)) return new Error("Oyunlar güncellemesi veritabanında eksik. Supabase SQL Editor'de 385 numaralı SQL dosyasını çalıştırın."); // Aşama 386
  if (e?.code === 'PGRST202' || e?.code === '42883' || e?.code === '42P01' || e?.code === 'PGRST205' || /could not find|does not exist|schema cache/i.test(m)) return new Error(SQL_EKSIK);
  if (/Failed to fetch|NetworkError|network/i.test(m)) return new Error('Bağlantı yok. İnternetinizi kontrol edip tekrar deneyin.');
  return new Error(m);
}

export const oyunDurumu = (o: { kapaliAt: string | null; bitis: string }, simdi = Date.now()): OyunDurum => (o.kapaliAt ? 'kapali' : Date.parse(o.bitis) <= simdi ? 'doldu' : 'acik');

const oyunCevir = (r: any): OyunKaydi => {
  const o = {
    id: String(r.id),
    ad: String(r.ad || ''),
    mod: (r.mod in MOD_AD ? r.mod : 'quiz') as OyunMod,
    kapsam: (r.kapsam === 'kisisel' ? 'kisisel' : 'sinif') as OyunKapsam,
    classId: String(r.class_id || ''),
    classAd: String(r.class_ad || ''),
    olusturan: String(r.olusturan || ''),
    olusturanAd: String(r.olusturan_ad || ''),
    soruSn: Number(r.soru_sn) || SORU_SN.varsayilan,
    soruSayisi: Number(r.soru_sayisi) || 0,
    bitis: String(r.bitis || ''),
    kapaliAt: r.kapali_at ? String(r.kapali_at) : null,
    createdAt: String(r.created_at || ''),
  };
  return { ...o, durum: oyunDurumu(o) };
};

/** Aşama 740 (B6-01): oyun listesi eskiden en yeni 200 oyunla SESSİZCE kesiliyordu (idarenin okul görünümünde birkaç
 *  ayda aşılır; eski oyunlar Oyunlarım'da ve turnuva seçiminde görünmüyordu). Artık 1.000'lik sayfalarla okunur
 *  (sayfalar kaymasın diye created_at + id sırası); OYUN_LISTE_SINIR'a ulaşılırsa ekran uyarı gösterir. */
export const OYUN_LISTE_SINIR = 20000;
export const OYUN_LISTE_SINIR_YAZI = `Listede en yeni ${OYUN_LISTE_SINIR.toLocaleString('tr-TR')} oyun gösteriliyor; daha eskiler görünmez. Kullanılmayan eski oyunları silebilirsiniz.`;
/** Aşama 642: olusturan verilirse yalnız o kişinin oyunları (idarenin "Benim" görünümü; RLS idareye hepsini verir) */
export async function listOyunlar(olusturan?: string): Promise<OyunKaydi[]> {
  const out: OyunKaydi[] = [];
  for (let from = 0; from < OYUN_LISTE_SINIR; from += 1000) {
    let q = supabase
      .from('oyun_oyunlari')
      // Aşama 386: soruların kendisi (cevaplarıyla) listeye çekilmez; sayı veritabanında hesaplanır (sql/385)
      .select('id,ad,mod,kapsam,class_id,class_ad,olusturan,olusturan_ad,soru_sn,soru_sayisi,bitis,kapali_at,created_at');
    if (olusturan) q = q.eq('olusturan', olusturan);
    const { data, error } = await q
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, Math.min(from + 999, OYUN_LISTE_SINIR - 1));
    if (error) throw hata(error);
    out.push(...(data || []).map(oyunCevir));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// Aşama 735: deneme okumalarına 'sorulan' sütunu (sql/735) eklenir. Sütun yoksa (SQL kurulmadı) bir kez anlaşılır,
// eski sütunlarla okunur; ekran payda olarak toplamı kullanır (sorulanSayi).
let sorulanYok = false;
const sorulanHatasi = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42703' || /sorulan/.test(String(e.message || '')));
async function sorulanli<T>(oku: (ek: string) => PromiseLike<{ data: T | null; error: any }>): Promise<{ data: T | null; error: any }> {
  if (!sorulanYok) {
    const r = await oku(',sorulan');
    if (!sorulanHatasi(r.error)) return r;
    sorulanYok = true;
  }
  return oku('');
}
const sorulanOku = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v) || 0);

export async function listDenemeler(oyunId: string): Promise<DenemeKaydi[]> {
  const { data, error } = await sorulanli<any[]>((ek) =>
    supabase
      .from('oyun_denemeleri')
      .select(`student_id,ogrenci_ad,durum,puan,dogru,toplam,baslangic,bitis_at${ek}`)
      .eq('oyun_id', oyunId)
      .order('puan', { ascending: false })
      .limit(1000)
  );
  if (error) throw hata(error);
  return (data || []).map((r: any) => ({
    studentId: String(r.student_id),
    ad: String(r.ogrenci_ad || ''),
    durum: r.durum === 'bitti' ? 'bitti' : 'suruyor',
    puan: Number(r.puan) || 0,
    dogru: Number(r.dogru) || 0,
    toplam: Number(r.toplam) || 0,
    sorulan: sorulanOku(r.sorulan),
    baslangic: String(r.baslangic || ''),
    bitisAt: r.bitis_at ? String(r.bitis_at) : null,
  }));
}

/** Aşama 642: tek okumayla oyunun cevap özeti — kazanım başına ve soru başına doğru oranı, soru başı ortalama süre.
 *  (Eskiden yalnız kazanım okunuyordu; aynı tablo iki kez okunmasın diye birleşti.) RLS: oyunu görebilen okur. */
export async function listCevapOzeti(oyunId: string): Promise<CevapOzeti> {
  const satirlar: CevapSatiri[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await supabase.from('oyun_cevaplari').select('id,soru_id,kazanim_kodu,dogru,sure_ms').eq('oyun_id', oyunId).order('id').range(from, from + 999);
    if (error) throw hata(error);
    for (const r of (data || []) as any[]) satirlar.push({ soruId: r.soru_id ? String(r.soru_id) : null, kazanim: r.kazanim_kodu ? String(r.kazanim_kodu) : null, dogru: !!r.dogru, sureMs: Number(r.sure_ms) || 0 });
    if (!data || data.length < 1000) break;
  }
  return cevapOzeti(satirlar);
}

/** Aşama 642: oyunun soru kopyasından yalnız soru metni ve kazanımı (cevaplar ekrana çizilmez). Oyunu hazırlayan ve idare okur. */
export async function oyunSoruMetinleri(oyunId: string): Promise<SoruMetni[]> {
  const { data, error } = await supabase.from('oyun_oyunlari').select('sorular').eq('id', oyunId).maybeSingle();
  if (error) throw hata(error);
  const l = Array.isArray((data as any)?.sorular) ? ((data as any).sorular as any[]) : [];
  return l.map((x, i) => ({
    id: String(x?.id || ''),
    no: i + 1,
    metin: String(x?.metin || (x?.cevap ? `${String(x.cevap).length} harfli kelime` : '')),
    kazanim: x?.kazanim_kodu ? String(x.kazanim_kodu) : null,
    // Aşama 738: anahtar düzeltme penceresi (yalnız çoktan seçmeli)
    ...(Array.isArray(x?.siklar) && x.siklar.length === 4 ? { siklar: (x.siklar as unknown[]).map((y) => String(y ?? '')), dogru: Number.isInteger(x?.dogru) ? Number(x.dogru) : null, herkese: x?.herkese === true } : {}),
  }));
}

/** Aşama 642: verilen oyunların katılım satırları (öğrenci adı okunmaz; yalnız sayım için). 100'erli parçalarla, sayfalı. */
export async function listKatilimSatirlari(oyunIds: string[]): Promise<KatilimSatiri[]> {
  const out: KatilimSatiri[] = [];
  const ids = [...new Set(oyunIds)];
  for (let i = 0; i < ids.length; i += 100) {
    const parca = ids.slice(i, i + 100);
    for (let from = 0; from < 50000; from += 1000) {
      const { data, error } = await sorulanli<any[]>((ek) => supabase.from('oyun_denemeleri').select(`id,oyun_id,student_id,durum,dogru,toplam,baslangic${ek}`).in('oyun_id', parca).order('id').range(from, from + 999));
      if (error) throw hata(error);
      for (const r of (data || []) as any[]) out.push({ oyunId: String(r.oyun_id), studentId: String(r.student_id), bitti: r.durum === 'bitti', dogru: Number(r.dogru) || 0, toplam: Number(r.toplam) || 0, sorulan: sorulanOku(r.sorulan), baslangic: String(r.baslangic || '') });
      if (!data || data.length < 1000) break;
    }
  }
  return out;
}

/** Aşama 642: idarenin okul görünümü — tarihten bu yana hazırlanan bütün (serbest olmayan) oyunlar. RLS idareye hepsini verir. */
export async function listOkulOyunlari(basIso: string): Promise<OyunKaydi[]> {
  const out: OyunKaydi[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await supabase
      .from('oyun_oyunlari')
      .select('id,ad,mod,kapsam,class_id,class_ad,olusturan,olusturan_ad,soru_sn,soru_sayisi,bitis,kapali_at,created_at')
      .neq('kapsam', 'serbest')
      .gte('created_at', basIso)
      .order('created_at', { ascending: false })
      .range(from, from + 999);
    if (error) throw hata(error);
    out.push(...(data || []).map(oyunCevir));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function sunucu(op: string, ek: Record<string, unknown>): Promise<Record<string, any>> {
  const r = await callMailOnce('oyun', { op, ...ek });
  if (!r.ok) throw new Error(r.error || 'İşlem yapılamadı.');
  return r;
}

export async function olusturOyun(g: OyunGirdi): Promise<{ id: string; baglantilar: OyunBaglantilari; uyari?: string }> {
  const r = await sunucu('olustur', { ...g });
  const id = String(r.oyun.id);
  // Aşama 385: telefon bildirimi ayrı sunucuda (api/push.js); gitmese de oyun kurulmuştur
  if (g.bildir) notifyPush('oyun-yeni', { oyunId: id });
  // Aşama 740 (B5-04): sınıf öğrenci sınırı aşıldıysa sunucunun uyarısı
  return { id, baglantilar: { sinif: r.sinif, kisisel: r.kisisel }, ...(typeof r.uyari === 'string' && r.uyari ? { uyari: r.uyari } : {}) };
}
export async function oyunBaglantilari(oyunId: string): Promise<OyunBaglantilari> {
  const r = await sunucu('baglantilar', { oyunId });
  return { sinif: r.sinif, kisisel: r.kisisel };
}
export const kapatOyun = (oyunId: string) => sunucu('kapat', { oyunId }).then(() => undefined);
export const acOyun = (oyunId: string) => sunucu('ac', { oyunId }).then(() => undefined);
export const uzatOyun = (oyunId: string, gun: number) => sunucu('uzat', { oyunId, gun }).then((r) => String(r.bitis));
export const silOyun = (oyunId: string) => sunucu('sil', { oyunId }).then(() => undefined);
/** Aşama 740 (B5-01): silmeden önce ne gideceği — sonucu olan öğrenci, bitiren ve oyunu içeren (görülebilen) turnuva.
 *  Oyun silinince sonuçlar geri dönüşsüz silinir (cascade), turnuvadan sessizce düşer; onay penceresi bunu sayıyla söyler. */
import type { SilmeEtkisi } from '../lib/oyunSilme';
export type { SilmeEtkisi } from '../lib/oyunSilme';
export async function oyunSilmeEtkisi(oyunId: string): Promise<SilmeEtkisi> {
  const [hepsi, biten, turnuva] = await Promise.all([
    supabase.from('oyun_denemeleri').select('id', { count: 'exact', head: true }).eq('oyun_id', oyunId),
    supabase.from('oyun_denemeleri').select('id', { count: 'exact', head: true }).eq('oyun_id', oyunId).eq('durum', 'bitti'),
    supabase.from('oyun_turnuvalari').select('id', { count: 'exact', head: true }).contains('oyun_ids', [oyunId]),
  ]);
  if (hepsi.error) throw hata(hepsi.error);
  if (biten.error) throw hata(biten.error);
  // turnuva tablosu (sql/389) kurulu değilse oyun hiçbir turnuvada değildir
  return { ogrenci: hepsi.count || 0, bitiren: biten.count || 0, turnuva: turnuva.error ? 0 : turnuva.count || 0 };
}
export const sifirlaDeneme = (oyunId: string, studentId: string) => sunucu('sifirla', { oyunId, studentId }).then(() => undefined);
/** Aşama 739: yeni oyunda önerilen ek süreler (sınıfın son süreli oyunundan) */
export const sinifEkSuresi = (classId: string) => sunucu('ek-sure-oku', { classId }).then((r) => ekSureOku(r.ekSure));
/** Aşama 739: oyunun ek süre listesini değiştirir (oyun sürerken de; sonraki sorudan itibaren geçerli) */
export const ekSureKaydet = (oyunId: string, ekSure: EkSureListesi) => sunucu('ek-sure', { oyunId, ekSure }).then((r) => ekSureOku(r.ekSure));
/** Aşama 739: oyunun şimdiki ek süre listesi (oyunu hazırlayan ve idare okur) */
export async function oyunEkSuresi(oyunId: string): Promise<EkSureListesi> {
  const { data, error } = await supabase.from('oyun_oyunlari').select('ayar').eq('id', oyunId).maybeSingle();
  if (error) throw hata(error);
  return ekSureOku((data as any)?.ayar?.ekSure);
}

// Aşama 738 (B5-02): anahtarı düzelt ve yeniden puanla. uygula: false → yalnız önizleme (hiçbir şey yazılmaz).
export interface AnahtarIstek {
  oyunId: string;
  soruId: string;
  /** şu anki anahtar (0-3); bu arada değiştiyse sunucu reddeder */
  eski: number;
  yeni: number;
  herkese: boolean;
  uygula: boolean;
  /** soru bankasındaki aslını da düzelt */
  banka?: boolean;
}
export interface AnahtarSonucu {
  cevap: number;
  yanlistanDogruya: number;
  dogrudanYanlisa: number;
  /** 738 öncesi cevaplarda seçilen şık bilinmez; yanlış kalır */
  bilinmeyen: number;
  /** sonucu değişen öğrenci */
  ogrenci: number;
  dagilim: { A: number; B: number; C: number; D: number; bos: number; eski: number };
  uygulandi: boolean;
  /** banka: duzeltildi | farkli (bankadaki soru değişmiş) | yok | yetki (düzeltme yetkisi yok) */
  banka: 'duzeltildi' | 'farkli' | 'yok' | 'yetki' | null;
}
const sayi = (v: unknown) => Number(v) || 0;
export async function anahtarDuzelt(g: AnahtarIstek): Promise<AnahtarSonucu> {
  const r = await sunucu('anahtar', { ...g });
  const s = r.sonuc || {};
  const d = s.dagilim || {};
  return {
    cevap: sayi(s.cevap),
    yanlistanDogruya: sayi(s.yanlistanDogruya),
    dogrudanYanlisa: sayi(s.dogrudanYanlisa),
    bilinmeyen: sayi(s.bilinmeyen),
    ogrenci: sayi(s.ogrenci),
    dagilim: { A: sayi(d.A), B: sayi(d.B), C: sayi(d.C), D: sayi(d.D), bos: sayi(d.bos), eski: sayi(d.eski) },
    uygulandi: s.uygulandi === true,
    banka: r.banka === 'duzeltildi' || r.banka === 'farkli' || r.banka === 'yok' || r.banka === 'yetki' ? r.banka : null,
  };
}

// Aşama 397: öğretmenin sınıfı — son 7 günde kim ne kadar oynadı (bütün oyunlar) ve sınıfın zorlandığı konular
export interface SinifGelisimi {
  sinif: { id: string; ad: string };
  /** Aşama 742 (K3): olcum / olcumDogru = pekiştirme (hafıza, çark) hariç; sql/742 kurulu değilse yok */
  ogrenciler: Array<{ id: string; ad: string; soru: number; dogru: number; olcum?: number; olcumDogru?: number; seri: number; rozet: number }>;
  zayif: Array<{ ders: string; konu: string; dogru: number; toplam: number }>;
  /** Aşama 742: oranlar ve zorlanılan konular pekiştirme hariç hesaplandı (sql/742 kurulu) */
  pekistirmeAyri: boolean;
}
export async function sinifGelisimi(classId: string): Promise<SinifGelisimi> {
  const r = await sunucu('sinif-gelisim', { classId });
  return { sinif: r.sinif, ogrenciler: Array.isArray(r.ogrenciler) ? r.ogrenciler : [], zayif: Array.isArray(r.zayif) ? r.zayif : [], pekistirmeAyri: r.pekistirmeAyri === true };
}
